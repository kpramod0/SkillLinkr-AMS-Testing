/**
 * Multi-Tenant Architecture Phase 11-13: Infrastructure Module Export
 */

export * from './types';
export * from './errors';
export * from './database-provider.interface';
export * from './storage-provider.interface';
export * from './adapters/supabase-database-provider';
export * from './adapters/supabase-storage-provider';
export * from './adapters/dedicated-postgres-provider';
export * from './adapters/university-postgres-provider';
export * from './adapters/s3-compatible-storage-provider';
export * from './adapters/mock-database-provider';
export * from './adapters/mock-storage-provider';
export * from './adapters/quiesce-providers';
export * from './adapters/local-postgres-provider';
export * from './adapters/local-s3-provider';
export * from './identity/identity-provider.interface';
export * from './identity/local-auth-provider';
export * from './identity/federated-auth-adapters';
export * from './secrets/secret-provider.interface';
export * from './secrets/file-secret-provider';
export * from './secrets/environment-secret-provider';
export * from './network/network-mode-controller';
export * from './offline/offline-package-manager';
export * from './offline/offline-update-service';
export * from './offline/offline-license-service';
export * from './offline/local-health-service';
export * from './offline/support-bundle-service';
export * from './factories/database-provider-factory';
export * from './factories/storage-provider-factory';
export * from './credential-resolver';
export * from './connection-pool-cache';
export * from './storage-client-cache';
export * from './dedicated-db-provisioner';
export * from './byoc-provisioner';
export * from './tenant-identity-projection';
export * from './projection-reconciliation';
export * from './byoc-management-service';
export * from './tenant-infrastructure-resolver';
export * from './migration/types';
export * from './migration/checksum-utils';
export * from './migration/tenant-backup-service';
export * from './migration/tenant-backup-scheduler';
export * from './migration/tenant-migration-service';
export * from './storage/file-security-scanner';
export * from './email-provider.interface';
export * from './compute-provider.interface';
export * from './dns-provider.interface';
export type {
  BackupProviderType,
  BackupOptions,
  BackupManifest,
  BackupProvider,
  RestoreOptions as BackupRestoreOptions,
  RestoreResult as BackupRestoreResult,
} from './backup-provider.interface';
export * from './adapters/smtp-email-provider';
export * from './adapters/aws-ses-email-provider';
export * from './adapters/mock-email-provider';
export * from './adapters/compute-providers';
export * from './adapters/dns-providers';
export * from './adapters/backup-providers';
export * from './factories/email-provider-factory';
export * from './factories/compute-provider-factory';
export * from './factories/dns-provider-factory';
export * from './factories/backup-provider-factory';


