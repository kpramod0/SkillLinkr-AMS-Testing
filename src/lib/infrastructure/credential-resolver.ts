/**
 * Multi-Tenant Architecture Phase 12-13: Dedicated DB & BYOC
 * Server-Side Credential Resolver
 *
 * Resolves logical credential references (credential_ref, storage_credential_ref)
 * to runtime connection strings and storage configurations.
 *
 * IMPORTANT: Strictly server-only. Never expose connection strings or secrets to client UI.
 */

import { InfrastructureConfigurationError } from './errors';
import { StorageProviderType } from './types';
import { resolveRequiredDbUrl } from './db-env';

export interface CredentialResolutionResult {
  connectionString: string;
  isDedicated: boolean;
  targetRef: string;
}

export interface StorageCredentialResolutionResult {
  providerType: StorageProviderType;
  endpoint?: string;
  bucket: string;
  region: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  useSsl: boolean;
  targetRef: string;
}

export class CredentialResolver {
  private static mockDbRegistry: Map<string, string> = new Map();
  private static mockStorageRegistry: Map<string, StorageCredentialResolutionResult> = new Map();
  private static retiredCredentials: Set<string> = new Set();

  /**
   * Registers a local test credential mapping (for tests or custom local targets)
   */
  static registerCredential(credentialRef: string, connectionString: string): void {
    this.mockDbRegistry.set(credentialRef, connectionString);
  }

  /**
   * Registers a storage credential mapping
   */
  static registerStorageCredential(
    credentialRef: string,
    config: StorageCredentialResolutionResult
  ): void {
    this.mockStorageRegistry.set(credentialRef, config);
  }

  /**
   * Retires an old credential reference so it can no longer be resolved
   */
  static retireCredential(credentialRef: string): void {
    this.retiredCredentials.add(credentialRef);
    this.mockDbRegistry.delete(credentialRef);
    this.mockStorageRegistry.delete(credentialRef);
  }

  /**
   * Clears registered credential mappings
   */
  static clearRegistry(): void {
    this.mockDbRegistry.clear();
    this.mockStorageRegistry.clear();
    this.retiredCredentials.clear();
  }

  /**
   * Resolves a logical database credential reference into an actionable connection configuration
   */
  static resolveCredential(credentialRef: string): CredentialResolutionResult {
    if (!credentialRef || typeof credentialRef !== 'string') {
      throw new InfrastructureConfigurationError('Invalid or missing credential reference');
    }

    if (this.retiredCredentials.has(credentialRef) || credentialRef.includes('retired')) {
      throw new InfrastructureConfigurationError(
        `RETIRED_CREDENTIAL: Credential reference '${credentialRef}' has been retired.`
      );
    }

    // Dynamic unreachable check for simulation (disabled in staging/production)
    if (credentialRef.includes('unreachable')) {
      return {
        connectionString: resolveRequiredDbUrl(
          ['UNREACHABLE_SIMULATION_DATABASE_URL'],
          'CredentialResolver(unreachable simulation)'
        ),
        isDedicated: true,
        targetRef: credentialRef,
      };
    }

    // 1. Check runtime registry override
    if (this.mockDbRegistry.has(credentialRef)) {
      const connStr = this.mockDbRegistry.get(credentialRef)!;
      return {
        connectionString: connStr,
        isDedicated: credentialRef !== 'shared://ams-primary',
        targetRef: credentialRef,
      };
    }

    // 2. Shared Primary AMS Database
    if (credentialRef === 'shared://ams-primary') {
      const connStr = resolveRequiredDbUrl(
        ['AMS_DATABASE_URL', 'DATABASE_URL'],
        'CredentialResolver(shared://ams-primary)'
      );
      return {
        connectionString: connStr,
        isDedicated: false,
        targetRef: 'shared://ams-primary',
      };
    }

    // 3. Dedicated Test Tenant Database (SDTU)
    if (
      credentialRef === 'local-secret://tenant/dedicated-test/database' ||
      credentialRef === 'local-secret://tenant/sdtu/database'
    ) {
      const connStr = resolveRequiredDbUrl(
        ['SDTU_DATABASE_URL', 'AMS_DATABASE_URL'],
        'CredentialResolver(SDTU)'
      );
      return {
        connectionString: connStr,
        isDedicated: true,
        targetRef: credentialRef,
      };
    }

    // 4. BYOC Test Tenant Database (SBTU)
    if (
      credentialRef === 'local-byoc-secret://tenant/byoc-test/database' ||
      credentialRef === 'local-byoc-secret://tenant/sbtu/database'
    ) {
      const connStr = resolveRequiredDbUrl(
        ['SBTU_DATABASE_URL', 'AMS_DATABASE_URL'],
        'CredentialResolver(SBTU)'
      );
      return {
        connectionString: connStr,
        isDedicated: true,
        targetRef: credentialRef,
      };
    }

    // 5. Dynamic local-secret format: local-secret://tenant/<tenant-slug-or-id>/database
    if (credentialRef.startsWith('local-secret://tenant/')) {
      const parts = credentialRef.replace('local-secret://tenant/', '').split('/');
      const slugOrId = parts[0].toLowerCase().replace(/[^a-zA-Z0-9]/g, '_');
      const dbName = `skilllinkr_tenant_${slugOrId}`;
      const connStr = resolveRequiredDbUrl(
        [`TENANT_DB_URL_${slugOrId.toUpperCase()}`, 'AMS_DATABASE_URL'],
        `CredentialResolver(${dbName})`
      );
      return {
        connectionString: connStr,
        isDedicated: true,
        targetRef: credentialRef,
      };
    }

    // 6. Dynamic BYOC format: local-byoc-secret://tenant/<tenant-slug-or-id>/database or byoc-secret://tenant/...
    if (credentialRef.startsWith('local-byoc-secret://tenant/') || credentialRef.startsWith('byoc-secret://tenant/')) {
      const prefix = credentialRef.startsWith('local-byoc-secret://tenant/')
        ? 'local-byoc-secret://tenant/'
        : 'byoc-secret://tenant/';
      const parts = credentialRef.replace(prefix, '').split('/');
      const slugOrId = parts[0].toLowerCase().replace(/[^a-zA-Z0-9]/g, '_');
      const dbName = `skilllinkr_tenant_${slugOrId}`;
      const connStr = resolveRequiredDbUrl(
        [`TENANT_DB_URL_${slugOrId.toUpperCase()}`, 'AMS_DATABASE_URL'],
        `CredentialResolver(${dbName})`
      );
      return {
        connectionString: connStr,
        isDedicated: true,
        targetRef: credentialRef,
      };
    }

    throw new InfrastructureConfigurationError(
      `INVALID_CREDENTIAL_REF: Credential reference '${credentialRef}' cannot be resolved server-side.`
    );
  }

  /**
   * Resolves a logical storage credential reference into an actionable storage configuration
   */
  static resolveStorageCredential(storageCredentialRef: string): StorageCredentialResolutionResult {
    if (!storageCredentialRef || typeof storageCredentialRef !== 'string') {
      throw new InfrastructureConfigurationError('Invalid or missing storage credential reference');
    }

    if (this.retiredCredentials.has(storageCredentialRef) || storageCredentialRef.includes('retired')) {
      throw new InfrastructureConfigurationError(
        `RETIRED_CREDENTIAL: Storage credential reference '${storageCredentialRef}' has been retired.`
      );
    }

    if (storageCredentialRef.includes('unreachable')) {
      return {
        providerType: 'S3_COMPATIBLE',
        endpoint: 'http://127.0.0.1:59999',
        bucket: 'unreachable-bucket',
        region: 'us-east-1',
        accessKeyId: 'bad',
        secretAccessKey: 'bad',
        useSsl: false,
        targetRef: storageCredentialRef,
      };
    }

    // 1. Check runtime registry override
    if (this.mockStorageRegistry.has(storageCredentialRef)) {
      return this.mockStorageRegistry.get(storageCredentialRef)!;
    }

    // 2. Shared AMS Supabase Storage
    if (storageCredentialRef === 'shared://ams-storage') {
      return {
        providerType: 'SUPABASE_STORAGE',
        bucket: 'tenant-assets',
        region: 'local',
        useSsl: false,
        targetRef: 'shared://ams-storage',
      };
    }

    // 3. BYOC Test Tenant Storage (SBTU)
    if (
      storageCredentialRef === 'local-byoc-secret://tenant/byoc-test/storage' ||
      storageCredentialRef === 'local-byoc-secret://tenant/sbtu/storage'
    ) {
      return {
        providerType: 'S3_COMPATIBLE',
        endpoint: process.env.SBTU_STORAGE_ENDPOINT || 'http://127.0.0.1:9000',
        bucket: 'sbtu-academic-storage',
        region: 'us-east-1',
        accessKeyId: 'byoc_minio_user',
        secretAccessKey: 'byoc_minio_secret_key',
        useSsl: false,
        targetRef: storageCredentialRef,
      };
    }

    // 4. Dynamic BYOC storage ref: local-byoc-secret://tenant/<tenant-slug-or-id>/storage or byoc-secret://tenant/...
    if (storageCredentialRef.startsWith('local-byoc-secret://tenant/') || storageCredentialRef.startsWith('byoc-secret://tenant/')) {
      const prefix = storageCredentialRef.startsWith('local-byoc-secret://tenant/')
        ? 'local-byoc-secret://tenant/'
        : 'byoc-secret://tenant/';
      const parts = storageCredentialRef.replace(prefix, '').split('/');
      const slugOrId = parts[0].toLowerCase().replace(/[^a-zA-Z0-9]/g, '-');
      return {
        providerType: 'S3_COMPATIBLE',
        endpoint: 'http://127.0.0.1:9000',
        bucket: `${slugOrId}-academic-storage`,
        region: 'us-east-1',
        accessKeyId: 'byoc_user',
        secretAccessKey: 'byoc_secret',
        useSsl: false,
        targetRef: storageCredentialRef,
      };
    }

    throw new InfrastructureConfigurationError(
      `INVALID_STORAGE_CREDENTIAL_REF: Storage credential reference '${storageCredentialRef}' cannot be resolved server-side.`
    );
  }
}
