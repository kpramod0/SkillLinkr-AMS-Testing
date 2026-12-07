/**
 * Multi-Tenant Architecture Phase 11: Branding Asset Storage Service
 * Refactored to consume StorageProvider rather than direct Supabase Storage
 */

import crypto from 'crypto';
import { StorageProvider } from '../infrastructure/storage-provider.interface';
import { TenantInfrastructureResolver } from '../infrastructure/tenant-infrastructure-resolver';
import { LocalFileSecurityScanner } from '../infrastructure/storage/file-security-scanner';
import {
  validateTenantId,
  validateStorageKey,
  validateLogoFile,
  validateFaviconFile,
} from './validation';

const BUCKET_NAME = 'tenant-branding';

export interface UploadAssetResult {
  storageKey: string;
  publicUrl: string;
}

export class TenantBrandingStorageService {
  /**
   * Resolves storage provider for tenant
   */
  private static async getStorageProvider(tenantId: string): Promise<StorageProvider> {
    const ctx = await TenantInfrastructureResolver.resolveInfrastructureContext(tenantId);
    return ctx.storageProvider;
  }

  /**
   * Uploads and secures a university logo asset.
   */
  static async uploadLogo(
    tenantId: string,
    buffer: Buffer,
    version: number
  ): Promise<UploadAssetResult> {
    const validTenantId = validateTenantId(tenantId);
    const { mimeType, extension } = validateLogoFile(buffer);

    // File security scanner validation
    const scanner = new LocalFileSecurityScanner();
    const scanResult = await scanner.scanBuffer(buffer, mimeType);
    if (!scanResult.clean) {
      throw new Error(`Security validation failed: ${scanResult.threatName || 'Malware detected'}`);
    }

    const randomSuffix = crypto.randomBytes(8).toString('hex');
    const storageKey = `${validTenantId}/logo/logo_v${version}_${randomSuffix}.${extension}`;
    validateStorageKey(storageKey, validTenantId);

    const provider = await this.getStorageProvider(validTenantId);
    const result = await provider.putObject(
      {
        tenantId: validTenantId,
        bucket: BUCKET_NAME,
        key: storageKey,
        contentType: mimeType,
      },
      buffer,
      { contentType: mimeType, upsert: true }
    );

    if (!result.publicUrl?.startsWith('http://') && !result.publicUrl?.startsWith('https://')) {
      throw new Error('BRANDING_STORAGE_UNAVAILABLE: Logo was not saved to persistent storage. Please retry.');
    }

    return {
      storageKey: result.key,
      publicUrl: result.publicUrl,
    };
  }

  /**
   * Uploads and secures a university favicon asset.
   */
  static async uploadFavicon(
    tenantId: string,
    buffer: Buffer,
    version: number
  ): Promise<UploadAssetResult> {
    const validTenantId = validateTenantId(tenantId);
    const { mimeType, extension } = validateFaviconFile(buffer);

    // File security scanner validation
    const scanner = new LocalFileSecurityScanner();
    const scanResult = await scanner.scanBuffer(buffer, mimeType);
    if (!scanResult.clean) {
      throw new Error(`Security validation failed: ${scanResult.threatName || 'Malware detected'}`);
    }

    const randomSuffix = crypto.randomBytes(8).toString('hex');
    const storageKey = `${validTenantId}/favicon/favicon_v${version}_${randomSuffix}.${extension}`;
    validateStorageKey(storageKey, validTenantId);

    const provider = await this.getStorageProvider(validTenantId);
    const result = await provider.putObject(
      {
        tenantId: validTenantId,
        bucket: BUCKET_NAME,
        key: storageKey,
        contentType: mimeType,
      },
      buffer,
      { contentType: mimeType, upsert: true }
    );

    if (!result.publicUrl?.startsWith('http://') && !result.publicUrl?.startsWith('https://')) {
      throw new Error('BRANDING_STORAGE_UNAVAILABLE: Favicon was not saved to persistent storage. Please retry.');
    }

    return {
      storageKey: result.key,
      publicUrl: result.publicUrl,
    };
  }

  /**
   * Deletes an asset from storage.
   */
  static async deleteAsset(tenantId: string, storageKey: string | null | undefined): Promise<void> {
    if (!storageKey) return;
    const validTenantId = validateTenantId(tenantId);
    validateStorageKey(storageKey, validTenantId);

    try {
      const provider = await this.getStorageProvider(validTenantId);
      await provider.deleteObject({
        tenantId: validTenantId,
        bucket: BUCKET_NAME,
        key: storageKey,
      });
    } catch {
      // Ignore storage cleanup failures
    }
  }
}
