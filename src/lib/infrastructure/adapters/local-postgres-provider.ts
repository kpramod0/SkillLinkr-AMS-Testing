/**
 * Multi-Tenant Architecture Phase 15: Local PostgreSQL Database Provider
 * Dedicated/On-Prem/Air-Gapped database provider connecting to local PostgreSQL.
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
  InfrastructureConfigurationError,
} from '../errors';

const CURRENT_ACADEMIC_SCHEMA_VERSION = '1.0.0';

export interface LocalPostgresProviderOptions {
  tenantId: string;
  institutionId: string;
  connectionString: string;
  targetRef?: string;
  region?: string;
  maxConnections?: number;
  skipBindingCheckOnStartup?: boolean;
}

export class LocalPostgresDatabaseProvider implements DatabaseProvider {
  readonly providerType: DatabaseProviderType = 'LOCAL_POSTGRES';
  readonly tenantId: string;
  readonly institutionId: string;
  readonly targetRef: string;
  readonly region: string;
  private pool: Pool;
  private bindingVerified = false;

  constructor(options: LocalPostgresProviderOptions) {
    if (!options.tenantId || !options.institutionId) {
      throw new InfrastructureConfigurationError('Local database provider requires tenantId and institutionId');
    }

    this.tenantId = options.tenantId;
    this.institutionId = options.institutionId;
    this.targetRef = options.targetRef || `local://${options.tenantId}`;
    this.region = options.region || 'local';

    this.pool = new Pool({
      connectionString: options.connectionString,
      max: options.maxConnections || 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    this.pool.on('error', (err) => {
      console.error(`[LocalPostgresDatabaseProvider:${this.tenantId}] Pool error:`, err);
    });
  }

  async verifyTenantBinding(): Promise<void> {
    if (this.bindingVerified) return;

    let client: PoolClient;
    try {
      client = await this.pool.connect();
    } catch (err: any) {
      throw new DatabaseUnavailableError(`Unable to connect to local database for tenant ${this.tenantId}`, {
        originalError: err.message,
      });
    }

    try {
      const res = await client.query(
        'SELECT tenant_id, institution_id, schema_version FROM public.tenant_schema_metadata LIMIT 1'
      );

      if (res.rows.length === 0) {
        throw new InfrastructureConfigurationError(
          `Tenant schema metadata table empty in local database for tenant ${this.tenantId}`
        );
      }

      const meta = res.rows[0];
      if (meta.tenant_id !== this.tenantId) {
        throw new InfrastructureConfigurationError(
          `Tenant binding mismatch: Expected tenant ${this.tenantId}, found ${meta.tenant_id}`
        );
      }
      if (meta.institution_id !== this.institutionId) {
        throw new InfrastructureConfigurationError(
          `Institution binding mismatch: Expected institution ${this.institutionId}, found ${meta.institution_id}`
        );
      }
      if (meta.schema_version !== CURRENT_ACADEMIC_SCHEMA_VERSION) {
        throw new InfrastructureConfigurationError(
          `Schema version mismatch: Expected ${CURRENT_ACADEMIC_SCHEMA_VERSION}, found ${meta.schema_version}`
        );
      }

      this.bindingVerified = true;
    } catch (err: any) {
      if (err instanceof InfrastructureConfigurationError) throw err;
      throw new InfrastructureConfigurationError(
        `Failed to verify tenant binding in local database: ${err.message}`
      );
    } finally {
      client.release();
    }
  }

  private mapDatabaseError(err: any): Error {
    const code = err.code || err.name;
    const msg = err.message || '';

    if (code === '23505') return new UniqueConstraintViolationError(msg);
    if (code === '23503') return new ForeignKeyViolationError(msg);
    if (['ECONNREFUSED', 'ETIMEDOUT', '57P01', '08006', '08001'].includes(code)) {
      return new DatabaseUnavailableError(msg);
    }
    return new DatabaseQueryError(msg);
  }

  async query<T = any>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
    try {
      const res = await this.pool.query(sql, params);
      return {
        rows: res.rows as T[],
        rowCount: res.rowCount ?? res.rows.length,
      };
    } catch (err: any) {
      throw this.mapDatabaseError(err);
    }
  }

  async transaction<T>(callback: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    let client: PoolClient;
    try {
      client = await this.pool.connect();
    } catch (err: any) {
      throw new DatabaseUnavailableError(`Transaction connection failed: ${err.message}`);
    }

    try {
      await client.query('BEGIN');

      const tx: DatabaseTransaction = {
        query: async <R = any>(sql: string, params?: unknown[]): Promise<QueryResult<R>> => {
          try {
            const res = await client.query(sql, params);
            return {
              rows: res.rows as R[],
              rowCount: res.rowCount ?? res.rows.length,
            };
          } catch (err: any) {
            throw this.mapDatabaseError(err);
          }
        },
        callFunction: async <R = any>(functionName: string, params?: Record<string, any>): Promise<R> => {
          const keys = params ? Object.keys(params) : [];
          const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
          const values = keys.map((k) => params![k]);
          const sql = `SELECT * FROM ${functionName}(${placeholders})`;
          const res = await client.query(sql, values);
          return res.rows[0] as R;
        },
      };

      const result = await callback(tx);
      await client.query('COMMIT');
      return result;
    } catch (err: any) {
      try {
        await client.query('ROLLBACK');
      } catch (rbErr) {
        // ignore rollback error
      }
      throw err instanceof DatabaseUnavailableError || err instanceof DatabaseQueryError
        ? err
        : this.mapDatabaseError(err);
    } finally {
      client.release();
    }
  }

  async callFunction<T = any>(functionName: string, params?: Record<string, any>): Promise<T> {
    const keys = params ? Object.keys(params) : [];
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
    const values = keys.map((k) => params![k]);
    const sql = `SELECT * FROM ${functionName}(${placeholders})`;
    const res = await this.query<T>(sql, values);
    return res.rows[0];
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      const res = await this.pool.query('SELECT 1 as healthy');
      const latencyMs = Date.now() - start;

      return {
        status: res.rows.length > 0 ? 'HEALTHY' : 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs,
        details: { targetRef: this.targetRef },
      };
    } catch (err: any) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        error: err.message,
      };
    }
  }

  async getSchemaVersion(): Promise<string> {
    try {
      const res = await this.pool.query(
        'SELECT schema_version FROM public.tenant_schema_metadata LIMIT 1'
      );
      if (res.rows.length > 0) {
        return res.rows[0].schema_version;
      }
      return CURRENT_ACADEMIC_SCHEMA_VERSION;
    } catch {
      return CURRENT_ACADEMIC_SCHEMA_VERSION;
    }
  }

  getConnectionMetadata(): ConnectionMetadata {
    return {
      targetRef: this.targetRef,
      region: this.region,
      isPooled: true,
      maxConnections: 10,
    };
  }

  async shutdown(): Promise<void> {
    await this.pool.end();
  }

  async close(): Promise<void> {
    await this.shutdown();
  }
}
