/**
 * Multi-Tenant Architecture Phase 11: Complete Database + Storage Provider Abstraction
 * Mock Storage Provider for Deterministic Testing Without Supabase
 */

import { StorageProvider } from '../storage-provider.interface';
import {
  StorageProviderType,
  StorageObjectRef,
  StorageObjectResult,
  StorageObjectDownload,
  StorageObjectInfo,
  StorageUploadOptions,
  HealthCheckResult,
} from '../types';
import {
  StorageUnavailableError,
  ObjectNotFoundError,
  CrossTenantAccessError,
} from '../errors';

export class MockStorageProvider implements StorageProvider {
  readonly providerType: StorageProviderType = 'SUPABASE_STORAGE';
  private storage: Map<string, { buffer: Buffer; contentType: string; updatedAt: string }> = new Map();
  private isAvailable = true;

  setAvailable(available: boolean): void {
    this.isAvailable = available;
  }

  clear(): void {
    this.storage.clear();
    this.isAvailable = true;
  }

  private assertTenantNamespace(ref: StorageObjectRef): void {
    if (!ref.tenantId) {
      throw new CrossTenantAccessError('Storage operation requires valid tenantId');
    }
    const cleanKey = ref.key.replace(/\\/g, '/');
    if (cleanKey.includes('..') || cleanKey.startsWith('/')) {
      throw new CrossTenantAccessError('Invalid path traversal sequence in storage key');
    }
    if (!cleanKey.startsWith(ref.tenantId)) {
      throw new CrossTenantAccessError(
        `Cross-tenant storage reference rejected: Key '${cleanKey}' does not belong to tenant '${ref.tenantId}'`
      );
    }
  }

  async putObject(
    ref: StorageObjectRef,
    data: Buffer | Uint8Array | string,
    options?: StorageUploadOptions
  ): Promise<StorageObjectResult> {
    if (!this.isAvailable) {
      throw new StorageUnavailableError('Mock storage provider simulated offline');
    }
    this.assertTenantNamespace(ref);

    const buffer = Buffer.isBuffer(data)
      ? data
      : typeof data === 'string'
      ? Buffer.from(data, 'utf8')
      : Buffer.from(data);

    const contentType = options?.contentType || ref.contentType || 'application/octet-stream';
    const qualifiedKey = `${ref.bucket}/${ref.key}`;

    this.storage.set(qualifiedKey, {
      buffer,
      contentType,
      updatedAt: new Date().toISOString(),
    });

    return {
      key: ref.key,
      bucket: ref.bucket,
      publicUrl: `https://mock-storage.skilllinkr.local/${ref.bucket}/${ref.key}`,
      sizeBytes: buffer.length,
    };
  }

  async getObject(ref: StorageObjectRef): Promise<StorageObjectDownload> {
    if (!this.isAvailable) {
      throw new StorageUnavailableError('Mock storage provider simulated offline');
    }
    this.assertTenantNamespace(ref);

    const qualifiedKey = `${ref.bucket}/${ref.key}`;
    const obj = this.storage.get(qualifiedKey);
    if (!obj) {
      throw new ObjectNotFoundError(ref.key, ref.bucket);
    }

    return {
      data: obj.buffer,
      contentType: obj.contentType,
      sizeBytes: obj.buffer.length,
    };
  }

  async deleteObject(ref: StorageObjectRef): Promise<boolean> {
    if (!this.isAvailable) {
      throw new StorageUnavailableError('Mock storage provider simulated offline');
    }
    this.assertTenantNamespace(ref);

    const qualifiedKey = `${ref.bucket}/${ref.key}`;
    return this.storage.delete(qualifiedKey);
  }

  async objectExists(ref: StorageObjectRef): Promise<boolean> {
    if (!this.isAvailable) {
      throw new StorageUnavailableError('Mock storage provider simulated offline');
    }
    this.assertTenantNamespace(ref);

    const qualifiedKey = `${ref.bucket}/${ref.key}`;
    return this.storage.has(qualifiedKey);
  }

  getPublicUrl(ref: StorageObjectRef): string {
    this.assertTenantNamespace(ref);
    return `https://mock-storage.skilllinkr.local/${ref.bucket}/${ref.key}`;
  }

  async createSignedReadUrl(ref: StorageObjectRef, expiresInSeconds: number): Promise<string> {
    this.assertTenantNamespace(ref);
    return `https://mock-storage.skilllinkr.local/signed/${ref.bucket}/${ref.key}?exp=${Date.now() + expiresInSeconds * 1000}`;
  }

  async createSignedUploadUrl(ref: StorageObjectRef, expiresInSeconds: number): Promise<string> {
    this.assertTenantNamespace(ref);
    return `https://mock-storage.skilllinkr.local/upload/${ref.bucket}/${ref.key}?token=mock-token`;
  }

  async copyObject(sourceRef: StorageObjectRef, destRef: StorageObjectRef): Promise<StorageObjectResult> {
    const download = await this.getObject(sourceRef);
    return await this.putObject(destRef, download.data, {
      contentType: download.contentType,
    });
  }

  async headObject(ref: StorageObjectRef): Promise<StorageObjectInfo | null> {
    const qualifiedKey = `${ref.bucket}/${ref.key}`;
    const obj = this.storage.get(qualifiedKey);
    if (!obj) return null;
    return {
      key: ref.key,
      sizeBytes: obj.buffer.length,
      updatedAt: obj.updatedAt,
      contentType: obj.contentType,
    };
  }

  async listObjects(prefix: StorageObjectRef): Promise<StorageObjectInfo[]> {
    if (!this.isAvailable) {
      throw new StorageUnavailableError('Mock storage provider simulated offline');
    }
    this.assertTenantNamespace(prefix);

    const results: StorageObjectInfo[] = [];
    const prefixStr = `${prefix.bucket}/${prefix.key}`;

    for (const [key, val] of this.storage.entries()) {
      if (key.startsWith(prefixStr)) {
        const cleanKey = key.slice(prefix.bucket.length + 1);
        results.push({
          key: cleanKey,
          sizeBytes: val.buffer.length,
          updatedAt: val.updatedAt,
          contentType: val.contentType,
        });
      }
    }

    return results;
  }

  async healthCheck(): Promise<HealthCheckResult> {
    if (!this.isAvailable) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: 1,
        error: 'Mock storage simulated unavailable',
      };
    }
    return {
      status: 'HEALTHY',
      providerType: this.providerType,
      latencyMs: 2,
      details: { isMock: true, objectCount: this.storage.size },
    };
  }
}
