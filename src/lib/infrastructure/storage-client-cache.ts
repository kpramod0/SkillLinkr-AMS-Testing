/**
 * Multi-Tenant Architecture Phase 13: University-Owned Cloud / BYOC
 * Server-Side Storage Client Cache
 *
 * Manages cached StorageProvider instances for tenants.
 * Invariants:
 * - Keyed strictly by canonical tenant UUID.
 * - Invalidation triggered on configuration_version updates or credential rotations.
 * - Never keyed by client parameters or hostnames.
 */

import { StorageProvider } from './storage-provider.interface';

interface CachedStorageEntry {
  provider: StorageProvider;
  configurationVersion: number;
  lastUsedAt: number;
}

const MAX_STORAGE_CLIENTS = 20;

export class TenantStorageClientCache {
  private static clients: Map<string, CachedStorageEntry> = new Map();

  /**
   * Retrieves an active storage provider for a tenant if configuration version matches
   */
  static get(tenantId: string, configurationVersion: number): StorageProvider | null {
    if (!tenantId) return null;

    const entry = this.clients.get(tenantId);
    if (!entry) return null;

    if (entry.configurationVersion !== configurationVersion) {
      this.evict(tenantId);
      return null;
    }

    entry.lastUsedAt = Date.now();
    return entry.provider;
  }

  /**
   * Caches a storage provider for a tenant
   */
  static set(
    tenantId: string,
    configurationVersion: number,
    provider: StorageProvider
  ): void {
    if (!tenantId) return;

    if (this.clients.size >= MAX_STORAGE_CLIENTS) {
      this.evictOldest();
    }

    this.clients.set(tenantId, {
      provider,
      configurationVersion,
      lastUsedAt: Date.now(),
    });
  }

  /**
   * Evicts a single tenant's cached storage provider
   */
  static evict(tenantId: string): void {
    this.clients.delete(tenantId);
  }

  /**
   * Clears the entire storage cache
   */
  static clear(): void {
    this.clients.clear();
  }

  /**
   * Returns current cache size
   */
  static size(): number {
    return this.clients.size;
  }

  private static evictOldest(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;

    for (const [key, entry] of this.clients.entries()) {
      if (entry.lastUsedAt < oldestTime) {
        oldestTime = entry.lastUsedAt;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.clients.delete(oldestKey);
    }
  }
}
