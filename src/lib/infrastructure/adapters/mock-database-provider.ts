/**
 * Multi-Tenant Architecture Phase 11: Complete Database + Storage Provider Abstraction
 * Mock Database Provider for Deterministic Testing Without Supabase
 */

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

export class MockDatabaseProvider implements DatabaseProvider {
  readonly providerType: DatabaseProviderType = 'SUPABASE_POSTGRES';
  private queryLog: Array<{ sql: string; params?: any[] }> = [];
  private mockResponses: Map<string, any[]> = new Map();
  private isAvailable = true;
  private latencyMs = 5;

  setAvailable(available: boolean): void {
    this.isAvailable = available;
  }

  setMockResponse(sqlPattern: string, rows: any[]): void {
    this.mockResponses.set(sqlPattern, rows);
  }

  clearMocks(): void {
    this.mockResponses.clear();
    this.queryLog = [];
    this.isAvailable = true;
  }

  getQueryLog(): Array<{ sql: string; params?: any[] }> {
    return [...this.queryLog];
  }

  async query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>> {
    if (!this.isAvailable) {
      throw new DatabaseUnavailableError('Mock database provider is simulated offline');
    }

    this.queryLog.push({ sql, params });

    for (const [pattern, rows] of this.mockResponses.entries()) {
      if (sql.includes(pattern)) {
        return {
          rows: rows as T[],
          rowCount: rows.length,
        };
      }
    }

    // Default simulated response
    return {
      rows: [] as T[],
      rowCount: 0,
    };
  }

  async transaction<T>(fn: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    if (!this.isAvailable) {
      throw new DatabaseUnavailableError('Mock database provider is simulated offline');
    }

    this.queryLog.push({ sql: 'BEGIN' });

    const tx: DatabaseTransaction = {
      query: async <R = any>(sql: string, params?: any[]): Promise<QueryResult<R>> => {
        return this.query<R>(sql, params);
      },
      callFunction: async <R = any>(functionName: string, params?: Record<string, any>): Promise<R> => {
        return this.callFunction<R>(functionName, params);
      },
    };

    try {
      const res = await fn(tx);
      this.queryLog.push({ sql: 'COMMIT' });
      return res;
    } catch (err) {
      this.queryLog.push({ sql: 'ROLLBACK' });
      throw err;
    }
  }

  async callFunction<T = any>(functionName: string, params?: Record<string, any>): Promise<T> {
    if (!this.isAvailable) {
      throw new DatabaseUnavailableError('Mock database provider is simulated offline');
    }

    this.queryLog.push({ sql: `CALL ${functionName}`, params: [params] });
    return null as T;
  }

  async healthCheck(): Promise<HealthCheckResult> {
    if (!this.isAvailable) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: 1,
        error: 'Mock database simulated unavailable',
      };
    }
    return {
      status: 'HEALTHY',
      providerType: this.providerType,
      latencyMs: this.latencyMs,
      details: { isMock: true, queriesExecuted: this.queryLog.length },
    };
  }

  async getSchemaVersion(): Promise<string> {
    return '1.0.0';
  }

  getConnectionMetadata(): ConnectionMetadata {
    return {
      targetRef: 'mock://test-db',
      region: 'mock',
      isPooled: false,
    };
  }
}
