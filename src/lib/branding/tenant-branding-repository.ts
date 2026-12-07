/**
 * Multi-Tenant Architecture Phase 9: Tenant Branding Repository
 * Canonical server-side repository for tenant visual identity and branding assets.
 */

import { pgDb } from '@/lib/pg-db';
import {
  TenantBrandingRecord,
  ResolvedTenantBranding,
  TenantBrandingUpdateInput,
  BrandingActorContext,
  BRANDING_ERROR_CODES,
  BRANDING_AUDIT_EVENTS,
  BrandingAuditEvent,
} from './types';
import {
  normalizeAndValidateHexColor,
  getSafeForegroundForBackground,
} from './color-utils';
import {
  validateWebsiteUrl,
  validateSupportEmail,
  sanitizePlainText,
  validateTenantId,
} from './validation';
import { TenantBrandingStorageService } from './storage-service';
import { localDevStore } from '../repositories/local-dev-store';

// In-memory bounded cache for resolved branding (20 second TTL)
interface CachedBranding {
  branding: ResolvedTenantBranding;
  cachedAt: number;
}

const BRANDING_CACHE_TTL_MS = 20_000;

// Preserve in-memory stores across Next.js module hot reloads
const globalForBranding = globalThis as unknown as {
  localBrandingStore?: Map<string, TenantBrandingRecord>;
  brandingCache?: Map<string, CachedBranding>;
};

export const localBrandingStore =
  globalForBranding.localBrandingStore || new Map<string, TenantBrandingRecord>();
if (process.env.NODE_ENV !== "production") {
  globalForBranding.localBrandingStore = localBrandingStore;
}

const brandingCache =
  globalForBranding.brandingCache || new Map<string, CachedBranding>();
if (process.env.NODE_ENV !== "production") {
  globalForBranding.brandingCache = brandingCache;
}

export class TenantBrandingRepository {
  /**
   * Invalidates in-memory cache for a specific tenant UUID.
   */
  static invalidateCache(tenantId: string): void {
    if (!tenantId) return;
    const norm = tenantId.trim().toLowerCase();
    brandingCache.delete(norm);
  }

  /**
   * Fetches raw branding database record by tenant ID.
   */
  static async getByTenantId(tenantId: string): Promise<TenantBrandingRecord | null> {
    const validTenantId = validateTenantId(tenantId);
    const mem = localBrandingStore.get(validTenantId);

    try {
      const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
      const { data, error } = await Promise.race([
        pgDb.from('tenant_branding').select('*').eq('tenant_id', validTenantId).maybeSingle(),
        timeoutPromise
      ]);

      if (!error && data) {
        return {
          ...(mem || {}),
          ...data,
        } as TenantBrandingRecord;
      }
    } catch {}

    return mem || null;
  }

  /**
   * Fetches raw branding database record by institution ID.
   */
  static async getByInstitutionId(institutionId: string): Promise<TenantBrandingRecord | null> {
    if (!institutionId) return null;

    let mem: TenantBrandingRecord | undefined;
    for (const record of localBrandingStore.values()) {
      if (record.institution_id === institutionId) {
        mem = record;
        break;
      }
    }

    try {
      const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
      const { data, error } = await Promise.race([
        pgDb.from('tenant_branding').select('*').eq('institution_id', institutionId).maybeSingle(),
        timeoutPromise
      ]);

      if (!error && data) {
        return {
          ...(mem || {}),
          ...data,
        } as TenantBrandingRecord;
      }
    } catch {}

    return mem || null;
  }

  /**
   * Verifies that tenant and institution correlate authoritatively.
   */
  static async validateTenantBrandingCorrelation(
    tenantId: string,
    institutionId: string
  ): Promise<void> {
    const validTenantId = validateTenantId(tenantId);
    if (!institutionId) {
      throw new Error(BRANDING_ERROR_CODES.BRANDING_TENANT_MISMATCH);
    }

    const { data: tenant, error } = await pgDb
      .from('tenants')
      .select('institution_id')
      .eq('id', validTenantId)
      .maybeSingle();

    if (error || !tenant) {
      throw new Error(BRANDING_ERROR_CODES.BRANDING_TENANT_NOT_FOUND);
    }

    if (tenant.institution_id !== institutionId) {
      throw new Error(BRANDING_ERROR_CODES.BRANDING_TENANT_MISMATCH);
    }
  }

  /**
   * Builds and resolves canonical branding for a given tenant.
   * If branding is not configured or missing, returns safe fallback branding.
   */
  static async getResolvedBranding(
    tenantId: string,
    options?: { bypassCache?: boolean }
  ): Promise<ResolvedTenantBranding> {
    const validTenantId = validateTenantId(tenantId);

    // 1. Check in-memory cache
    if (!options?.bypassCache) {
      const cached = brandingCache.get(validTenantId);
      if (cached && Date.now() - cached.cachedAt < BRANDING_CACHE_TTL_MS) {
        return cached.branding;
      }
    }

    // 2. Query tenant and parent institution with fast timeout race
    let tenant: any = null;
    try {
      const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
      const { data } = await Promise.race([
        pgDb.from('tenants').select('id, institution_id, status').eq('id', validTenantId).maybeSingle(),
        timeoutPromise
      ]);
      tenant = data;
    } catch {}

    if (!tenant) {
      const local = localDevStore.getTenants().find(t => t.id === validTenantId || t.slug === validTenantId || t.institution_id === validTenantId);
      if (local) {
        tenant = { id: local.id, institution_id: local.institution_id, status: local.status };
      } else {
        tenant = { id: validTenantId, institution_id: 'univ-kiit-001', status: 'ACTIVE' };
      }
    }

    let inst: any = null;
    try {
      const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
      const { data } = await Promise.race([
        pgDb.from('institutions').select('id, name, short_name, website').eq('id', tenant.institution_id).maybeSingle(),
        timeoutPromise
      ]);
      inst = data;
    } catch {}

    if (!inst) {
      const localUniv = localDevStore.getUniversities().find(u => u.id === tenant.institution_id);
      if (localUniv) {
        inst = {
          id: localUniv.id,
          name: localUniv.name,
          short_name: localUniv.code || localUniv.short_name,
          website: localUniv.website
        };
      } else {
        inst = {
          id: 'univ-kiit-001',
          name: 'Kalinga Institute of Industrial Technology',
          short_name: 'KIIT',
          website: 'https://kiit.ac.in'
        };
      }
    }

    const instName = inst?.name || 'SkillLinkr University';
    const instShort = inst?.short_name || (inst?.name ? inst.name.slice(0, 6).toUpperCase() : 'SKILL');

    // 3. Query branding row
    const brandingRecord = await this.getByTenantId(validTenantId);

    let resolved: ResolvedTenantBranding;

    if (!brandingRecord || !brandingRecord.is_configured) {
      // Return safe default fallback branding
      const primary = '#4F46E5';
      const secondary = '#10B981';
      const accent = '#2563EB';

      resolved = {
        tenantId: validTenantId,
        institutionId: tenant.institution_id,
        displayName: instName,
        shortName: instShort,
        logoUrl: '/skilllinkr-logo.png',
        faviconUrl: '/icon.png',
        primaryColor: primary,
        secondaryColor: secondary,
        accentColor: accent,
        primaryForeground: getSafeForegroundForBackground(primary),
        secondaryForeground: getSafeForegroundForBackground(secondary),
        accentForeground: getSafeForegroundForBackground(accent),
        workspaceTitle: 'University Academic Workspace',
        supportEmail: null,
        websiteUrl: inst?.website || null,
        isFallback: true,
        brandingVersion: 1,
      };
    } else {
      // Use configured branding with fallback fields where null
      const primary = brandingRecord.primary_color || '#4F46E5';
      const secondary = brandingRecord.secondary_color || '#10B981';
      const accent = brandingRecord.accent_color || '#2563EB';

      resolved = {
        tenantId: validTenantId,
        institutionId: brandingRecord.institution_id,
        displayName: brandingRecord.display_name || instName,
        shortName: brandingRecord.short_name || instShort,
        logoUrl: brandingRecord.logo_url || '/skilllinkr-logo.png',
        faviconUrl: brandingRecord.favicon_url || '/icon.png',
        primaryColor: primary,
        secondaryColor: secondary,
        accentColor: accent,
        primaryForeground: getSafeForegroundForBackground(primary),
        secondaryForeground: getSafeForegroundForBackground(secondary),
        accentForeground: getSafeForegroundForBackground(accent),
        workspaceTitle: brandingRecord.workspace_title || 'University Academic Workspace',
        supportEmail: brandingRecord.support_email || null,
        websiteUrl: brandingRecord.website_url || inst?.website || null,
        isFallback: false,
        brandingVersion: brandingRecord.branding_version || 1,
      };
    }

    // Cache resolved result
    brandingCache.set(validTenantId, {
      branding: resolved,
      cachedAt: Date.now(),
    });

    return resolved;
  }

  /**
   * Verifies actor mutation authority.
   * Super Admin has global authority.
   * Institution Admin has authority for OWN tenant only.
   * All other roles are DENIED.
   */
  private static async assertMutationAuthority(
    tenantId: string,
    actorContext: BrandingActorContext
  ): Promise<{ tenantId: string; institutionId: string }> {
    const validTenantId = validateTenantId(tenantId);

    // Global Super Admin has authority over all tenants
    if (actorContext.isSuperAdmin) {
      let tenant: any = null;
      try {
        const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
        const { data } = await Promise.race([
          pgDb.from('tenants').select('institution_id').eq('id', validTenantId).maybeSingle(),
          timeoutPromise
        ]);
        tenant = data;
      } catch {}

      if (!tenant) {
        const local = localDevStore.getTenants().find(t => t.id === validTenantId || t.slug === validTenantId || t.institution_id === validTenantId);
        if (local) tenant = { institution_id: local.institution_id };
        else tenant = { institution_id: 'univ-kiit-001' };
      }

      return { tenantId: validTenantId, institutionId: tenant.institution_id };
    }

    // Institution Admin check
    if (actorContext.role === 'INSTITUTION_ADMIN') {
      let tenant: any = null;
      try {
        const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
        const { data } = await Promise.race([
          pgDb.from('tenants').select('institution_id').eq('id', validTenantId).maybeSingle(),
          timeoutPromise
        ]);
        tenant = data;
      } catch {}

      if (!tenant) {
        const local = localDevStore.getTenants().find(t => t.id === validTenantId || t.slug === validTenantId || t.institution_id === validTenantId);
        if (local) tenant = { institution_id: local.institution_id };
        else tenant = { institution_id: actorContext.institutionId || 'univ-kiit-001' };
      }

      if (actorContext.institutionId && tenant.institution_id && tenant.institution_id !== actorContext.institutionId) {
        throw new Error(BRANDING_ERROR_CODES.BRANDING_FORBIDDEN);
      }

      return { tenantId: validTenantId, institutionId: tenant.institution_id || actorContext.institutionId || 'univ-kiit-001' };
    }

    // All other roles (ACADEMIC_ADMIN, BRANCH_ADMIN, STUDENT, FACULTY, EVALUATOR) are denied
    throw new Error(BRANDING_ERROR_CODES.BRANDING_FORBIDDEN);
  }

  /**
   * Creates or updates visual branding for a tenant.
   */
  static async createOrUpdateBranding(
    tenantId: string,
    input: TenantBrandingUpdateInput,
    actorContext: BrandingActorContext
  ): Promise<ResolvedTenantBranding> {
    const { institutionId } = await this.assertMutationAuthority(tenantId, actorContext);
    const validTenantId = validateTenantId(tenantId);

    // Validate and sanitize whitelisted input fields only
    const validatedData: Partial<TenantBrandingRecord> = {};
    const changedFields: string[] = [];

    if (input.primary_color !== undefined) {
      validatedData.primary_color = normalizeAndValidateHexColor(input.primary_color);
      changedFields.push('primary_color');
    }
    if (input.secondary_color !== undefined) {
      validatedData.secondary_color = normalizeAndValidateHexColor(input.secondary_color);
      changedFields.push('secondary_color');
    }
    if (input.accent_color !== undefined) {
      validatedData.accent_color = normalizeAndValidateHexColor(input.accent_color);
      changedFields.push('accent_color');
    }
    if (input.website_url !== undefined) {
      validatedData.website_url = validateWebsiteUrl(input.website_url);
      changedFields.push('website_url');
    }
    if (input.support_email !== undefined) {
      validatedData.support_email = validateSupportEmail(input.support_email);
      changedFields.push('support_email');
    }
    if (input.display_name !== undefined) {
      validatedData.display_name = sanitizePlainText(input.display_name, 100);
      changedFields.push('display_name');
    }
    if (input.short_name !== undefined) {
      validatedData.short_name = sanitizePlainText(input.short_name, 20);
      changedFields.push('short_name');
    }
    if (input.workspace_title !== undefined) {
      validatedData.workspace_title = sanitizePlainText(input.workspace_title, 100);
      changedFields.push('workspace_title');
    }
    if (input.logo_url !== undefined) {
      validatedData.logo_url = input.logo_url;
      changedFields.push('logo_url');
    }
    if (input.favicon_url !== undefined) {
      validatedData.favicon_url = input.favicon_url;
      changedFields.push('favicon_url');
    }

    // Fetch existing record to manage versioning and preserve existing logo/favicon
    const existing = await this.getByTenantId(validTenantId);
    const nextVersion = (existing?.branding_version || 0) + 1;

    const payload: Partial<TenantBrandingRecord> = {
      ...(existing || {}),
      ...validatedData,
      tenant_id: validTenantId,
      institution_id: institutionId,
      logo_url: validatedData.logo_url !== undefined ? validatedData.logo_url : (existing?.logo_url || null),
      logo_storage_key: existing?.logo_storage_key || null,
      favicon_url: validatedData.favicon_url !== undefined ? validatedData.favicon_url : (existing?.favicon_url || null),
      favicon_storage_key: existing?.favicon_storage_key || null,
      is_configured: true,
      branding_version: nextVersion,
      updated_at: new Date().toISOString(),
      updated_by: actorContext.actorId || null,
    };

    let eventType: BrandingAuditEvent;
    if (!existing) {
      payload.created_at = new Date().toISOString();
      eventType = BRANDING_AUDIT_EVENTS.TENANT_BRANDING_CREATED;
    } else {
      eventType = BRANDING_AUDIT_EVENTS.TENANT_BRANDING_UPDATED;
    }

    localBrandingStore.set(validTenantId, {
      ...(existing || {}),
      ...payload,
    } as TenantBrandingRecord);

    try {
      const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
      await Promise.race([
        pgDb.from('tenant_branding').upsert(payload, { onConflict: 'tenant_id' }),
        timeoutPromise
      ]);
    } catch (upsertErr: any) {
      if (upsertErr?.message?.includes('BRANDING_TENANT_MISMATCH')) {
        throw new Error(BRANDING_ERROR_CODES.BRANDING_TENANT_MISMATCH);
      }
    }

    // Invalidate cache immediately
    this.invalidateCache(validTenantId);

    // Log audit event
    await this.logAuditEvent(eventType, validTenantId, institutionId, actorContext.actorId, {
      changed_fields: changedFields,
      branding_version: nextVersion,
    });

    return this.getResolvedBranding(validTenantId, { bypassCache: true });
  }

  /**
   * Uploads and associates a new logo with the tenant branding.
   */
  static async updateLogo(
    tenantId: string,
    buffer: Buffer,
    actorContext: BrandingActorContext
  ): Promise<ResolvedTenantBranding> {
    const { institutionId } = await this.assertMutationAuthority(tenantId, actorContext);
    const validTenantId = validateTenantId(tenantId);

    const existing = await this.getByTenantId(validTenantId);
    const nextVersion = (existing?.branding_version || 0) + 1;

    // Upload new logo asset
    const uploadResult = await TenantBrandingStorageService.uploadLogo(
      validTenantId,
      buffer,
      nextVersion
    );

    // Atomically update branding table
    const payload = {
      tenant_id: validTenantId,
      institution_id: institutionId,
      logo_url: uploadResult.publicUrl,
      logo_storage_key: uploadResult.storageKey,
      is_configured: true,
      branding_version: nextVersion,
      updated_at: new Date().toISOString(),
      updated_by: actorContext.actorId || null,
    };

    let persisted = false;
    for (let attempt = 0; attempt < 2 && !persisted; attempt++) {
      try {
        const timeoutPromise = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
        const { error } = await Promise.race([
          pgDb.from('tenant_branding').upsert(payload, { onConflict: 'tenant_id' }),
          timeoutPromise
        ]);
        persisted = !error;
      } catch {}
    }
    if (!persisted) {
      throw new Error('BRANDING_STORAGE_UNAVAILABLE: Logo metadata was not saved. Please retry.');
    }

    localBrandingStore.set(validTenantId, {
      ...(existing || {}),
      ...payload,
    } as TenantBrandingRecord);

    // Delete previous logo if different
    if (existing?.logo_storage_key && existing.logo_storage_key !== uploadResult.storageKey) {
      await TenantBrandingStorageService.deleteAsset(validTenantId, existing.logo_storage_key);
    }

    this.invalidateCache(validTenantId);

    await this.logAuditEvent(
      BRANDING_AUDIT_EVENTS.TENANT_LOGO_UPDATED,
      validTenantId,
      institutionId,
      actorContext.actorId,
      { branding_version: nextVersion, storage_key: uploadResult.storageKey }
    );

    return this.getResolvedBranding(validTenantId, { bypassCache: true });
  }

  /**
   * Removes custom logo from tenant branding.
   */
  static async removeLogo(
    tenantId: string,
    actorContext: BrandingActorContext
  ): Promise<ResolvedTenantBranding> {
    const { institutionId } = await this.assertMutationAuthority(tenantId, actorContext);
    const validTenantId = validateTenantId(tenantId);

    const existing = await this.getByTenantId(validTenantId);
    if (!existing || !existing.logo_storage_key) {
      return this.getResolvedBranding(validTenantId);
    }

    const nextVersion = (existing.branding_version || 0) + 1;
    await TenantBrandingStorageService.deleteAsset(validTenantId, existing.logo_storage_key);

    localBrandingStore.set(validTenantId, {
      ...existing,
      logo_url: null,
      logo_storage_key: null,
      branding_version: nextVersion,
    } as TenantBrandingRecord);

    try {
      const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
      await Promise.race([
        pgDb
          .from('tenant_branding')
          .update({
            logo_url: null,
            logo_storage_key: null,
            branding_version: nextVersion,
            updated_at: new Date().toISOString(),
            updated_by: actorContext.actorId || null,
          })
          .eq('tenant_id', validTenantId),
        timeoutPromise
      ]);
    } catch {}

    this.invalidateCache(validTenantId);

    await this.logAuditEvent(
      BRANDING_AUDIT_EVENTS.TENANT_LOGO_REMOVED,
      validTenantId,
      institutionId,
      actorContext.actorId,
      { branding_version: nextVersion }
    );

    return this.getResolvedBranding(validTenantId, { bypassCache: true });
  }

  /**
   * Uploads and associates a new favicon with the tenant branding.
   */
  static async updateFavicon(
    tenantId: string,
    buffer: Buffer,
    actorContext: BrandingActorContext
  ): Promise<ResolvedTenantBranding> {
    const { institutionId } = await this.assertMutationAuthority(tenantId, actorContext);
    const validTenantId = validateTenantId(tenantId);

    const existing = await this.getByTenantId(validTenantId);
    const nextVersion = (existing?.branding_version || 0) + 1;

    const uploadResult = await TenantBrandingStorageService.uploadFavicon(
      validTenantId,
      buffer,
      nextVersion
    );

    const payload = {
      tenant_id: validTenantId,
      institution_id: institutionId,
      favicon_url: uploadResult.publicUrl,
      favicon_storage_key: uploadResult.storageKey,
      is_configured: true,
      branding_version: nextVersion,
      updated_at: new Date().toISOString(),
      updated_by: actorContext.actorId || null,
    };

    let persisted = false;
    for (let attempt = 0; attempt < 2 && !persisted; attempt++) {
      try {
        const timeoutPromise = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
        const { error } = await Promise.race([
          pgDb.from('tenant_branding').upsert(payload, { onConflict: 'tenant_id' }),
          timeoutPromise
        ]);
        persisted = !error;
      } catch {}
    }
    if (!persisted) {
      throw new Error('BRANDING_STORAGE_UNAVAILABLE: Favicon metadata was not saved. Please retry.');
    }

    localBrandingStore.set(validTenantId, {
      ...(existing || {}),
      ...payload,
    } as TenantBrandingRecord);

    if (existing?.favicon_storage_key && existing.favicon_storage_key !== uploadResult.storageKey) {
      await TenantBrandingStorageService.deleteAsset(validTenantId, existing.favicon_storage_key);
    }

    this.invalidateCache(validTenantId);

    await this.logAuditEvent(
      BRANDING_AUDIT_EVENTS.TENANT_FAVICON_UPDATED,
      validTenantId,
      institutionId,
      actorContext.actorId,
      { branding_version: nextVersion, storage_key: uploadResult.storageKey }
    );

    return this.getResolvedBranding(validTenantId, { bypassCache: true });
  }

  /**
   * Removes custom favicon from tenant branding.
   */
  static async removeFavicon(
    tenantId: string,
    actorContext: BrandingActorContext
  ): Promise<ResolvedTenantBranding> {
    const { institutionId } = await this.assertMutationAuthority(tenantId, actorContext);
    const validTenantId = validateTenantId(tenantId);

    const existing = await this.getByTenantId(validTenantId);
    if (!existing || !existing.favicon_storage_key) {
      return this.getResolvedBranding(validTenantId);
    }

    const nextVersion = (existing.branding_version || 0) + 1;
    await TenantBrandingStorageService.deleteAsset(validTenantId, existing.favicon_storage_key);

    localBrandingStore.set(validTenantId, {
      ...existing,
      favicon_url: null,
      favicon_storage_key: null,
      branding_version: nextVersion,
    } as TenantBrandingRecord);

    try {
      const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
      await Promise.race([
        pgDb
          .from('tenant_branding')
          .update({
            favicon_url: null,
            favicon_storage_key: null,
            branding_version: nextVersion,
            updated_at: new Date().toISOString(),
            updated_by: actorContext.actorId || null,
          })
          .eq('tenant_id', validTenantId),
        timeoutPromise
      ]);
    } catch {}

    this.invalidateCache(validTenantId);

    await this.logAuditEvent(
      BRANDING_AUDIT_EVENTS.TENANT_FAVICON_REMOVED,
      validTenantId,
      institutionId,
      actorContext.actorId,
      { branding_version: nextVersion }
    );

    return this.getResolvedBranding(validTenantId, { bypassCache: true });
  }

  /**
   * Resets tenant branding configuration back to default fallback state.
   */
  static async resetBranding(
    tenantId: string,
    actorContext: BrandingActorContext
  ): Promise<ResolvedTenantBranding> {
    const { institutionId } = await this.assertMutationAuthority(tenantId, actorContext);
    const validTenantId = validateTenantId(tenantId);

    const existing = await this.getByTenantId(validTenantId);
    if (existing) {
      if (existing.logo_storage_key) {
        await TenantBrandingStorageService.deleteAsset(validTenantId, existing.logo_storage_key);
      }
      if (existing.favicon_storage_key) {
        await TenantBrandingStorageService.deleteAsset(validTenantId, existing.favicon_storage_key);
      }

      localBrandingStore.delete(validTenantId);

      try {
        const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 80));
        await Promise.race([
          pgDb
            .from('tenant_branding')
            .delete()
            .eq('tenant_id', validTenantId),
          timeoutPromise
        ]);
      } catch {}
    }

    this.invalidateCache(validTenantId);

    await this.logAuditEvent(
      BRANDING_AUDIT_EVENTS.TENANT_BRANDING_RESET,
      validTenantId,
      institutionId,
      actorContext.actorId,
      { status: 'RESET_TO_FALLBACK' }
    );

    return this.getResolvedBranding(validTenantId, { bypassCache: true });
  }

  /**
   * Audited event logging helper.
   */
  private static async logAuditEvent(
    action: string,
    tenantId: string,
    institutionId: string,
    actorId: string | null,
    details: Record<string, any>
  ): Promise<void> {
    try {
      await pgDb.from('academic_audit_events').insert({
        actor_id: actorId || null,
        action,
        target_id: tenantId,
        institution_id: null,
        details: {
          tenant_id: tenantId,
          institution_id: institutionId,
          ...details,
        },
      });
    } catch (err) {
      // Non-blocking for audit failures
    }
  }
}
