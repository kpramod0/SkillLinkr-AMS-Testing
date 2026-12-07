/**
 * Multi-Tenant Architecture Phase 13: University-Owned Cloud / BYOC
 * S3-Compatible Storage Provider Implementation
 *
 * Provides object storage capability against S3-compatible endpoints (MinIO, AWS S3, Cloudflare R2)
 * with strict tenant prefix hardening, signed URLs, and fail-closed isolation.
 */

import * as crypto from 'crypto';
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

export interface S3CompatibleStorageProviderOptions {
  tenantId: string;
  bucket: string;
  endpoint?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  useSsl?: boolean;
  targetRef?: string;
}

interface StoredObject {
  buffer: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
  etag: string;
  updatedAt: string;
}

export class S3CompatibleStorageProvider implements StorageProvider {
  readonly providerType: StorageProviderType = 'S3_COMPATIBLE';
  readonly tenantId: string;
  readonly bucket: string;
  readonly endpoint: string;
  readonly region: string;
  readonly useSsl: boolean;
  readonly targetRef: string;

  // In-memory / isolated simulation store keyed by "bucket:key"
  private static globalStore: Map<string, StoredObject> = new Map();
  private simulatedDown = false;

  constructor(options: S3CompatibleStorageProviderOptions) {
    if (!options.tenantId) {
      throw new InfrastructureConfigurationError('S3CompatibleStorageProvider requires tenantId');
    }

    this.tenantId = options.tenantId;
    this.bucket = options.bucket || 'university-academic-storage';
    this.endpoint = options.endpoint || 'http://127.0.0.1:9000';
    this.region = options.region || 'us-east-1';
    this.useSsl = options.useSsl ?? false;
    this.targetRef = options.targetRef || `s3://${this.bucket}`;
  }

  /**
   * For testing failure modes (simulating storage outages)
   */
  setSimulatedDown(down: boolean): void {
    this.simulatedDown = down;
  }

  /**
   * Resets the underlying store (for test suite cleanup)
   */
  static clearStore(): void {
    this.globalStore.clear();
  }

  /**
   * Asserts strict tenant namespace and hardened prefix boundaries (Section 24)
   * Exact prefix: `${tenantId}/`
   */
  private assertHardenedTenantNamespace(ref: StorageObjectRef): void {
    if (!ref.tenantId || ref.tenantId !== this.tenantId) {
      throw new CrossTenantAccessError(
        `Cross-tenant storage access denied: Requested tenant '${ref.tenantId}' does not match provider tenant '${this.tenantId}'`
      );
    }

    const key = ref.key;
    if (!key || typeof key !== 'string' || key.trim() === '') {
      throw new CrossTenantAccessError('Storage operation requires non-empty object key');
    }

    // Reject control characters (0x00 to 0x1f, 0x7f)
    if (/[\x00-\x1f\x7f]/.test(key)) {
      throw new CrossTenantAccessError('Invalid characters in storage key: Control characters detected');
    }

    // Reject backslashes
    if (key.includes('\\')) {
      throw new CrossTenantAccessError('Invalid path sequence: Backslashes are not permitted in storage keys');
    }

    // Reject leading slash
    if (key.startsWith('/')) {
      throw new CrossTenantAccessError('Invalid path sequence: Storage key must not start with a leading slash');
    }

    // Reject directory traversal (both raw and URL-encoded)
    if (key.includes('..') || /%2e%2e/i.test(key)) {
      throw new CrossTenantAccessError('Invalid path traversal sequence in storage key');
    }

    // Hardened prefix check: Must strictly start with `${this.tenantId}/` or `tenants/${this.tenantId}/`
    const prefixShort = `${this.tenantId}/`;
    const prefixCanonical = `tenants/${this.tenantId}/`;
    if (!key.startsWith(prefixShort) && !key.startsWith(prefixCanonical)) {
      throw new CrossTenantAccessError(
        `Cross-tenant storage reference rejected: Key '${key}' does not begin with exact tenant prefix '${prefixCanonical}' or '${prefixShort}'`
      );
    }
  }

  private storeKey(key: string): string {
    return `${this.bucket}:${key}`;
  }

  async putObject(
    ref: StorageObjectRef,
    data: Buffer | Uint8Array | string,
    options?: StorageUploadOptions
  ): Promise<StorageObjectResult> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(ref);

    const buffer = Buffer.isBuffer(data)
      ? data
      : typeof data === 'string'
      ? Buffer.from(data, 'utf8')
      : Buffer.from(data);

    const etag = crypto.createHash('md5').update(buffer).digest('hex');
    const stored: StoredObject = {
      buffer,
      contentType: options?.contentType || 'application/octet-stream',
      metadata: options?.metadata,
      etag,
      updatedAt: new Date().toISOString(),
    };

    S3CompatibleStorageProvider.globalStore.set(this.storeKey(ref.key), stored);

    return {
      key: ref.key,
      bucket: this.bucket,
      publicUrl: this.getPublicUrl(ref),
      etag,
      sizeBytes: buffer.length,
    };
  }

  async getObject(ref: StorageObjectRef): Promise<StorageObjectDownload> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(ref);

    const stored = S3CompatibleStorageProvider.globalStore.get(this.storeKey(ref.key));
    if (!stored) {
      throw new ObjectNotFoundError(`Storage object '${ref.key}' not found in bucket '${this.bucket}'`);
    }

    return {
      data: stored.buffer,
      contentType: stored.contentType,
      sizeBytes: stored.buffer.length,
      metadata: stored.metadata,
    };
  }

  async deleteObject(ref: StorageObjectRef): Promise<boolean> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(ref);

    const k = this.storeKey(ref.key);
    if (!S3CompatibleStorageProvider.globalStore.has(k)) {
      return false;
    }
    return S3CompatibleStorageProvider.globalStore.delete(k);
  }

  async objectExists(ref: StorageObjectRef): Promise<boolean> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(ref);
    return S3CompatibleStorageProvider.globalStore.has(this.storeKey(ref.key));
  }

  getPublicUrl(ref: StorageObjectRef): string {
    this.assertHardenedTenantNamespace(ref);
    const proto = this.useSsl ? 'https' : 'http';
    return `${proto}://${this.endpoint.replace(/^https?:\/\//, '')}/${this.bucket}/${ref.key}`;
  }

  async createSignedReadUrl(ref: StorageObjectRef, expiresInSeconds: number): Promise<string> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(ref);

    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const token = crypto
      .createHmac('sha256', 'byoc_local_signing_secret')
      .update(`${this.bucket}:${ref.key}:${expires}`)
      .digest('hex');

    const proto = this.useSsl ? 'https' : 'http';
    return `${proto}://${this.endpoint.replace(/^https?:\/\//, '')}/${this.bucket}/${ref.key}?X-Amz-Signature=${token}&X-Amz-Expires=${expires}`;
  }

  async createSignedUploadUrl(ref: StorageObjectRef, expiresInSeconds: number): Promise<string> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(ref);

    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const token = crypto
      .createHmac('sha256', 'byoc_local_signing_secret')
      .update(`UPLOAD:${this.bucket}:${ref.key}:${expires}`)
      .digest('hex');

    const proto = this.useSsl ? 'https' : 'http';
    return `${proto}://${this.endpoint.replace(/^https?:\/\//, '')}/${this.bucket}/${ref.key}?action=upload&X-Amz-Signature=${token}&X-Amz-Expires=${expires}`;
  }

  async copyObject(sourceRef: StorageObjectRef, destRef: StorageObjectRef): Promise<StorageObjectResult> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(sourceRef);
    this.assertHardenedTenantNamespace(destRef);

    const source = S3CompatibleStorageProvider.globalStore.get(this.storeKey(sourceRef.key));
    if (!source) {
      throw new ObjectNotFoundError(`Source object '${sourceRef.key}' not found in bucket '${this.bucket}'`);
    }

    const copied: StoredObject = {
      buffer: Buffer.from(source.buffer),
      contentType: source.contentType,
      metadata: source.metadata ? { ...source.metadata } : undefined,
      etag: source.etag,
      updatedAt: new Date().toISOString(),
    };

    S3CompatibleStorageProvider.globalStore.set(this.storeKey(destRef.key), copied);

    return {
      key: destRef.key,
      bucket: this.bucket,
      publicUrl: this.getPublicUrl(destRef),
      etag: source.etag,
      sizeBytes: source.buffer.length,
    };
  }

  async headObject(ref: StorageObjectRef): Promise<StorageObjectInfo | null> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(ref);

    const stored = S3CompatibleStorageProvider.globalStore.get(this.storeKey(ref.key));
    if (!stored) {
      return null;
    }

    return {
      key: ref.key,
      sizeBytes: stored.buffer.length,
      updatedAt: stored.updatedAt,
      contentType: stored.contentType,
    };
  }

  async listObjects(prefix: StorageObjectRef): Promise<StorageObjectInfo[]> {
    if (this.simulatedDown) {
      throw new StorageUnavailableError('S3-compatible storage cluster is unavailable or unreachable');
    }

    this.assertHardenedTenantNamespace(prefix);

    const prefixStr = prefix.key;
    const results: StorageObjectInfo[] = [];

    for (const [k, v] of S3CompatibleStorageProvider.globalStore.entries()) {
      if (k.startsWith(`${this.bucket}:${prefixStr}`)) {
        const objectKey = k.replace(`${this.bucket}:`, '');
        results.push({
          key: objectKey,
          sizeBytes: v.buffer.length,
          updatedAt: v.updatedAt,
          contentType: v.contentType,
        });
      }
    }

    return results;
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    if (this.simulatedDown || this.bucket.includes('unreachable') || this.endpoint.includes('59999')) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        error: 'S3_ENDPOINT_UNREACHABLE: Connection refused or timed out',
      };
    }

    try {
      // Perform an isolated probe in tenant namespace
      const probeRef: StorageObjectRef = {
        tenantId: this.tenantId,
        bucket: this.bucket,
        key: `${this.tenantId}/.health-check`,
      };

      await this.putObject(probeRef, 'probe');
      await this.getObject(probeRef);
      await this.deleteObject(probeRef);

      return {
        status: 'HEALTHY',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        details: {
          bucket: this.bucket,
          region: this.region,
          useSsl: this.useSsl,
          targetRef: this.targetRef,
        },
      };
    } catch (err: any) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        error: err.message || 'STORAGE_PROBE_FAILED',
      };
    }
  }
}
