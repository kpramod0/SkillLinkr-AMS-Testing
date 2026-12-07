/**
 * Multi-Tenant Architecture Phase 14: Tenant Migration + Cutover Safety
 * Read-Only Quiesce Providers for Write Freeze Enforcement
 */

import { DatabaseProvider, DatabaseTransaction } from '../database-provider.interface';
import { StorageProvider } from '../storage-provider.interface';
import {
  DatabaseProviderType,
  StorageProviderType,
  QueryResult,
  HealthCheckResult,
  ConnectionMetadata,
  StorageObjectRef,
  StorageObjectResult,
  StorageObjectDownload,
  StorageObjectInfo,
  StorageUploadOptions,
} from '../types';
import { TenantMigrationInProgressError } from '../errors';

export class ReadOnlyQuiesceDatabaseProvider implements DatabaseProvider {
  readonly providerType: DatabaseProviderType;

  constructor(private delegate: DatabaseProvider, private tenantId: string) {
    this.providerType = delegate.providerType;
  }

  async query<T = any>(sql: string, params?: any[]): Promise<QueryResult<T>> {
    const trimmed = sql.trim().toUpperCase();
    if (
      trimmed.startsWith('INSERT') ||
      trimmed.startsWith('UPDATE') ||
      trimmed.startsWith('DELETE') ||
      trimmed.startsWith('CREATE') ||
      trimmed.startsWith('DROP') ||
      trimmed.startsWith('ALTER') ||
      trimmed.startsWith('TRUNCATE')
    ) {
      throw new TenantMigrationInProgressError(
        `Academic workspace mutations are temporarily paused for tenant ${this.tenantId} due to scheduled infrastructure migration.`
      );
    }
    return this.delegate.query<T>(sql, params);
  }

  async transaction<T>(_fn: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    throw new TenantMigrationInProgressError(
      `Database transactions are temporarily paused for tenant ${this.tenantId} due to scheduled infrastructure migration.`
    );
  }

  async callFunction<T = any>(functionName: string, params?: Record<string, any>): Promise<T> {
    return this.delegate.callFunction<T>(functionName, params);
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return this.delegate.healthCheck();
  }

  async getSchemaVersion(): Promise<string> {
    return this.delegate.getSchemaVersion();
  }

  getConnectionMetadata(): ConnectionMetadata {
    return this.delegate.getConnectionMetadata();
  }

  async close?(): Promise<void> {
    if (this.delegate.close) {
      await this.delegate.close();
    }
  }
}

export class ReadOnlyQuiesceStorageProvider implements StorageProvider {
  readonly providerType: StorageProviderType;

  constructor(private delegate: StorageProvider, private tenantId: string) {
    this.providerType = delegate.providerType;
  }

  async putObject(
    _ref: StorageObjectRef,
    _data: Buffer | Uint8Array | string,
    _options?: StorageUploadOptions
  ): Promise<StorageObjectResult> {
    throw new TenantMigrationInProgressError(
      `File uploads are temporarily paused for tenant ${this.tenantId} due to scheduled infrastructure migration.`
    );
  }

  async deleteObject(_ref: StorageObjectRef): Promise<boolean> {
    throw new TenantMigrationInProgressError(
      `File deletions are temporarily paused for tenant ${this.tenantId} due to scheduled infrastructure migration.`
    );
  }

  async getObject(ref: StorageObjectRef): Promise<StorageObjectDownload> {
    return this.delegate.getObject(ref);
  }

  async objectExists(ref: StorageObjectRef): Promise<boolean> {
    return this.delegate.objectExists(ref);
  }

  getPublicUrl(ref: StorageObjectRef): string {
    return this.delegate.getPublicUrl(ref);
  }

  async createSignedReadUrl(ref: StorageObjectRef, expiresInSeconds: number): Promise<string> {
    return this.delegate.createSignedReadUrl(ref, expiresInSeconds);
  }

  async createSignedUploadUrl(_ref: StorageObjectRef, _expiresInSeconds: number): Promise<string> {
    throw new TenantMigrationInProgressError(
      `File uploads are temporarily paused for tenant ${this.tenantId} due to scheduled infrastructure migration.`
    );
  }

  async copyObject(_sourceRef: StorageObjectRef, _destRef: StorageObjectRef): Promise<StorageObjectResult> {
    throw new TenantMigrationInProgressError(
      `File copy operations are temporarily paused for tenant ${this.tenantId} due to scheduled infrastructure migration.`
    );
  }

  async headObject(ref: StorageObjectRef): Promise<StorageObjectInfo | null> {
    return this.delegate.headObject(ref);
  }

  async listObjects(ref: StorageObjectRef): Promise<StorageObjectInfo[]> {
    return this.delegate.listObjects(ref);
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return this.delegate.healthCheck();
  }
}
