/**
 * Multi-Tenant Architecture Phase 11-13: Database + Storage Provider Abstraction & BYOC
 * Core Infrastructure Types & Descriptors
 */

export type DatabaseProviderType =
  | 'SUPABASE_POSTGRES'
  | 'POSTGRES'
  | 'MANAGED_POSTGRES'
  | 'UNIVERSITY_POSTGRES'
  | 'LOCAL_POSTGRES';

export type StorageProviderType =
  | 'SUPABASE_STORAGE'
  | 'S3_COMPATIBLE'
  | 'AWS_S3'
  | 'CLOUDFLARE_R2'
  | 'MINIO'
  | 'LOCAL_S3_COMPATIBLE';

export type DeploymentMode =
  | 'SHARED_DB'
  | 'DEDICATED_DB'
  | 'BYOC'
  | 'ON_PREM'
  | 'AIR_GAPPED';

export type NetworkMode = 'CONNECTED' | 'PRIVATE_CONNECTED' | 'AIR_GAPPED';

export type IdentityProviderType =
  | 'CENTRAL_AUTH'
  | 'LOCAL_AUTH'
  | 'OIDC'
  | 'SAML'
  | 'LDAP';

export type LocalAuthRole =
  | 'STUDENT'
  | 'FACULTY'
  | 'COORDINATOR'
  | 'INSTITUTION_ADMIN'
  | 'LOCAL_PLATFORM_ADMIN';

export type InfrastructureOwner = 'SKILLLINKR' | 'UNIVERSITY';

export type TlsMode = 'REQUIRED' | 'VERIFY_CA' | 'VERIFY_FULL' | 'DISABLED_LOCAL_ONLY';

export type InfrastructureStatus =
  | 'ACTIVE'
  | 'MIGRATING'
  | 'MIGRATION_READ_ONLY'
  | 'MIGRATED_SOURCE_READ_ONLY'
  | 'DEGRADED'
  | 'DISABLED';


export type HealthStatus = 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'MISCONFIGURED';

export interface HealthCheckResult {
  status: HealthStatus;
  providerType: string;
  latencyMs: number;
  details?: Record<string, unknown>;
  error?: string;
}

export interface TenantInfrastructureHealth {
  tenantId: string;
  overallStatus: HealthStatus;
  database: HealthCheckResult;
  storage: HealthCheckResult;
  projection?: HealthCheckResult;
  schema?: HealthCheckResult;
  checkedAt: string;
}

/**
 * Authoritative descriptor representing tenant infrastructure configuration.
 * IMPORTANT: Strictly no plaintext secrets or credentials allowed.
 */
export interface TenantInfrastructureDescriptor {
  tenantId: string;
  institutionId?: string;
  deploymentMode: DeploymentMode;
  databaseProviderType: DatabaseProviderType;
  storageProviderType: StorageProviderType;
  databaseTargetRef: string;
  storageTargetRef: string;
  credentialRef: string; // Database credential reference
  storageCredentialRef?: string; // Storage credential reference
  endpointRef?: string; // Optional endpoint identifier
  region: string;
  tlsMode?: TlsMode;
  infrastructureOwner?: InfrastructureOwner;
  configurationVersion: number;
  status: InfrastructureStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface StorageObjectRef {
  tenantId: string;
  bucket: string;
  key: string;
  contentType?: string;
  sizeBytes?: number;
  version?: number;
}

export interface StorageObjectResult {
  key: string;
  bucket: string;
  publicUrl: string;
  etag?: string;
  sizeBytes?: number;
}

export interface StorageObjectDownload {
  data: Buffer;
  contentType: string;
  sizeBytes: number;
  metadata?: Record<string, string>;
}

export interface StorageObjectInfo {
  key: string;
  sizeBytes: number;
  updatedAt: string;
  contentType?: string;
}

export interface StorageUploadOptions {
  contentType?: string;
  upsert?: boolean;
  metadata?: Record<string, string>;
}

export interface QueryResult<T = any> {
  rows: T[];
  rowCount: number;
}

export interface ConnectionMetadata {
  targetRef: string;
  region: string;
  isPooled: boolean;
  maxConnections?: number;
}

export interface ProviderCapabilities {
  supportsTransactions: boolean;
  supportsRls: boolean;
  supportsRpc: boolean;
  supportsSignedUrls: boolean;
  supportsPublicUrls: boolean;
  supportsObjectVersioning: boolean;
}

export interface SkillLinkrDeploymentManifest {
  formatVersion: string;
  installationId: string;
  tenantId: string;
  institutionId: string;
  deploymentMode: DeploymentMode;
  applicationVersion: string;
  schemaVersion: string;
  requiredComponents: string[];
  databaseProvider: DatabaseProviderType;
  storageProvider: StorageProviderType;
  identityProvider: IdentityProviderType;
  networkMode: NetworkMode;
  createdAt: string;
}

export interface SkillLinkrUpdateBundle {
  formatVersion: string;
  bundleId: string;
  applicationVersion: string;
  fromVersion: string;
  schemaMigrations: {
    version: string;
    description: string;
    sql: string;
  }[];
  checksums: Record<string, string>;
  signature: string;
  createdAt: string;
}

export interface SkillLinkrLicense {
  licenseId: string;
  installationId: string;
  institutionId: string;
  features: {
    academicProjectsEnabled: boolean;
    evaluationsEnabled: boolean;
    localAuthEnabled: boolean;
    advancedAnalyticsEnabled?: boolean;
    customBrandingEnabled?: boolean;
  };
  issuedAt: string;
  expiresAt?: string;
  maxUsers?: number;
  signature: string;
}

export interface SupportBundleMetadata {
  bundleId: string;
  installationId: string;
  tenantId: string;
  institutionId: string;
  applicationVersion: string;
  schemaVersion: string;
  networkMode: NetworkMode;
  generatedAt: string;
  logsCount: number;
  health: TenantInfrastructureHealth;
}

