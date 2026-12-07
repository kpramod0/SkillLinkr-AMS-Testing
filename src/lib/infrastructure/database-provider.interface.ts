/**
 * Multi-Tenant Architecture Phase 11: Complete Database + Storage Provider Abstraction
 * Database Provider Interface
 */

import {
  DatabaseProviderType,
  QueryResult,
  ConnectionMetadata,
  HealthCheckResult,
} from './types';

export interface DatabaseTransaction {
  query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>>;
  callFunction<T = any>(functionName: string, params?: Record<string, any>): Promise<T>;
}

export interface DatabaseProvider {
  readonly providerType: DatabaseProviderType;

  /**
   * Executes a parameterized SQL query
   */
  query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>>;

  /**
   * Executes operations within an atomic transaction
   */
  transaction<T>(fn: (tx: DatabaseTransaction) => Promise<T>): Promise<T>;

  /**
   * Calls a database stored function / procedure
   */
  callFunction<T = any>(functionName: string, params?: Record<string, any>): Promise<T>;

  /**
   * Performs an infrastructure health check
   */
  healthCheck(): Promise<HealthCheckResult>;

  /**
   * Returns current active academic schema version
   */
  getSchemaVersion(): Promise<string>;

  /**
   * Returns safe connection metadata without secret material
   */
  getConnectionMetadata(): ConnectionMetadata;

  /**
   * Releases resources if applicable
   */
  close?(): Promise<void>;
}
