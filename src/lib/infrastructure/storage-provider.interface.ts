/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Storage Provider Interface (Extended with Direct-to-R2 Signed Uploads, Copy & Head)
 */

import {
  StorageProviderType,
  StorageObjectRef,
  StorageObjectResult,
  StorageObjectDownload,
  StorageObjectInfo,
  StorageUploadOptions,
  HealthCheckResult,
} from './types';

export interface StorageProvider {
  readonly providerType: StorageProviderType;

  /**
   * Stores an object under the tenant namespace
   */
  putObject(
    ref: StorageObjectRef,
    data: Buffer | Uint8Array | string,
    options?: StorageUploadOptions
  ): Promise<StorageObjectResult>;

  /**
   * Retrieves an object from storage
   */
  getObject(ref: StorageObjectRef): Promise<StorageObjectDownload>;

  /**
   * Deletes an object from storage
   */
  deleteObject(ref: StorageObjectRef): Promise<boolean>;

  /**
   * Checks whether an object exists
   */
  objectExists(ref: StorageObjectRef): Promise<boolean>;

  /**
   * Generates a public URL for an object (where allowed)
   */
  getPublicUrl(ref: StorageObjectRef): string;

  /**
   * Generates a time-limited signed URL for reading private files
   */
  createSignedReadUrl(ref: StorageObjectRef, expiresInSeconds: number): Promise<string>;

  /**
   * Generates a time-limited signed URL for direct client-to-storage upload (bypassing Next.js memory)
   */
  createSignedUploadUrl(ref: StorageObjectRef, expiresInSeconds: number): Promise<string>;

  /**
   * Copies an object within or across buckets/prefixes
   */
  copyObject(sourceRef: StorageObjectRef, destRef: StorageObjectRef): Promise<StorageObjectResult>;

  /**
   * Returns object metadata without downloading full binary content
   */
  headObject(ref: StorageObjectRef): Promise<StorageObjectInfo | null>;

  /**
   * Lists objects matching a prefix within the tenant namespace
   */
  listObjects(prefix: StorageObjectRef): Promise<StorageObjectInfo[]>;

  /**
   * Performs an infrastructure storage health check
   */
  healthCheck(): Promise<HealthCheckResult>;
}
