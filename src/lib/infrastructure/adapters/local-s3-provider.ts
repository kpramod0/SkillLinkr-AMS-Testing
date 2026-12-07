/**
 * Multi-Tenant Architecture Phase 15: Local S3-Compatible Storage Provider
 * Provides tenant-isolated local object storage for Air-Gapped and On-Prem deployments.
 */

import crypto from 'crypto';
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
  InfrastructureConfigurationError,
} from '../errors';

interface StoredObject {
  buffer: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
  etag: string;
  updatedAt: string;
}

export class LocalS3CompatibleStorageProvider implements StorageProvider {
  readonly providerType: StorageProviderType = 'LOCAL_S3_COMPATIBLE';
  readonly tenantId: string;
  readonly bucket: string;
  readonly endpoint: string;
  private static globalStore: Map<string, StoredObject> = new Map();
  private simulatedDown = false;

  constructor(options: { tenantId: string; bucket?: string; endpoint?: string }) {
    if (!options.tenantId) {
      throw new InfrastructureConfigurationError('Local storage provider requires tenantId');
    }
    this.tenantId = options.tenantId;
    this.bucket = options.bucket || 'local-academic-storage';
    this.endpoint = options.endpoint || 'http://127.0.0.1:9000';
  }

  static clearStore(): void {
    LocalS3CompatibleStorageProvider.globalStore.clear();
  }

  simulateOutage(down: boolean): void {
    this.simulatedDown = down;
  }

  private validateKey(key: string): void {
    if (!key) throw new InfrastructureConfigurationError('Storage key cannot be empty');
    if (key.includes('..') || /%2e%2e/i.test(key) || key.includes('\\') || key.startsWith('/')) {
      throw new CrossTenantAccessError(`Illegal traversal characters detected in storage key: ${key}`);
    }
    if (!key.startsWith(`${this.tenantId}/`)) {
      throw new CrossTenantAccessError(
        `Cross-tenant storage access denied: key '${key}' does not match tenant '${this.tenantId}' prefix`
      );
    }
  }

  async putObject(
    ref: StorageObjectRef,
    data: Buffer | Uint8Array | string,
    options?: StorageUploadOptions
  ): Promise<StorageObjectResult> {
    if (this.simulatedDown) throw new StorageUnavailableError('Local storage service is unavailable');
    if (ref.tenantId !== this.tenantId) {
      throw new CrossTenantAccessError(`Mismatched tenant: expected ${this.tenantId}, got ${ref.tenantId}`);
    }
    this.validateKey(ref.key);

    const buffer = Buffer.isBuffer(data)
      ? data
      : typeof data === 'string'
      ? Buffer.from(data, 'utf8')
      : Buffer.from(data);

    const etag = crypto.createHash('md5').update(buffer).digest('hex');
    const storeKey = `${ref.bucket || this.bucket}:${ref.key}`;

    LocalS3CompatibleStorageProvider.globalStore.set(storeKey, {
      buffer,
      contentType: options?.contentType || 'application/octet-stream',
      metadata: options?.metadata,
      etag: `"${etag}"`,
      updatedAt: new Date().toISOString(),
    });

    return {
      key: ref.key,
      bucket: ref.bucket || this.bucket,
      publicUrl: this.getPublicUrl(ref),
      etag: `"${etag}"`,
      sizeBytes: buffer.length,
    };
  }

  async getObject(ref: StorageObjectRef): Promise<StorageObjectDownload> {
    if (this.simulatedDown) throw new StorageUnavailableError('Local storage service is unavailable');
    this.validateKey(ref.key);

    const storeKey = `${ref.bucket || this.bucket}:${ref.key}`;
    const obj = LocalS3CompatibleStorageProvider.globalStore.get(storeKey);
    if (!obj) {
      throw new ObjectNotFoundError(ref.key, ref.bucket || this.bucket);
    }

    return {
      data: Buffer.from(obj.buffer),
      contentType: obj.contentType,
      sizeBytes: obj.buffer.length,
      metadata: obj.metadata,
    };
  }

  async deleteObject(ref: StorageObjectRef): Promise<boolean> {
    if (this.simulatedDown) throw new StorageUnavailableError('Local storage service is unavailable');
    this.validateKey(ref.key);
    const storeKey = `${ref.bucket || this.bucket}:${ref.key}`;
    return LocalS3CompatibleStorageProvider.globalStore.delete(storeKey);
  }

  async objectExists(ref: StorageObjectRef): Promise<boolean> {
    if (this.simulatedDown) throw new StorageUnavailableError('Local storage service is unavailable');
    this.validateKey(ref.key);
    const storeKey = `${ref.bucket || this.bucket}:${ref.key}`;
    return LocalS3CompatibleStorageProvider.globalStore.has(storeKey);
  }

  getPublicUrl(ref: StorageObjectRef): string {
    this.validateKey(ref.key);
    return `${this.endpoint}/${ref.bucket || this.bucket}/${ref.key}`;
  }

  async createSignedReadUrl(ref: StorageObjectRef, expiresInSeconds = 3600): Promise<string> {
    if (this.simulatedDown) throw new StorageUnavailableError('Local storage service is unavailable');
    this.validateKey(ref.key);
    return `${this.endpoint}/${ref.bucket || this.bucket}/${ref.key}?expires=${Date.now() + expiresInSeconds * 1000}`;
  }

  async createSignedUploadUrl(ref: StorageObjectRef, expiresInSeconds = 3600): Promise<string> {
    if (this.simulatedDown) throw new StorageUnavailableError('Local storage service is unavailable');
    this.validateKey(ref.key);
    return `${this.endpoint}/${ref.bucket || this.bucket}/${ref.key}?upload=1&expires=${Date.now() + expiresInSeconds * 1000}`;
  }

  async copyObject(sourceRef: StorageObjectRef, destRef: StorageObjectRef): Promise<StorageObjectResult> {
    const download = await this.getObject(sourceRef);
    return await this.putObject(destRef, download.data, {
      contentType: download.contentType,
      metadata: download.metadata,
    });
  }

  async headObject(ref: StorageObjectRef): Promise<StorageObjectInfo | null> {
    this.validateKey(ref.key);
    const storeKey = `${ref.bucket || this.bucket}:${ref.key}`;
    const obj = LocalS3CompatibleStorageProvider.globalStore.get(storeKey);
    if (!obj) return null;
    return {
      key: ref.key,
      sizeBytes: obj.buffer.length,
      updatedAt: obj.updatedAt,
      contentType: obj.contentType,
    };
  }

  async listObjects(prefix: StorageObjectRef): Promise<StorageObjectInfo[]> {
    if (this.simulatedDown) throw new StorageUnavailableError('Local storage service is unavailable');
    this.validateKey(prefix.key);
    const prefixStr = prefix.key;
    const results: StorageObjectInfo[] = [];

    for (const [storeKey, obj] of LocalS3CompatibleStorageProvider.globalStore.entries()) {
      const [bucketName, ...keyParts] = storeKey.split(':');
      const key = keyParts.join(':');
      if (bucketName === (prefix.bucket || this.bucket) && key.startsWith(prefixStr)) {
        results.push({
          key,
          sizeBytes: obj.buffer.length,
          updatedAt: obj.updatedAt,
          contentType: obj.contentType,
        });
      }
    }
    return results;
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    if (this.simulatedDown) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        error: 'Simulated local storage outage',
      };
    }
    return {
      status: 'HEALTHY',
      providerType: this.providerType,
      latencyMs: Date.now() - start,
      details: { bucket: this.bucket, endpoint: this.endpoint },
    };
  }
}
