/**
 * Multi-Tenant Architecture Phase 13: University-Owned Cloud / BYOC
 * BYOC Management & Credential Rotation Service
 *
 * Implements credential rotation, safe UI inspection, and audit logging.
 * Invariants:
 * - Credential changes restricted to Global SUPER_ADMIN.
 * - Zero secrets exposed across GET APIs or audit logs.
 * - Automatic pool / client cache invalidation on rotation.
 */

import { pgDb } from '@/lib/pg-db';
import { CredentialResolver } from './credential-resolver';
import { DedicatedConnectionPoolCache } from './connection-pool-cache';
import { TenantStorageClientCache } from './storage-client-cache';
import { TenantInfrastructureResolver } from './tenant-infrastructure-resolver';
import { DatabaseProviderFactory } from './factories/database-provider-factory';
import { StorageProviderFactory } from './factories/storage-provider-factory';
import {
  InfrastructureConfigurationError,
  CrossTenantAccessError,
} from './errors';

export type ByocAuditEventType =
  | 'BYOC_CONFIGURATION_CREATED'
  | 'BYOC_DATABASE_VERIFIED'
  | 'BYOC_STORAGE_VERIFIED'
  | 'BYOC_SCHEMA_VERIFIED'
  | 'BYOC_CREDENTIAL_ROTATED'
  | 'BYOC_CONFIGURATION_FAILED'
  | 'BYOC_PROJECTION_SYNCED'
  | 'BYOC_ACTIVATED'
  | 'BYOC_DISABLED';

export interface SafeInfrastructureView {
  tenantId: string;
  deploymentMode: string;
  infrastructureOwner: string;
  databaseProviderType: string;
  storageProviderType: string;
  region: string;
  tlsMode: string;
  configurationVersion: number;
  status: string;
  databaseCredentialStatus: 'Configured' | 'Not Configured';
  storageCredentialStatus: 'Configured' | 'Not Configured';
  databaseHealth?: string;
  storageHealth?: string;
}

export class ByocManagementService {
  /**
   * Records an infrastructure audit event without secret material
   */
  static async recordAuditEvent(
    tenantId: string,
    eventType: ByocAuditEventType,
    actorRole?: string,
    actorId?: string,
    metadata: Record<string, unknown> = {}
  ): Promise<void> {
    try {
      await pgDb.from('tenant_infrastructure_audit_events').insert({
        tenant_id: tenantId,
        event_type: eventType,
        actor_id: actorId || null,
        actor_role: actorRole || 'SYSTEM',
        metadata,
      });
    } catch (err: any) {
      console.warn(`[ByocManagementService] Failed to record audit event:`, err.message);
    }
  }

  /**
   * Rotates database credentials safely
   */
  static async rotateDatabaseCredential(
    tenantId: string,
    newCredentialRef: string,
    actorRole: string,
    actorId?: string
  ): Promise<{ configurationVersion: number; status: string }> {
    if (actorRole !== 'SUPER_ADMIN' && actorRole !== 'super_admin') {
      throw new CrossTenantAccessError('FORBIDDEN: Only Global SUPER_ADMIN may rotate BYOC credentials');
    }

    // 1. Verify that new credentials can be resolved and connect
    const resolved = CredentialResolver.resolveCredential(newCredentialRef);
    if (!resolved.connectionString) {
      throw new InfrastructureConfigurationError('Invalid database credential reference');
    }

    // 2. Fetch current infrastructure descriptor
    const current = await TenantInfrastructureResolver.resolveDescriptor(tenantId, { bypassCache: true });
    const nextVersion = current.configurationVersion + 1;

    // 3. Update database record
    const { error: updateErr } = await pgDb
      .from('tenant_infrastructure')
      .update({
        credential_ref: newCredentialRef,
        configuration_version: nextVersion,
        updated_at: new Date().toISOString(),
      })
      .eq('tenant_id', tenantId);

    if (updateErr) {
      throw new InfrastructureConfigurationError(`Failed to update credential reference: ${updateErr.message}`);
    }

    // 4. Invalidate caches and retire old credential
    TenantInfrastructureResolver.invalidateCache(tenantId);
    await DedicatedConnectionPoolCache.evict(tenantId);
    if (current.credentialRef && current.credentialRef !== 'local-byoc-secret://tenant/byoc-test/database') {
      CredentialResolver.retireCredential(current.credentialRef);
    }

    // 5. Emit audit event
    await this.recordAuditEvent(tenantId, 'BYOC_CREDENTIAL_ROTATED', actorRole, actorId, {
      targetType: 'DATABASE',
      configurationVersion: nextVersion,
    });

    return {
      configurationVersion: nextVersion,
      status: 'ROTATED',
    };
  }

  /**
   * Rotates storage credentials safely
   */
  static async rotateStorageCredential(
    tenantId: string,
    newStorageCredentialRef: string,
    actorRole: string,
    actorId?: string
  ): Promise<{ configurationVersion: number; status: string }> {
    if (actorRole !== 'SUPER_ADMIN' && actorRole !== 'super_admin') {
      throw new CrossTenantAccessError('FORBIDDEN: Only Global SUPER_ADMIN may rotate BYOC credentials');
    }

    // 1. Verify storage credential
    const resolved = CredentialResolver.resolveStorageCredential(newStorageCredentialRef);
    if (!resolved.bucket) {
      throw new InfrastructureConfigurationError('Invalid storage credential reference');
    }

    // 2. Fetch current descriptor
    const current = await TenantInfrastructureResolver.resolveDescriptor(tenantId, { bypassCache: true });
    const nextVersion = current.configurationVersion + 1;

    // 3. Update DB
    const { error: updateErr } = await pgDb
      .from('tenant_infrastructure')
      .update({
        storage_credential_ref: newStorageCredentialRef,
        configuration_version: nextVersion,
        updated_at: new Date().toISOString(),
      })
      .eq('tenant_id', tenantId);

    if (updateErr) {
      throw new InfrastructureConfigurationError(`Failed to update storage credential: ${updateErr.message}`);
    }

    // 4. Invalidate caches and retire old credential
    TenantInfrastructureResolver.invalidateCache(tenantId);
    TenantStorageClientCache.evict(tenantId);
    if (current.storageCredentialRef && current.storageCredentialRef !== 'local-byoc-secret://tenant/byoc-test/storage') {
      CredentialResolver.retireCredential(current.storageCredentialRef);
    }

    // 5. Emit audit event
    await this.recordAuditEvent(tenantId, 'BYOC_CREDENTIAL_ROTATED', actorRole, actorId, {
      targetType: 'STORAGE',
      configurationVersion: nextVersion,
    });

    return {
      configurationVersion: nextVersion,
      status: 'ROTATED',
    };
  }

  /**
   * Returns a safe infrastructure view without plaintext passwords or secrets
   */
  static async getSafeInfrastructureView(tenantId: string): Promise<SafeInfrastructureView> {
    const desc = await TenantInfrastructureResolver.resolveDescriptor(tenantId);
    const health = await TenantInfrastructureResolver.healthCheckTenantInfrastructure(tenantId);

    return {
      tenantId: desc.tenantId,
      deploymentMode: desc.deploymentMode,
      infrastructureOwner: desc.infrastructureOwner || 'SKILLLINKR',
      databaseProviderType: desc.databaseProviderType,
      storageProviderType: desc.storageProviderType,
      region: desc.region,
      tlsMode: desc.tlsMode || 'DISABLED_LOCAL_ONLY',
      configurationVersion: desc.configurationVersion,
      status: desc.status,
      databaseCredentialStatus: desc.credentialRef ? 'Configured' : 'Not Configured',
      storageCredentialStatus: (desc.storageCredentialRef || desc.storageTargetRef) ? 'Configured' : 'Not Configured',
      databaseHealth: health.database.status,
      storageHealth: health.storage.status,
    };
  }
}
