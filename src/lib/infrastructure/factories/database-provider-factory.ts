/**
 * Multi-Tenant Architecture Phase 12-13: Dedicated Database Per University & BYOC
 * Database Provider Factory
 */

import { DatabaseProvider } from '../database-provider.interface';
import { TenantInfrastructureDescriptor } from '../types';
import { SharedSupabaseDatabaseProvider } from '../adapters/supabase-database-provider';
import { DedicatedPostgresDatabaseProvider } from '../adapters/dedicated-postgres-provider';
import { UniversityPostgresDatabaseProvider } from '../adapters/university-postgres-provider';
import { ReadOnlyQuiesceDatabaseProvider } from '../adapters/quiesce-providers';
import { DedicatedConnectionPoolCache } from '../connection-pool-cache';
import { CredentialResolver } from '../credential-resolver';
import { InfrastructureCapabilityError, InfrastructureConfigurationError } from '../errors';

export class DatabaseProviderFactory {
  private static sharedSupabaseInstance: DatabaseProvider | null = null;
  private static mockOverride: DatabaseProvider | null = null;

  /**
   * Sets a mock override for unit testing without touching real database
   */
  static setMockProvider(provider: DatabaseProvider | null): void {
    this.mockOverride = provider;
  }

  /**
   * Resolves the runtime DatabaseProvider for the given tenant infrastructure descriptor
   */
  static getDatabaseProvider(descriptor: TenantInfrastructureDescriptor): DatabaseProvider {
    if (this.mockOverride) {
      return this.mockOverride;
    }

    if (!descriptor) {
      throw new InfrastructureConfigurationError('Tenant infrastructure descriptor is missing or null');
    }

    if (descriptor.status === 'DISABLED') {
      throw new InfrastructureConfigurationError('Tenant infrastructure is administratively disabled');
    }

    const provider = this.resolveRawDatabaseProvider(descriptor);

    if (descriptor.status === 'MIGRATION_READ_ONLY' || descriptor.status === 'MIGRATED_SOURCE_READ_ONLY') {
      return new ReadOnlyQuiesceDatabaseProvider(provider, descriptor.tenantId);
    }

    return provider;
  }

  private static resolveRawDatabaseProvider(descriptor: TenantInfrastructureDescriptor): DatabaseProvider {
    switch (descriptor.databaseProviderType) {
      case 'SUPABASE_POSTGRES': {
        if (descriptor.deploymentMode !== 'SHARED_DB') {
          throw new InfrastructureCapabilityError(
            `Database provider '${descriptor.databaseProviderType}' with deployment mode '${descriptor.deploymentMode}' requires dedicated POSTGRES configuration.`
          );
        }

        // Return cached shared provider instance (reuses connection pool)
        if (!this.sharedSupabaseInstance) {
          this.sharedSupabaseInstance = new SharedSupabaseDatabaseProvider({
            targetRef: descriptor.databaseTargetRef,
            region: descriptor.region,
          });
        }
        return this.sharedSupabaseInstance;
      }

      case 'POSTGRES': {
        if (descriptor.deploymentMode !== 'DEDICATED_DB' && descriptor.deploymentMode !== 'BYOC') {
          throw new InfrastructureConfigurationError(
            `Database provider 'POSTGRES' requires deployment mode 'DEDICATED_DB' or 'BYOC' (found '${descriptor.deploymentMode}')`
          );
        }

        if (descriptor.deploymentMode === 'BYOC') {
          // Route BYOC POSTGRES to UniversityPostgresDatabaseProvider
          return this.getUniversityPostgresProvider(descriptor);
        }

        // Check connection pool cache
        const cached = DedicatedConnectionPoolCache.get<DedicatedPostgresDatabaseProvider>(
          descriptor.tenantId,
          descriptor.configurationVersion
        );
        if (cached) {
          return cached;
        }

        // Resolve credentials server-side
        const cred = CredentialResolver.resolveCredential(descriptor.credentialRef);

        const dedicatedProvider = new DedicatedPostgresDatabaseProvider({
          tenantId: descriptor.tenantId,
          institutionId: descriptor.institutionId || '',
          connectionString: cred.connectionString,
          targetRef: descriptor.databaseTargetRef,
          region: descriptor.region,
        });

        // Store into cache
        DedicatedConnectionPoolCache.set(
          descriptor.tenantId,
          descriptor.configurationVersion,
          dedicatedProvider
        ).catch((err) => {
          console.warn('[DatabaseProviderFactory] Pool cache error:', err.message);
        });

        return dedicatedProvider;
      }

      case 'UNIVERSITY_POSTGRES': {
        if (descriptor.deploymentMode !== 'BYOC') {
          throw new InfrastructureCapabilityError(
            `PROVIDER_NOT_IMPLEMENTED: Database provider 'UNIVERSITY_POSTGRES' is not supported for deployment mode '${descriptor.deploymentMode}'`
          );
        }
        return this.getUniversityPostgresProvider(descriptor);
      }

      case 'LOCAL_POSTGRES': {
        if (descriptor.deploymentMode !== 'ON_PREM' && descriptor.deploymentMode !== 'AIR_GAPPED') {
          throw new InfrastructureConfigurationError(
            `Database provider 'LOCAL_POSTGRES' requires deployment mode 'ON_PREM' or 'AIR_GAPPED' (found '${descriptor.deploymentMode}')`
          );
        }
        return this.getLocalPostgresProvider(descriptor);
      }

      case 'MANAGED_POSTGRES':
        throw new InfrastructureCapabilityError(
          `PROVIDER_NOT_IMPLEMENTED: Database provider '${descriptor.databaseProviderType}' is not implemented in this phase.`
        );

      default:
        throw new InfrastructureCapabilityError(
          `PROVIDER_NOT_IMPLEMENTED: Unknown database provider '${(descriptor as any).databaseProviderType}'`
        );
    }
  }

  private static getLocalPostgresProvider(descriptor: TenantInfrastructureDescriptor): DatabaseProvider {
    const cached = DedicatedConnectionPoolCache.get<any>(
      descriptor.tenantId,
      descriptor.configurationVersion
    );
    if (cached) {
      return cached;
    }

    const cred = CredentialResolver.resolveCredential(descriptor.credentialRef);
    const { LocalPostgresDatabaseProvider } = require('../adapters/local-postgres-provider');
    const localProvider = new LocalPostgresDatabaseProvider({
      tenantId: descriptor.tenantId,
      institutionId: descriptor.institutionId || '',
      connectionString: cred.connectionString,
      targetRef: descriptor.databaseTargetRef,
      region: descriptor.region,
    });

    DedicatedConnectionPoolCache.set(
      descriptor.tenantId,
      descriptor.configurationVersion,
      localProvider
    ).catch((err: any) => {
      console.warn('[DatabaseProviderFactory] Local pool cache error:', err.message);
    });

    return localProvider;
  }

  private static getUniversityPostgresProvider(descriptor: TenantInfrastructureDescriptor): DatabaseProvider {
    // Check connection pool cache
    const cached = DedicatedConnectionPoolCache.get<UniversityPostgresDatabaseProvider>(
      descriptor.tenantId,
      descriptor.configurationVersion
    );
    if (cached) {
      return cached;
    }

    // Resolve credentials server-side
    const cred = CredentialResolver.resolveCredential(descriptor.credentialRef);

    const universityProvider = new UniversityPostgresDatabaseProvider({
      tenantId: descriptor.tenantId,
      institutionId: descriptor.institutionId || '',
      connectionString: cred.connectionString,
      targetRef: descriptor.databaseTargetRef,
      region: descriptor.region,
      tlsMode: descriptor.tlsMode || 'DISABLED_LOCAL_ONLY',
    });

    // Store into cache
    DedicatedConnectionPoolCache.set(
      descriptor.tenantId,
      descriptor.configurationVersion,
      universityProvider
    ).catch((err) => {
      console.warn('[DatabaseProviderFactory] University pool cache error:', err.message);
    });

    return universityProvider;
  }

  static reset(): void {
    this.sharedSupabaseInstance = null;
    this.mockOverride = null;
  }

  static async shutdown(): Promise<void> {
    await DedicatedConnectionPoolCache.clear();
    this.reset();
  }
}
