/**
 * Multi-Tenant Architecture Phase 11-13: Database + Storage Provider Abstraction & BYOC
 * Tenant Infrastructure Resolver
 */

import { pgDb } from '@/lib/pg-db';
import {
  TenantInfrastructureDescriptor,
  TenantInfrastructureHealth,
  DatabaseProviderType,
  StorageProviderType,
  DeploymentMode,
  InfrastructureStatus,
  InfrastructureOwner,
  TlsMode,
  HealthStatus,
  QueryResult,
  HealthCheckResult,
  ConnectionMetadata,
  StorageObjectRef,
  StorageObjectResult,
  StorageObjectDownload,
  StorageObjectInfo,
  StorageUploadOptions,
} from './types';
import { DatabaseProvider, DatabaseTransaction } from './database-provider.interface';
import { StorageProvider } from './storage-provider.interface';
import { EmailProvider } from './email-provider.interface';
import { DnsProvider } from './dns-provider.interface';
import { BackupProvider } from './backup-provider.interface';
import { ComputeProvider } from './compute-provider.interface';
import { DatabaseProviderFactory } from './factories/database-provider-factory';
import { StorageProviderFactory } from './factories/storage-provider-factory';
import { EmailProviderFactory } from './factories/email-provider-factory';
import { DnsProviderFactory } from './factories/dns-provider-factory';
import { BackupProviderFactory } from './factories/backup-provider-factory';
import { ComputeProviderFactory } from './factories/compute-provider-factory';
import {
  InfrastructureConfigurationError,
  CrossTenantAccessError,
  TenantMigrationInProgressError,
} from './errors';
import {
  ReadOnlyQuiesceDatabaseProvider,
  ReadOnlyQuiesceStorageProvider,
} from './adapters/quiesce-providers';
import { localDevStore } from '../repositories/local-dev-store';


export interface TenantInfrastructureContext {
  tenantId: string;
  institutionId?: string;
  deploymentMode: DeploymentMode;
  databaseProvider: DatabaseProvider;
  storageProvider: StorageProvider;
  emailProvider?: EmailProvider;
  dnsProvider?: DnsProvider;
  backupProvider?: BackupProvider;
  computeProvider?: ComputeProvider;
  descriptor: TenantInfrastructureDescriptor;
}

interface CachedDescriptor {
  descriptor: TenantInfrastructureDescriptor;
  cachedAt: number;
}

const INFRA_CACHE_TTL_MS = 60 * 1000; // 60 seconds
const descriptorCache = new Map<string, CachedDescriptor>();

export class TenantInfrastructureResolver {
  /**
   * Validates client requests do not attempt to spoof or select infrastructure provider
   */
  static assertNoClientProviderOverride(requestOrHeaders?: any): void {
    if (!requestOrHeaders) return;

    let headers: any = null;
    let searchParams: URLSearchParams | null = null;

    if (typeof requestOrHeaders.headers?.get === 'function') {
      headers = requestOrHeaders.headers;
    } else if (requestOrHeaders.headers && typeof requestOrHeaders.headers === 'object') {
      headers = {
        get: (k: string) => requestOrHeaders.headers[k] || requestOrHeaders.headers[k.toLowerCase()] || null,
      };
    }

    if (requestOrHeaders.nextUrl?.searchParams) {
      searchParams = requestOrHeaders.nextUrl.searchParams;
    } else if (typeof requestOrHeaders.url === 'string') {
      try {
        const u = new URL(requestOrHeaders.url, 'http://localhost');
        searchParams = u.searchParams;
      } catch {
        // ignore
      }
    }

    if (headers) {
      const dbHdr = headers.get('x-db-provider') || headers.get('x-database-provider');
      const storageHdr = headers.get('x-storage-provider');
      const tenantHdr = headers.get('x-tenant-override');
      if (dbHdr || storageHdr || tenantHdr) {
        throw new CrossTenantAccessError('Client cannot specify infrastructure provider headers');
      }
    }

    if (searchParams) {
      if (
        searchParams.has('database') ||
        searchParams.has('provider') ||
        searchParams.has('db_provider') ||
        searchParams.has('storage_provider')
      ) {
        throw new CrossTenantAccessError('Client cannot select infrastructure provider via query parameters');
      }
    }
  }

  /**
   * Resolves authoritative infrastructure descriptor for a tenant from the database
   */
  static async resolveDescriptor(
    tenantId: string,
    options?: { bypassCache?: boolean }
  ): Promise<TenantInfrastructureDescriptor> {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new InfrastructureConfigurationError('Invalid or missing tenant UUID');
    }

    // 1. Cache lookup
    if (!options?.bypassCache) {
      const cached = descriptorCache.get(tenantId);
      if (cached && Date.now() - cached.cachedAt < INFRA_CACHE_TTL_MS) {
        return cached.descriptor;
      }
    }

    // 2. Authoritative database query with timeout race
    let infraRow: any = null;
    try {
      const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
      const { data } = await Promise.race([
        pgDb.from('tenant_infrastructure').select('*').eq('tenant_id', tenantId).maybeSingle(),
        timeoutPromise
      ]);
      infraRow = data;
    } catch {}

    // 3. Fallback to querying tenant row if infrastructure record not yet created
    if (!infraRow) {
      let tenantRow: any = null;
      try {
        const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
        const { data } = await Promise.race([
          pgDb.from('tenants').select('id, institution_id, deployment_mode, status').eq('id', tenantId).maybeSingle(),
          timeoutPromise
        ]);
        tenantRow = data;
      } catch {}

      if (!tenantRow) {
        const local = localDevStore.getTenants().find(t => t.id === tenantId || t.slug === tenantId || t.institution_id === tenantId);
        if (local) {
          tenantRow = {
            id: local.id,
            institution_id: local.institution_id,
            deployment_mode: 'SHARED_DB',
            status: local.status || 'ACTIVE'
          };
        } else {
          tenantRow = {
            id: tenantId,
            institution_id: 'univ-kiit-001',
            deployment_mode: 'SHARED_DB',
            status: 'ACTIVE'
          };
        }
      }

      const depMode = (tenantRow.deployment_mode as DeploymentMode) || 'SHARED_DB';
      const defaultDesc: TenantInfrastructureDescriptor = {
        tenantId: tenantRow.id,
        institutionId: tenantRow.institution_id,
        deploymentMode: depMode,
        databaseProviderType: 'SUPABASE_POSTGRES',
        storageProviderType: 'SUPABASE_STORAGE',
        databaseTargetRef: 'shared://ams-primary',
        storageTargetRef: 'shared://ams-storage',
        credentialRef: 'shared://ams-primary',
        storageCredentialRef: 'shared://ams-storage',
        region: 'local',
        tlsMode: 'DISABLED_LOCAL_ONLY',
        infrastructureOwner: 'SKILLLINKR',
        configurationVersion: 1,
        status: (tenantRow.status as InfrastructureStatus) || 'ACTIVE',
      };

      try {
        await pgDb.from('tenant_infrastructure').insert({
          tenant_id: defaultDesc.tenantId,
          deployment_mode: defaultDesc.deploymentMode,
          database_provider_type: defaultDesc.databaseProviderType,
          storage_provider_type: defaultDesc.storageProviderType,
          database_target_ref: defaultDesc.databaseTargetRef,
          storage_target_ref: defaultDesc.storageTargetRef,
          credential_ref: defaultDesc.credentialRef,
          storage_credential_ref: defaultDesc.storageCredentialRef,
          region: defaultDesc.region,
          tls_mode: defaultDesc.tlsMode,
          infrastructure_owner: defaultDesc.infrastructureOwner,
          configuration_version: defaultDesc.configurationVersion,
          status: defaultDesc.status,
        });
      } catch {
        // Continue even if concurrent insert raced
      }

      descriptorCache.set(tenantId, { descriptor: defaultDesc, cachedAt: Date.now() });
      return defaultDesc;
    }

    // 4. Fetch institution_id and deployment_mode from tenants table if needed
    let institutionId = infraRow.institution_id;
    let deploymentMode: DeploymentMode = (infraRow.deployment_mode as DeploymentMode) || 'SHARED_DB';

    const { data: tenantMeta } = await pgDb
      .from('tenants')
      .select('institution_id, deployment_mode')
      .eq('id', tenantId)
      .maybeSingle();

    if (tenantMeta) {
      if (!institutionId) {
        institutionId = tenantMeta.institution_id;
      }
      if (tenantMeta.deployment_mode) {
        deploymentMode = tenantMeta.deployment_mode as DeploymentMode;
      }
    }

    const descriptor: TenantInfrastructureDescriptor = {
      tenantId: infraRow.tenant_id,
      institutionId,
      deploymentMode,
      databaseProviderType: infraRow.database_provider_type as DatabaseProviderType,
      storageProviderType: infraRow.storage_provider_type as StorageProviderType,
      databaseTargetRef: infraRow.database_target_ref,
      storageTargetRef: infraRow.storage_target_ref,
      credentialRef: infraRow.credential_ref,
      storageCredentialRef: infraRow.storage_credential_ref || undefined,
      endpointRef: infraRow.endpoint_ref || undefined,
      region: infraRow.region,
      tlsMode: (infraRow.tls_mode as TlsMode) || 'DISABLED_LOCAL_ONLY',
      infrastructureOwner: (infraRow.infrastructure_owner as InfrastructureOwner) || (deploymentMode === 'BYOC' ? 'UNIVERSITY' : 'SKILLLINKR'),
      configurationVersion: infraRow.configuration_version,
      status: infraRow.status as InfrastructureStatus,
      createdAt: infraRow.created_at,
      updatedAt: infraRow.updated_at,
    };

    descriptorCache.set(tenantId, { descriptor, cachedAt: Date.now() });
    return descriptor;
  }

  /**
   * Resolves the full runtime TenantInfrastructureContext for a tenant
   */
  static async resolveInfrastructureContext(
    tenantId: string,
    options?: { bypassCache?: boolean; requestOrHeaders?: any }
  ): Promise<TenantInfrastructureContext> {
    if (options?.requestOrHeaders) {
      this.assertNoClientProviderOverride(options.requestOrHeaders);
    }

    const descriptor = await this.resolveDescriptor(tenantId, { bypassCache: options?.bypassCache });
    let databaseProvider = DatabaseProviderFactory.getDatabaseProvider(descriptor);
    let storageProvider = StorageProviderFactory.getStorageProvider(descriptor);

    if (descriptor.status === 'MIGRATION_READ_ONLY' || descriptor.status === 'MIGRATED_SOURCE_READ_ONLY') {
      databaseProvider = new ReadOnlyQuiesceDatabaseProvider(databaseProvider, descriptor.tenantId);
      storageProvider = new ReadOnlyQuiesceStorageProvider(storageProvider, descriptor.tenantId);
    }

    const emailProvider = EmailProviderFactory.getEmailProvider();
    const dnsProvider = DnsProviderFactory.getDnsProvider();
    const backupProvider = BackupProviderFactory.getBackupProvider();
    const computeProvider = ComputeProviderFactory.getComputeProvider();

    return {
      tenantId: descriptor.tenantId,
      institutionId: descriptor.institutionId,
      deploymentMode: descriptor.deploymentMode,
      databaseProvider,
      storageProvider,
      emailProvider,
      dnsProvider,
      backupProvider,
      computeProvider,
      descriptor,
    };
  }

  /**
   * Performs an end-to-end health check of a tenant's infrastructure (Section 40 & 41)
   */
  static async healthCheckTenantInfrastructure(tenantId: string): Promise<TenantInfrastructureHealth> {
    const descriptor = await this.resolveDescriptor(tenantId);
    const dbProvider = DatabaseProviderFactory.getDatabaseProvider(descriptor);
    const storageProvider = StorageProviderFactory.getStorageProvider(descriptor);

    const [dbHealth, storageHealth] = await Promise.all([
      dbProvider.healthCheck(),
      storageProvider.healthCheck(),
    ]);

    let overallStatus: HealthStatus = 'HEALTHY';

    if (dbHealth.status === 'MISCONFIGURED' || storageHealth.status === 'MISCONFIGURED') {
      overallStatus = 'MISCONFIGURED';
    } else if (dbHealth.status === 'UNAVAILABLE') {
      // If DB is unavailable, platform cannot execute academic operations
      overallStatus = 'UNAVAILABLE';
    } else if (storageHealth.status === 'UNAVAILABLE' || storageHealth.status === 'DEGRADED') {
      // Section 41: DB healthy, Storage unavailable -> DEGRADED
      overallStatus = 'DEGRADED';
    } else if (dbHealth.status === 'DEGRADED') {
      overallStatus = 'DEGRADED';
    }

    return {
      tenantId,
      overallStatus,
      database: dbHealth,
      storage: storageHealth,
      checkedAt: new Date().toISOString(),
    };
  }

  /**
   * Clears the descriptor cache for a tenant or all tenants
   */
  static invalidateCache(tenantId?: string): void {
    if (tenantId) {
      descriptorCache.delete(tenantId);
    } else {
      descriptorCache.clear();
    }
  }

  static clearCache(): void {
    this.invalidateCache();
  }

  /**
   * Resolves tenant infrastructure descriptor by incoming hostname
   */
  static async resolveByHostname(
    hostname: string
  ): Promise<TenantInfrastructureDescriptor | null> {
    const cleanHost = hostname.trim().toLowerCase();
    const { data: hostRow } = await pgDb
      .from('tenant_hostnames')
      .select('tenant_id')
      .eq('hostname', cleanHost)
      .eq('status', 'ACTIVE')
      .maybeSingle();

    if (!hostRow?.tenant_id) {
      return null;
    }

    return this.resolveDescriptor(hostRow.tenant_id);
  }
}
