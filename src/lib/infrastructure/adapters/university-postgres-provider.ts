/**
 * Multi-Tenant Architecture Phase 13: University-Owned Cloud / BYOC
 * University PostgreSQL Database Provider
 *
 * Connects to a university-owned academic database with server-side credentials,
 * TLS validation, tenant binding verification, and fail-closed isolation.
 */

import { Pool, PoolClient } from 'pg';
import { DatabaseProvider, DatabaseTransaction } from '../database-provider.interface';
import {
  DatabaseProviderType,
  QueryResult,
  ConnectionMetadata,
  HealthCheckResult,
  TlsMode,
} from '../types';
import {
  DatabaseUnavailableError,
  DatabaseQueryError,
  UniqueConstraintViolationError,
  ForeignKeyViolationError,
  InfrastructureConfigurationError,
} from '../errors';

const CURRENT_ACADEMIC_SCHEMA_VERSION = '1.0.0';

export interface UniversityPostgresProviderOptions {
  tenantId: string;
  institutionId: string;
  connectionString: string;
  targetRef?: string;
  region?: string;
  tlsMode?: TlsMode;
  maxConnections?: number;
  skipBindingCheckOnStartup?: boolean;
}

export class UniversityPostgresDatabaseProvider implements DatabaseProvider {
  readonly providerType: DatabaseProviderType = 'UNIVERSITY_POSTGRES';
  readonly tenantId: string;
  readonly institutionId: string;
  readonly targetRef: string;
  readonly region: string;
  readonly tlsMode: TlsMode;
  private pool: Pool;
  private bindingVerified = false;

  constructor(options: UniversityPostgresProviderOptions) {
    if (!options.tenantId || !options.institutionId) {
      throw new InfrastructureConfigurationError('University database provider requires tenantId and institutionId');
    }

    this.tenantId = options.tenantId;
    this.institutionId = options.institutionId;
    this.targetRef = options.targetRef || `byoc://${options.tenantId}`;
    this.region = options.region || 'us-east-1';
    this.tlsMode = options.tlsMode || 'DISABLED_LOCAL_ONLY';

    const poolConfig: any = {
      connectionString: options.connectionString,
      max: options.maxConnections || 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };

    if (this.tlsMode === 'REQUIRED' || this.tlsMode === 'VERIFY_CA' || this.tlsMode === 'VERIFY_FULL') {
      poolConfig.ssl = {
        rejectUnauthorized: this.tlsMode !== 'REQUIRED',
      };
    } else {
      poolConfig.ssl = false;
    }

    this.pool = new Pool(poolConfig);

    this.pool.on('error', (err) => {
      console.error(`[UniversityPostgresDatabaseProvider:${this.tenantId}] Pool error:`, err.message);
    });
  }

  private translateError(err: any): Error {
    if (!err) return new DatabaseQueryError('Unknown database error');

    const code = err.code || '';
    const message = err.message || '';

    if (code === '23505') {
      return new UniqueConstraintViolationError(message, {
        detail: err.detail,
        table: err.table,
        constraint: err.constraint,
      });
    }

    if (code === '23503') {
      return new ForeignKeyViolationError(message, {
        detail: err.detail,
        table: err.table,
        constraint: err.constraint,
      });
    }

    if (
      code === 'ECONNREFUSED' ||
      code === 'ETIMEDOUT' ||
      code === '57P01' ||
      code === '08006' ||
      code === '08001' ||
      code === '3D000' ||
      code === '28P01' ||
      message.includes('timeout') ||
      message.includes('Connection terminated') ||
      message.includes('does not exist')
    ) {
      return new DatabaseUnavailableError(message, { code });
    }

    return new DatabaseQueryError(message, { code, detail: err.detail });
  }

  /**
   * Asserts that the university-owned database physically belongs to this tenant and institution
   */
  async verifyTenantBinding(): Promise<void> {
    try {
      const res = await this.pool.query(
        'SELECT tenant_id, institution_id, schema_version FROM public.tenant_schema_metadata WHERE tenant_id = $1',
        [this.tenantId]
      );

      if (res.rows.length === 0) {
        const anyRes = await this.pool.query(
          'SELECT tenant_id, institution_id FROM public.tenant_schema_metadata LIMIT 1'
        );
        if (anyRes.rows.length > 0) {
          throw new InfrastructureConfigurationError(
            `BYOC_TENANT_BINDING_MISMATCH: Database '${this.targetRef}' is bound to tenant '${anyRes.rows[0].tenant_id}' (institution '${anyRes.rows[0].institution_id}'), but provider expected tenant '${this.tenantId}' (institution '${this.institutionId}').`
          );
        }
        throw new InfrastructureConfigurationError(
          `BYOC_DB_NOT_BOOTSTRAPPED: University database '${this.targetRef}' has no schema metadata record.`
        );
      }

      const meta = res.rows[0];
      if (meta.tenant_id !== this.tenantId || meta.institution_id !== this.institutionId) {
        throw new InfrastructureConfigurationError(
          `BYOC_TENANT_BINDING_MISMATCH: Database '${this.targetRef}' is bound to tenant '${meta.tenant_id}' (institution '${meta.institution_id}'), but provider expected tenant '${this.tenantId}' (institution '${this.institutionId}').`
        );
      }

      if (meta.schema_version !== CURRENT_ACADEMIC_SCHEMA_VERSION) {
        throw new InfrastructureConfigurationError(
          `SCHEMA_VERSION_MISMATCH: University database schema version '${meta.schema_version}' does not match expected version '${CURRENT_ACADEMIC_SCHEMA_VERSION}'.`
        );
      }

      this.bindingVerified = true;
    } catch (err: any) {
      if (err instanceof InfrastructureConfigurationError) {
        throw err;
      }
      throw this.translateError(err);
    }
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
        } catch {
          // ignore rollback errors on dead connection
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
      // 1. Basic ping
      await this.pool.query('SELECT 1');

      // 2. Tenant binding verification
      const metaRes = await this.pool.query(
        'SELECT tenant_id, institution_id, schema_version FROM public.tenant_schema_metadata WHERE tenant_id = $1',
        [this.tenantId]
      );

      if (metaRes.rows.length === 0) {
        const anyRes = await this.pool.query(
          'SELECT tenant_id, institution_id FROM public.tenant_schema_metadata LIMIT 1'
        );
        if (anyRes.rows.length > 0) {
          return {
            status: 'MISCONFIGURED',
            providerType: this.providerType,
            latencyMs: Date.now() - start,
            error: 'TENANT_BINDING_MISMATCH',
            details: {
              expectedTenant: this.tenantId,
              foundTenant: anyRes.rows[0].tenant_id,
            },
          };
        }
        return {
          status: 'MISCONFIGURED',
          providerType: this.providerType,
          latencyMs: Date.now() - start,
          error: 'MISSING_SCHEMA_METADATA',
          details: { reason: 'No metadata record in tenant_schema_metadata' },
        };
      }

      const meta = metaRes.rows[0];
      if (meta.institution_id !== this.institutionId) {
        return {
          status: 'MISCONFIGURED',
          providerType: this.providerType,
          latencyMs: Date.now() - start,
          error: 'TENANT_BINDING_MISMATCH',
          details: {
            expectedInstitution: this.institutionId,
            foundInstitution: meta.institution_id,
          },
        };
      }

      if (meta.schema_version !== CURRENT_ACADEMIC_SCHEMA_VERSION) {
        return {
          status: 'MISCONFIGURED',
          providerType: this.providerType,
          latencyMs: Date.now() - start,
          error: 'SCHEMA_VERSION_MISMATCH',
          details: {
            expectedVersion: CURRENT_ACADEMIC_SCHEMA_VERSION,
            foundVersion: meta.schema_version,
          },
        };
      }

      return {
        status: 'HEALTHY',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        details: {
          targetRef: this.targetRef,
          region: this.region,
          schemaVersion: meta.schema_version,
          tlsMode: this.tlsMode,
        },
      };
    } catch (err: any) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        error: err.message || 'DATABASE_UNREACHABLE',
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
    } catch {
      // Fallback
    }
    return CURRENT_ACADEMIC_SCHEMA_VERSION;
  }

  getConnectionMetadata(): ConnectionMetadata {
    return {
      targetRef: this.targetRef,
      region: this.region,
      isPooled: true,
      maxConnections: 10,
    };
  }

  async close(): Promise<void> {
    try {
      await this.pool.end();
    } catch (err: any) {
      console.warn(`[UniversityPostgresDatabaseProvider:${this.tenantId}] Error ending pool:`, err.message);
    }
  }
}
