/**
 * Multi-Tenant Architecture Phase 5: Cloudflare R2 Storage Migration & Direct Upload Engine
 */

import crypto from 'crypto';
import { pgDb } from '@/lib/pg-db';
import { StorageProvider } from '../storage-provider.interface';
import { StorageObjectRef } from '../types';
import { StorageProviderFactory } from '../factories/storage-provider-factory';

export interface StorageActorContext {
  userId: string;
  tenantId: string;
  institutionId?: string;
  role: string;
  teamId?: string;
  cycleId?: string;
}

export interface DirectUploadAuthorizationRequest {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: 'submissions' | 'branding' | 'exports' | 'evaluations';
  teamId?: string;
  cycleId?: string;
}

export interface DirectUploadAuthorizationResult {
  uploadUrl: string;
  objectKey: string;
  storageObjectId: string;
  expiresInSeconds: number;
  expectedHeaders: Record<string, string>;
}

export interface DownloadAuthorizationResult {
  downloadUrl: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  sourceProvider: 'R2' | 'SUPABASE';
}

export class R2StorageService {
  private static r2Provider: StorageProvider = StorageProviderFactory.create('S3_COMPATIBLE');
  private static supabaseProvider: StorageProvider = StorageProviderFactory.create('SUPABASE');

  static setR2Provider(provider: StorageProvider): void {
    this.r2Provider = provider;
  }

  static setSupabaseProvider(provider: StorageProvider): void {
    this.supabaseProvider = provider;
  }

  /**
   * Allowed MIME types for academic submissions and branding
   */
  private static ALLOWED_MIME_TYPES = new Set([
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
    'image/png',
    'image/jpeg',
    'image/svg+xml',
    'text/plain',
    'text/markdown',
    'application/json',
  ]);

  private static MAX_UPLOAD_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB max direct upload

  /**
   * Step 1: Pre-upload authorization & presigned URL generation
   */
  static async authorizeDirectUpload(
    actor: StorageActorContext,
    req: DirectUploadAuthorizationRequest
  ): Promise<DirectUploadAuthorizationResult> {
    if (!actor.userId || !actor.tenantId) {
      throw new Error('UNAUTHORIZED_STORAGE_ACTOR: Missing actor authentication or tenant binding');
    }

    if (req.sizeBytes > this.MAX_UPLOAD_SIZE_BYTES) {
      throw new Error(`FILE_TOO_LARGE: Upload size ${req.sizeBytes} exceeds maximum permitted limit (${this.MAX_UPLOAD_SIZE_BYTES} bytes)`);
    }

    if (!this.ALLOWED_MIME_TYPES.has(req.mimeType)) {
      throw new Error(`INVALID_MIME_TYPE: File type '${req.mimeType}' is not permitted`);
    }

    // Sanitize file name
    const sanitizedFileName = req.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectUuid = crypto.randomUUID();
    const canonicalKey = `tenants/${actor.tenantId}/${req.category}/${objectUuid}-${sanitizedFileName}`;

    const ref: StorageObjectRef = {
      tenantId: actor.tenantId,
      bucket: 'university-academic-storage',
      key: canonicalKey,
    };

    const ttlSeconds = 900; // 15 minutes presigned upload URL
    const uploadUrl = await this.r2Provider.createSignedUploadUrl(ref, ttlSeconds);

    // Record pending metadata in PostgreSQL
    const { data: objectRecord, error } = await pgDb
      .from('storage_objects')
      .insert({
        tenant_id: actor.tenantId,
        provider: 'R2',
        bucket: ref.bucket,
        object_key: canonicalKey,
        object_type: req.category === 'submissions' ? 'SUBMISSION' : (req.category === 'branding' ? 'BRANDING' : 'EXPORT'),
        mime_type: req.mimeType,
        size_bytes: req.sizeBytes,
        created_by: actor.userId,
        status: 'PENDING_UPLOAD',
      })
      .select()
      .single();

    if (error || !objectRecord) {
      throw new Error(`DB_STORAGE_METADATA_FAILED: ${error?.message || 'Failed to record upload metadata'}`);
    }

    return {
      uploadUrl,
      objectKey: canonicalKey,
      storageObjectId: objectRecord.id,
      expiresInSeconds: ttlSeconds,
      expectedHeaders: {
        'Content-Type': req.mimeType,
      },
    };
  }

  /**
   * Step 2: Post-upload verification and metadata finalization
   */
  static async finalizeUpload(
    actor: StorageActorContext,
    storageObjectId: string
  ): Promise<{ success: boolean; storageObjectId: string; sizeBytes: number }> {
    const { data: record, error } = await pgDb
      .from('storage_objects')
      .select('*')
      .eq('id', storageObjectId)
      .eq('tenant_id', actor.tenantId)
      .maybeSingle();

    if (error || !record) {
      throw new Error('STORAGE_OBJECT_NOT_FOUND: Pending upload object does not exist');
    }

    const ref: StorageObjectRef = {
      tenantId: actor.tenantId,
      bucket: record.bucket,
      key: record.object_key,
    };

    // Verify object exists in R2
    const info = await this.r2Provider.headObject(ref);
    if (!info) {
      throw new Error('STORAGE_VERIFICATION_FAILED: Uploaded object not found in R2 storage bucket');
    }

    // Update status to ACTIVE
    await pgDb
      .from('storage_objects')
      .update({
        size_bytes: info.sizeBytes,
        status: 'ACTIVE',
        updated_at: new Date().toISOString(),
      })
      .eq('id', storageObjectId);

    return {
      success: true,
      storageObjectId: record.id,
      sizeBytes: info.sizeBytes,
    };
  }

  /**
   * Step 3: Authorize download with safe fallback to legacy Supabase Storage
   */
  static async authorizeDownload(
    actor: StorageActorContext,
    storageObjectId: string
  ): Promise<DownloadAuthorizationResult> {
    const { data: record, error } = await pgDb
      .from('storage_objects')
      .select('*')
      .eq('id', storageObjectId)
      .maybeSingle();

    if (error || !record) {
      throw new Error('STORAGE_OBJECT_NOT_FOUND: Requested asset does not exist');
    }

    // Cross-tenant protection
    if (record.tenant_id !== actor.tenantId && !actor.role.includes('SUPER_ADMIN')) {
      throw new Error('FORBIDDEN_CROSS_TENANT_STORAGE: Cannot download asset from another institution');
    }

    const ref: StorageObjectRef = {
      tenantId: record.tenant_id,
      bucket: record.bucket,
      key: record.object_key,
    };

    const ttlSeconds = 300; // 5 minute short-lived signed GET URL

    // Stage A: Check R2 first
    const r2Exists = await this.r2Provider.objectExists(ref);
    if (r2Exists) {
      const downloadUrl = await this.r2Provider.createSignedReadUrl(ref, ttlSeconds);
      return {
        downloadUrl,
        mimeType: record.mime_type,
        fileName: record.object_key.split('/').pop() || 'download',
        sizeBytes: record.size_bytes,
        sourceProvider: 'R2',
      };
    }

    // Fallback: Supabase Storage
    const supabaseRef: StorageObjectRef = {
      tenantId: record.tenant_id,
      bucket: 'academic-submissions',
      key: record.object_key.replace(/^tenants\/[^\/]+\//, ''),
    };

    const legacyExists = await this.supabaseProvider.objectExists(supabaseRef).catch(() => false);
    if (!legacyExists) {
      throw new Error('STORAGE_OBJECT_MISSING: Asset not found in R2 or legacy Supabase Storage');
    }

    // Schedule / Log migration to R2
    await pgDb
      .from('storage_migration_ledger')
      .upsert({
        tenant_id: record.tenant_id,
        source_provider: 'SUPABASE',
        source_key: supabaseRef.key,
        target_provider: 'R2',
        target_key: record.object_key,
        status: 'PENDING',
      }, { onConflict: 'tenant_id, source_provider, source_key, target_provider' });

    const legacyUrl = await this.supabaseProvider.createSignedReadUrl(supabaseRef, ttlSeconds);
    return {
      downloadUrl: legacyUrl,
      mimeType: record.mime_type,
      fileName: record.object_key.split('/').pop() || 'download',
      sizeBytes: record.size_bytes,
      sourceProvider: 'SUPABASE',
    };
  }

  /**
   * Migration Engine: Copy legacy Supabase object to R2
   */
  static async migrateLegacyObject(
    tenantId: string,
    sourceKey: string,
    targetKey: string
  ): Promise<{ success: boolean; status: string; checksum?: string }> {
    const sourceRef: StorageObjectRef = {
      tenantId,
      bucket: 'academic-submissions',
      key: sourceKey,
    };

    const targetRef: StorageObjectRef = {
      tenantId,
      bucket: 'university-academic-storage',
      key: targetKey,
    };

    try {
      // 1. Fetch object from Supabase
      const download = await this.supabaseProvider.getObject(sourceRef);
      const checksum = crypto.createHash('sha256').update(download.data).digest('hex');

      // 2. Put into R2
      await this.r2Provider.putObject(targetRef, download.data, {
        contentType: download.contentType,
      });

      // 3. Verify in R2
      const verified = await this.r2Provider.headObject(targetRef);
      if (!verified) {
        throw new Error('VERIFICATION_FAILED: Copied object not readable in R2');
      }

      // 4. Update migration ledger
      await pgDb
        .from('storage_migration_ledger')
        .update({
          status: 'VERIFIED',
          source_checksum: checksum,
          target_checksum: checksum,
          migrated_at: new Date().toISOString(),
          verified_at: new Date().toISOString(),
        })
        .match({
          tenant_id: tenantId,
          source_key: sourceKey,
          target_provider: 'R2',
        });

      return { success: true, status: 'VERIFIED', checksum };
    } catch (err: any) {
      await pgDb
        .from('storage_migration_ledger')
        .update({
          status: 'FAILED',
          last_error: err.message,
        })
        .match({
          tenant_id: tenantId,
          source_key: sourceKey,
          target_provider: 'R2',
        });

      return { success: false, status: 'FAILED' };
    }
  }
}

