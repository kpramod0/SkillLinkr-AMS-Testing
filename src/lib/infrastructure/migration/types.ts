/**
 * Multi-Tenant Architecture Phase 14: Tenant Migration + Backup + Restore + Cutover Safety
 * Migration Types, State Machine & Manifest Interfaces
 */

import { DeploymentMode, DatabaseProviderType, StorageProviderType } from '../types';

export type MigrationJobStatus =
  | 'PENDING'
  | 'PRECHECK'
  | 'BACKUP_SOURCE'
  | 'PREPARE_TARGET'
  | 'COPY_REFERENCE_PROJECTIONS'
  | 'COPY_DATA'
  | 'COPY_STORAGE'
  | 'VERIFY_TARGET'
  | 'QUIESCE_SOURCE'
  | 'FINAL_SYNC'
  | 'CUTOVER'
  | 'POST_CUTOVER_VERIFY'
  | 'COMPLETED'
  | 'FAILED'
  | 'ROLLBACK_PENDING'
  | 'ROLLBACK_IN_PROGRESS'
  | 'ROLLED_BACK';

export type MigrationStepStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'FAILED'
  | 'SKIPPED';

export type MigrationStepName =
  | 'PRECHECK'
  | 'BACKUP_SOURCE'
  | 'PREPARE_TARGET'
  | 'COPY_REFERENCE_PROJECTIONS'
  | 'COPY_DATA'
  | 'COPY_STORAGE'
  | 'VERIFY_TARGET'
  | 'QUIESCE_SOURCE'
  | 'FINAL_SYNC'
  | 'CUTOVER'
  | 'POST_CUTOVER_VERIFY'
  | 'ROLLBACK_FREEZE'
  | 'ROLLBACK_DESCRIPTOR'
  | 'ROLLBACK_CACHE_EVICTION'
  | 'ROLLBACK_VERIFY_SOURCE';

export interface TableManifestEntry {
  tableName: string;
  rowCount: number;
  primaryKeys: string[];
  checksum: string;
}

export interface StorageManifestEntry {
  key: string;
  sizeBytes: number;
  contentType?: string;
  checksum: string;
}

export interface MigrationBaselineManifest {
  tenantId: string;
  institutionId: string;
  schemaVersion: string;
  createdAt: string;
  sourceMode: DeploymentMode;
  tables: TableManifestEntry[];
  storageObjects: StorageManifestEntry[];
  totalRows: number;
  totalStorageObjects: number;
  identityProjectionCount: number;
  roleProjectionCount: number;
  manifestChecksum: string;
}

export interface TableVerificationEntry {
  tableName: string;
  sourceCount: number;
  targetCount: number;
  sourceChecksum: string;
  targetChecksum: string;
  status: 'MATCH' | 'MISMATCH';
}

export interface StorageVerificationEntry {
  key: string;
  sourceSizeBytes: number;
  targetSizeBytes: number;
  sourceChecksum: string;
  targetChecksum: string;
  status: 'MATCH' | 'MISMATCH';
}

export interface MigrationVerificationManifest {
  tenantId: string;
  verifiedAt: string;
  sourceDeploymentMode: DeploymentMode;
  targetDeploymentMode: DeploymentMode;
  tables: TableVerificationEntry[];
  storageObjects: StorageVerificationEntry[];
  status: 'PASSED' | 'FAILED';
  crossTenantRowsDetected: number;
  foreignKeyErrorsCount: number;
  manifestChecksum: string;
}

export interface TenantBackupTableData {
  tableName: string;
  rowCount: number;
  checksum: string;
  rows: any[];
}

export interface TenantBackupStorageObject {
  key: string;
  sizeBytes: number;
  contentType?: string;
  checksum: string;
  base64Data?: string;
}

export interface TenantBackupManifest {
  backupId: string;
  tenantId: string;
  institutionId: string;
  schemaVersion: string;
  createdAt: string;
  sourceMode: DeploymentMode;
  tables: TenantBackupTableData[];
  storageObjects: TenantBackupStorageObject[];
  counts: {
    totalRows: number;
    totalObjects: number;
    identityProjections: number;
    roleProjections: number;
  };
  manifestChecksum: string;
  isEncrypted: boolean;
  encryptionAlgorithm: string;
}

export type RestoreMode = 'DISASTER_RESTORE' | 'CLONE_FOR_VERIFICATION';

export interface RestoreOptions {
  backupId: string;
  targetDatabaseConnection: string;
  targetStorageRef?: string;
  restoreMode: RestoreMode;
  targetTenantId?: string;
  targetInstitutionId?: string;
}

export interface RestoreResult {
  success: boolean;
  backupId: string;
  tenantId: string;
  institutionId: string;
  tablesRestored: number;
  rowsRestored: number;
  storageObjectsRestored: number;
  manifestChecksumMatch: boolean;
  fkValidationPassed: boolean;
  restoredAt: string;
}

export interface MigrationJobRecord {
  id: string;
  tenantId: string;
  sourceDeploymentMode: DeploymentMode;
  targetDeploymentMode: DeploymentMode;
  sourceInfrastructureRef: string;
  targetInfrastructureRef: string;
  status: MigrationJobStatus;
  currentStep: string;
  attemptCount: number;
  startedAt: string;
  cutoverStartedAt?: string;
  completedAt?: string;
  failedAt?: string;
  rollbackStartedAt?: string;
  rollbackCompletedAt?: string;
  lastErrorCode?: string;
  lastErrorSafe?: string;
  baselineManifestRef?: MigrationBaselineManifest;
  verificationManifestRef?: MigrationVerificationManifest;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMigrationJobOptions {
  tenantId: string;
  targetDeploymentMode: DeploymentMode;
  targetDatabaseTargetRef?: string;
  targetStorageTargetRef?: string;
  targetCredentialRef?: string;
  targetStorageCredentialRef?: string;
  actorId?: string;
  actorRole: string; // Must be SUPER_ADMIN
}
