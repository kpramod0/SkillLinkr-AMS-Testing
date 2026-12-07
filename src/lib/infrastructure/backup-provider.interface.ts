/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Canonical Backup & Disaster Recovery Provider Interface
 */

import { HealthCheckResult } from './types';

export type BackupProviderType = 'DATABASE_BACKUP' | 'STORAGE_BACKUP' | 'COMPOSITE_BACKUP' | 'MOCK';

export interface BackupOptions {
  tenantId: string;
  type: 'LOGICAL' | 'SNAPSHOT';
  includeStorage?: boolean;
  destinationBucket?: string;
}

export interface BackupManifest {
  backupId: string;
  tenantId: string;
  checksum: string;
  totalSizeBytes: number;
  tableCounts: Record<string, number>;
  storageObjectCount?: number;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface RestoreOptions {
  backupId: string;
  targetTenantId: string;
  verifyParity?: boolean;
}

export interface RestoreResult {
  success: boolean;
  backupId: string;
  targetTenantId: string;
  verifiedTables: number;
  checksumMatch: boolean;
  durationMs: number;
  error?: string;
}

export interface BackupProvider {
  readonly providerType: BackupProviderType;
  createBackup(options: BackupOptions): Promise<BackupManifest>;
  restoreBackup(options: RestoreOptions): Promise<RestoreResult>;
  verifyBackup(backupId: string): Promise<boolean>;
  healthCheck(): Promise<HealthCheckResult>;
}

