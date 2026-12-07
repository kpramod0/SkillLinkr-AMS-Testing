/**
 * Multi-Tenant Architecture Phase 11-13: Complete Database + Storage Provider Abstraction & BYOC
 * Storage Provider Factory
 */

import { StorageProvider } from '../storage-provider.interface';
import { TenantInfrastructureDescriptor } from '../types';
import { SupabaseStorageProvider } from '../adapters/supabase-storage-provider';
import { S3CompatibleStorageProvider } from '../adapters/s3-compatible-storage-provider';
import { ReadOnlyQuiesceStorageProvider } from '../adapters/quiesce-providers';
import { TenantStorageClientCache } from '../storage-client-cache';
import { CredentialResolver } from '../credential-resolver';
import { InfrastructureCapabilityError, InfrastructureConfigurationError } from '../errors';

export class StorageProviderFactory {
  private static sharedStorageInstance: StorageProvider | null = null;
  private static mockOverride: StorageProvider | null = null;

  /**
   * Sets a mock override for unit testing without touching real storage
   */
  static setMockProvider(provider: StorageProvider | null): void {
    this.mockOverride = provider;
  }

  /**
   * Directly creates or resolves a StorageProvider instance by type
   */
  static create(type: string = 'S3_COMPATIBLE'): StorageProvider {
    if (this.mockOverride) {
      return this.mockOverride;
    }
    if (type === 'SUPABASE' || type === 'SUPABASE_STORAGE') {
      if (!this.sharedStorageInstance) {
        this.sharedStorageInstance = new SupabaseStorageProvider('supabase-storage-shared');
      }
      return this.sharedStorageInstance;
    }
    if (process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY) {
      return new S3CompatibleStorageProvider({
        tenantId: 'global',
        bucket: process.env.R2_BUCKET || 'skilllinkr-academic-storage',
        endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
        useSsl: true,
        targetRef: 'r2-storage-global',
      });
    }
    const { MockStorageProvider } = require('../adapters/mock-storage-provider');
    return new MockStorageProvider();
  }

  /**
   * Resolves the runtime StorageProvider for the given tenant infrastructure descriptor
   */
  static getStorageProvider(descriptor: TenantInfrastructureDescriptor): StorageProvider {
    if (this.mockOverride) {
      return this.mockOverride;
    }

    if (!descriptor) {
      throw new InfrastructureConfigurationError('Tenant infrastructure descriptor is missing or null');
    }

    if (descriptor.status === 'DISABLED') {
      throw new InfrastructureConfigurationError('Tenant infrastructure is administratively disabled');
    }

    const provider = this.resolveRawStorageProvider(descriptor);

    if (descriptor.status === 'MIGRATION_READ_ONLY' || descriptor.status === 'MIGRATED_SOURCE_READ_ONLY') {
      return new ReadOnlyQuiesceStorageProvider(provider, descriptor.tenantId);
    }

    return provider;
  }

  private static resolveRawStorageProvider(descriptor: TenantInfrastructureDescriptor): StorageProvider {
    switch (descriptor.storageProviderType) {
      case 'SUPABASE_STORAGE': {
        if (!this.sharedStorageInstance) {
          this.sharedStorageInstance = new SupabaseStorageProvider(descriptor.storageTargetRef);
        }
        return this.sharedStorageInstance;
      }

      case 'S3_COMPATIBLE':
      case 'MINIO': {
        // Check storage client cache
        const cached = TenantStorageClientCache.get(
          descriptor.tenantId,
          descriptor.configurationVersion
        );
        if (cached) {
          return cached;
        }

        // Resolve storage credential reference server-side
        const storageRef = descriptor.storageCredentialRef || descriptor.storageTargetRef;
        const cred = CredentialResolver.resolveStorageCredential(storageRef);

        const s3Provider = new S3CompatibleStorageProvider({
          tenantId: descriptor.tenantId,
          bucket: cred.bucket,
          endpoint: cred.endpoint,
          region: cred.region || descriptor.region,
          accessKeyId: cred.accessKeyId,
          secretAccessKey: cred.secretAccessKey,
          useSsl: cred.useSsl,
          targetRef: descriptor.storageTargetRef,
        });

        // Cache provider instance
        TenantStorageClientCache.set(
          descriptor.tenantId,
          descriptor.configurationVersion,
          s3Provider
        );

        return s3Provider;
      }

      case 'LOCAL_S3_COMPATIBLE': {
        const cached = TenantStorageClientCache.get(
          descriptor.tenantId,
          descriptor.configurationVersion
        );
        if (cached) {
          return cached;
        }

        const { LocalS3CompatibleStorageProvider } = require('../adapters/local-s3-provider');
        const localS3 = new LocalS3CompatibleStorageProvider({
          tenantId: descriptor.tenantId,
          bucket: 'local-academic-storage',
        });

        TenantStorageClientCache.set(
          descriptor.tenantId,
          descriptor.configurationVersion,
          localS3
        );

        return localS3;
      }

      default:
        throw new InfrastructureCapabilityError(
          `PROVIDER_NOT_IMPLEMENTED: Unknown storage provider '${(descriptor as any).storageProviderType}'`
        );
    }
  }

  static reset(): void {
    this.sharedStorageInstance = null;
    this.mockOverride = null;
    TenantStorageClientCache.clear();
  }
}
