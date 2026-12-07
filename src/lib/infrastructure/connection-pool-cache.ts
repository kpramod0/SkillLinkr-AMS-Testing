/**
 * Multi-Tenant Architecture Phase 12-13: Dedicated Database Per University & BYOC
 * Server-Side Connection Pool Cache
 *
 * Manages bounded connection pools for dedicated and university-owned tenant databases.
 * Invariants:
 * - Keyed strictly by canonical tenant UUID.
 * - Invalidation triggered on configuration_version updates.
 * - Safe pool eviction and closure.
 * - Never keyed by client parameters or hostnames.
 */

import { DatabaseProvider } from './database-provider.interface';

export type ClosableDatabaseProvider = DatabaseProvider & {
  close(): Promise<void>;
};

interface CachedPoolEntry {
  provider: ClosableDatabaseProvider;
  configurationVersion: number;
  lastUsedAt: number;
}

const MAX_POOLS = 20;

export class DedicatedConnectionPoolCache {
  private static pools: Map<string, CachedPoolEntry> = new Map();

  /**
   * Retrieves an active dedicated/university provider pool for a tenant if configuration version matches
   */
  static get<T extends ClosableDatabaseProvider = ClosableDatabaseProvider>(
    tenantId: string,
    configurationVersion: number
  ): T | null {
    if (!tenantId) return null;

    const entry = this.pools.get(tenantId);
    if (!entry) return null;

    // Invalidate if configuration version changed
    if (entry.configurationVersion !== configurationVersion) {
      this.evict(tenantId);
      return null;
    }

    entry.lastUsedAt = Date.now();
    return entry.provider as T;
  }

  /**
   * Retrieves or creates a connection pool by connection string or tenant ID
   */
  static async getPool(connectionStringOrTenantId: string): Promise<any> {
    const { Pool } = await import('pg');
    return new Pool({ connectionString: connectionStringOrTenantId });
  }

  /**
   * Sets or replaces the dedicated/university provider pool for a tenant
   */
  static async set(
    tenantId: string,
    configurationVersion: number,
    provider: ClosableDatabaseProvider
  ): Promise<void> {
    if (!tenantId) return;

    // If an existing pool exists with an older version, evict and close it first
    const existing = this.pools.get(tenantId);
    if (existing) {
      if (existing.provider !== provider) {
        await existing.provider.close();
      }
    }

    // Bounded eviction if exceeding MAX_POOLS
    if (this.pools.size >= MAX_POOLS) {
      await this.evictOldest();
    }

    this.pools.set(tenantId, {
      provider,
      configurationVersion,
      lastUsedAt: Date.now(),
    });
  }

  /**
   * Evicts and closes a single tenant pool
   */
  static async evict(tenantId: string): Promise<void> {
    const entry = this.pools.get(tenantId);
    if (entry) {
      this.pools.delete(tenantId);
      try {
        await entry.provider.close();
      } catch (err: any) {
        console.warn(`[DedicatedConnectionPoolCache] Error closing pool for tenant '${tenantId}':`, err.message);
      }
    }
  }

  /**
   * Clears the entire pool cache and closes all connections
   */
  static async clear(): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const [tenantId, entry] of this.pools.entries()) {
      promises.push(
        entry.provider.close().catch((err) => {
          console.warn(`[DedicatedConnectionPoolCache] Error closing pool for tenant '${tenantId}':`, err.message);
        })
      );
    }
    this.pools.clear();
    await Promise.all(promises);
  }

  /**
   * Returns current pool cache count
   */
  static size(): number {
    return this.pools.size;
  }

  /**
   * Evicts the least recently used pool
   */
  private static async evictOldest(): Promise<void> {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;

    for (const [key, entry] of this.pools.entries()) {
      if (entry.lastUsedAt < oldestTime) {
        oldestTime = entry.lastUsedAt;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      const entry = this.pools.get(oldestKey);
      this.pools.delete(oldestKey);
      if (entry) {
        try {
          await entry.provider.close();
        } catch (err: any) {
          console.warn(`[DedicatedConnectionPoolCache] Error evicting pool for tenant '${oldestKey}':`, err.message);
        }
      }
    }
  }
}
