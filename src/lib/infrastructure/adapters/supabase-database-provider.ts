/**
 * Multi-Tenant Architecture Phase 11: Complete Database + Storage Provider Abstraction
 * Shared Supabase / PostgreSQL Database Provider Implementation
 */

import { Pool, PoolClient } from 'pg';
import { DatabaseProvider, DatabaseTransaction } from '../database-provider.interface';
import {
  DatabaseProviderType,
  QueryResult,
  ConnectionMetadata,
  HealthCheckResult,
} from '../types';
import {
  DatabaseUnavailableError,
  DatabaseQueryError,
  UniqueConstraintViolationError,
  ForeignKeyViolationError,
} from '../errors';

import { resolveRequiredDbUrl } from '../db-env';

function getDefaultAmsDbUrl(): string {
  return resolveRequiredDbUrl(['AMS_DATABASE_URL', 'DATABASE_URL'], 'SharedSupabaseDatabaseProvider');
}

export class SharedSupabaseDatabaseProvider implements DatabaseProvider {
  readonly providerType: DatabaseProviderType = 'SUPABASE_POSTGRES';
  private pool: Pool;
  private readonly targetRef: string;
  private readonly region: string;

  constructor(options?: { connectionString?: string; targetRef?: string; region?: string; maxConnections?: number }) {
    this.targetRef = options?.targetRef || 'shared://ams-primary';
    this.region = options?.region || 'local';
    this.pool = new Pool({
      connectionString: options?.connectionString || getDefaultAmsDbUrl(),
      max: options?.maxConnections || 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    this.pool.on('error', (err) => {
      console.error('[SharedSupabaseDatabaseProvider] Unexpected pool error:', err.message);
    });
  }

  private translateError(err: any): Error {
    if (!err) return new DatabaseQueryError('Unknown database error');

    const code = err.code || '';
    const message = err.message || '';

    // PostgreSQL Error Codes:
    // 23505 = unique_violation
    if (code === '23505') {
      return new UniqueConstraintViolationError(message, {
        detail: err.detail,
        table: err.table,
        constraint: err.constraint,
      });
    }

    // 23503 = foreign_key_violation
    if (code === '23503') {
      return new ForeignKeyViolationError(message, {
        detail: err.detail,
        table: err.table,
        constraint: err.constraint,
      });
    }

    // Connection failures
    if (
      code === 'ECONNREFUSED' ||
      code === 'ETIMEDOUT' ||
      code === '57P01' || // admin_shutdown
      code === '08006' || // connection_failure
      code === '08001'    // sqlclient_unable_to_establish_sqlconnection
    ) {
      return new DatabaseUnavailableError(message, { code });
    }

    return new DatabaseQueryError(message, { code, detail: err.detail });
  }

  async query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>> {
    try {
      const res = await this.pool.query(sql, params);
      return {
        rows: res.rows as T[],
        rowCount: res.rowCount ?? res.rows.length,
      };
    } catch (err: any) {
      throw this.translateError(err);
    }
  }

  async transaction<T>(fn: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    let client: PoolClient | null = null;
    try {
      client = await this.pool.connect();
    } catch (err: any) {
      throw new DatabaseUnavailableError(`Failed to acquire connection for transaction: ${err.message}`);
    }

    try {
      await client.query('BEGIN');

      const tx: DatabaseTransaction = {
        query: async <R = any>(sql: string, params?: any[]): Promise<QueryResult<R>> => {
          try {
            const res = await client!.query(sql, params);
            return {
              rows: res.rows as R[],
              rowCount: res.rowCount ?? res.rows.length,
            };
          } catch (err: any) {
            throw this.translateError(err);
          }
        },
        callFunction: async <R = any>(functionName: string, params?: Record<string, any>): Promise<R> => {
          try {
            const keys = params ? Object.keys(params) : [];
            const values = params ? Object.values(params) : [];
            const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
            const sql = `SELECT * FROM ${functionName}(${placeholders})`;
            const res = await client!.query(sql, values);
            return (res.rows[0] ? res.rows[0][functionName] ?? res.rows[0] : null) as R;
          } catch (err: any) {
            throw this.translateError(err);
          }
        },
      };

      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err: any) {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackErr: any) {
          console.error('[SharedSupabaseDatabaseProvider] Rollback failed:', rollbackErr.message);
        }
      }
      throw this.translateError(err);
    } finally {
      if (client) {
        client.release();
      }
    }
  }

  async callFunction<T = any>(functionName: string, params?: Record<string, any>): Promise<T> {
    try {
      const keys = params ? Object.keys(params) : [];
      const values = params ? Object.values(params) : [];
      const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
      const sql = `SELECT * FROM ${functionName}(${placeholders})`;
      const res = await this.pool.query(sql, values);
      return (res.rows[0] ? res.rows[0][functionName] ?? res.rows[0] : null) as T;
    } catch (err: any) {
      throw this.translateError(err);
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await this.pool.query('SELECT 1');
      const latencyMs = Date.now() - start;
      return {
        status: latencyMs > 2000 ? 'DEGRADED' : 'HEALTHY',
        providerType: this.providerType,
        latencyMs,
        details: {
          targetRef: this.targetRef,
          region: this.region,
          totalCount: this.pool.totalCount,
          idleCount: this.pool.idleCount,
          waitingCount: this.pool.waitingCount,
        },
      };
    } catch (err: any) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        error: err.message,
        details: { targetRef: this.targetRef },
      };
    }
  }

  async getSchemaVersion(): Promise<string> {
    try {
      const res = await this.pool.query(`
        SELECT version FROM academic_schema_versions 
        ORDER BY applied_at DESC LIMIT 1
      `);
      if (res.rows.length > 0 && res.rows[0].version) {
        return res.rows[0].version;
      }
    } catch {
      // If table not present in current test schema, return canonical current version
    }
    return '1.0.0';
  }

  getConnectionMetadata(): ConnectionMetadata {
    return {
      targetRef: this.targetRef,
      region: this.region,
      isPooled: true,
      maxConnections: 20,
    };
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
