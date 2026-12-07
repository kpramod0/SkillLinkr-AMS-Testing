/**
 * Multi-Tenant Architecture Phase 15: Offline Package Manager
 * Generates and validates self-contained deployment manifests for Air-Gapped and On-Prem installations.
 */

import crypto from 'crypto';
import { SkillLinkrDeploymentManifest } from '../types';
import { InfrastructureConfigurationError } from '../errors';

export class OfflinePackageManager {
  static readonly CURRENT_PACKAGE_FORMAT = '1.0.0';

  static createDeploymentManifest(params: {
    installationId?: string;
    tenantId: string;
    institutionId: string;
    deploymentMode: 'ON_PREM' | 'AIR_GAPPED';
    applicationVersion?: string;
    schemaVersion?: string;
    databaseProvider?: 'LOCAL_POSTGRES' | 'POSTGRES' | 'UNIVERSITY_POSTGRES';
    storageProvider?: 'LOCAL_S3_COMPATIBLE' | 'MINIO' | 'S3_COMPATIBLE';
    identityProvider?: 'LOCAL_AUTH' | 'OIDC' | 'SAML' | 'LDAP';
    networkMode?: 'AIR_GAPPED' | 'PRIVATE_CONNECTED';
    requiredComponents?: string[];
  }): SkillLinkrDeploymentManifest {
    return {
      formatVersion: this.CURRENT_PACKAGE_FORMAT,
      installationId: params.installationId || crypto.randomUUID(),
      tenantId: params.tenantId,
      institutionId: params.institutionId,
      deploymentMode: params.deploymentMode,
      applicationVersion: params.applicationVersion || '1.0.0',
      schemaVersion: params.schemaVersion || '1.0.0',
      requiredComponents: params.requiredComponents || [
        'skilllinkr-ams-core',
        'academic-data-plane',
        'local-auth-adapter',
        'local-storage-adapter',
        'offline-backup-engine',
      ],
      databaseProvider: params.databaseProvider || 'LOCAL_POSTGRES',
      storageProvider: params.storageProvider || 'LOCAL_S3_COMPATIBLE',
      identityProvider: params.identityProvider || 'LOCAL_AUTH',
      networkMode: params.networkMode || 'AIR_GAPPED',
      createdAt: new Date().toISOString(),
    };
  }

  static verifyDeploymentManifest(manifest: SkillLinkrDeploymentManifest): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!manifest.formatVersion || manifest.formatVersion !== this.CURRENT_PACKAGE_FORMAT) {
      errors.push(`Unsupported manifest format version: ${manifest.formatVersion}`);
    }
    if (!manifest.installationId) {
      errors.push('Missing installationId');
    }
    if (!manifest.tenantId) {
      errors.push('Missing tenantId');
    }
    if (!manifest.institutionId) {
      errors.push('Missing institutionId');
    }
    if (!['ON_PREM', 'AIR_GAPPED'].includes(manifest.deploymentMode)) {
      errors.push(`Invalid deployment mode for private package: ${manifest.deploymentMode}`);
    }
    if (!manifest.applicationVersion) {
      errors.push('Missing applicationVersion');
    }
    if (!manifest.schemaVersion || manifest.schemaVersion !== '1.0.0') {
      errors.push(`Invalid canonical schema version: ${manifest.schemaVersion}`);
    }
    if (!manifest.requiredComponents || manifest.requiredComponents.length === 0) {
      errors.push('Missing requiredComponents in manifest');
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  static async verifyOfflineInstallation(
    manifest: SkillLinkrDeploymentManifest
  ): Promise<{ valid: boolean; installationId: string }> {
    const check = this.verifyDeploymentManifest(manifest);
    if (!check.valid) {
      throw new InfrastructureConfigurationError(
        `Offline installation verification failed: ${check.errors.join(', ')}`
      );
    }
    return {
      valid: true,
      installationId: manifest.installationId,
    };
  }
}
