import { pgDb } from '@/lib/pg-db';
import { 
  Tenant, 
  TenantHostname, 
  TenantStatus, 
  CreateTenantParams, 
  AddTenantHostnameParams 
} from './types';

export const RESERVED_SLUGS = new Set([
  'www',
  'api',
  'ams',
  'admin',
  'auth',
  'mail',
  'dev',
  'staging',
  'support',
  'test',
  'app',
  'login',
  'signup',
  'system',
  'control-plane',
  'portal',
  'help'
]);

const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HOSTNAME_REGEX = /^[a-z0-9]+([-\.[a-z0-9]+)*\.[a-z]{2,}$/;

export class TenantService {
  /**
   * Normalizes a tenant slug according to canonical rules:
   * lowercase, trimmed, whitespace replaced with hyphens.
   */
  static normalizeTenantSlug(raw: string): string {
    if (!raw) return '';
    return raw
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  /**
   * Validates a tenant slug against format and reserved words.
   */
  static isValidTenantSlug(slug: string): { valid: boolean; reason?: string } {
    if (!slug) {
      return { valid: false, reason: 'Slug cannot be empty' };
    }
    const normalized = slug.trim().toLowerCase();
    if (normalized.length < 2 || normalized.length > 63) {
      return { valid: false, reason: 'Slug length must be between 2 and 63 characters' };
    }
    if (!SLUG_REGEX.test(normalized)) {
      return { valid: false, reason: 'Slug must contain only lowercase alphanumeric characters and hyphens, without leading/trailing hyphens' };
    }
    if (RESERVED_SLUGS.has(normalized)) {
      return { valid: false, reason: `Slug '${normalized}' is a reserved platform keyword` };
    }
    return { valid: true };
  }

  /**
   * Normalizes a hostname: strips protocol, path, port, and trailing slash.
   */
  static normalizeHostname(raw: string): string {
    if (!raw) return '';
    let cleaned = raw.trim().toLowerCase();
    // Strip protocol
    cleaned = cleaned.replace(/^[a-zA-Z]+:\/\//, '');
    // Strip path and query/hash
    cleaned = cleaned.split('/')[0].split('?')[0].split('#')[0];
    // Strip port
    cleaned = cleaned.split(':')[0];
    // Strip trailing slash/dots
    cleaned = cleaned.replace(/\.+$/, '').trim();
    return cleaned;
  }

  /**
   * Validates a hostname format.
   */
  static isValidHostname(hostname: string): { valid: boolean; reason?: string } {
    if (!hostname) {
      return { valid: false, reason: 'Hostname cannot be empty' };
    }
    const normalized = this.normalizeHostname(hostname);
    if (normalized.length < 4 || normalized.length > 255) {
      return { valid: false, reason: 'Hostname length must be between 4 and 255 characters' };
    }
    if (!HOSTNAME_REGEX.test(normalized)) {
      return { valid: false, reason: 'Hostname must be a valid domain or subdomain structure' };
    }
    return { valid: true };
  }

  /**
   * Retrieves a tenant by ID.
   */
  static async getTenantById(tenantId: string): Promise<Tenant | null> {
    if (!tenantId) return null;
    const { data, error } = await pgDb
      .from('tenants')
      .select('*')
      .eq('id', tenantId)
      .maybeSingle();

    if (error || !data) return null;
    return data as Tenant;
  }

  /**
   * Retrieves a tenant by Institution ID (enforcing strict 1:1 relationship).
   */
  static async getTenantByInstitutionId(institutionId: string): Promise<Tenant | null> {
    if (!institutionId) return null;
    const { data, error } = await pgDb
      .from('tenants')
      .select('*')
      .eq('institution_id', institutionId)
      .maybeSingle();

    if (error || !data) return null;
    return data as Tenant;
  }

  /**
   * Retrieves a tenant by unique slug.
   */
  static async getTenantBySlug(slug: string): Promise<Tenant | null> {
    if (!slug) return null;
    const normalized = this.normalizeTenantSlug(slug);
    const { data, error } = await pgDb
      .from('tenants')
      .select('*')
      .eq('slug', normalized)
      .maybeSingle();

    if (error || !data) return null;
    return data as Tenant;
  }

  /**
   * Resolves a tenant and its matching hostname configuration by hostname.
   */
  static async getTenantForHostname(rawHostname: string): Promise<{ tenant: Tenant; hostnameConfig: TenantHostname } | null> {
    if (!rawHostname) return null;
    const normalized = this.normalizeHostname(rawHostname);

    const { data: hostRecord, error: hostError } = await pgDb
      .from('tenant_hostnames')
      .select('*, tenants(*)')
      .eq('hostname', normalized)
      .eq('status', 'ACTIVE')
      .maybeSingle();

    if (hostError || !hostRecord || !hostRecord.tenants) {
      return null;
    }

    const { tenants, ...hostConfig } = hostRecord;
    return {
      tenant: tenants as Tenant,
      hostnameConfig: hostConfig as TenantHostname
    };
  }

  /**
   * Resolves a tenant from an identity email domain (e.g. 'kiit.ac.in').
   * Bridges: institution_domains -> institutions -> tenants.
   */
  static async getTenantForDomain(rawDomain: string): Promise<Tenant | null> {
    if (!rawDomain) return null;
    const cleanDomain = rawDomain.trim().toLowerCase().replace(/^@+/, '');

    const { data: domRecord, error: domError } = await pgDb
      .from('institution_domains')
      .select('institution_id, active')
      .eq('domain', cleanDomain)
      .maybeSingle();

    if (domError || !domRecord || !domRecord.active) {
      return null;
    }

    return this.getTenantByInstitutionId(domRecord.institution_id);
  }

  /**
   * Checks whether global access is enabled for a given institution or tenant.
   */
  static async isGlobalAccessEnabled(institutionIdOrTenantId: string): Promise<boolean> {
    if (!institutionIdOrTenantId) return false;

    // Check by tenant_id first
    let tenant = await this.getTenantById(institutionIdOrTenantId);
    if (!tenant) {
      // Fallback check by institution_id
      tenant = await this.getTenantByInstitutionId(institutionIdOrTenantId);
    }

    if (!tenant) return false;
    return Boolean(tenant.global_access_enabled && tenant.status === 'ACTIVE');
  }

  /**
   * Checks whether academic projects are enabled for a given institution or tenant.
   */
  static async isAcademicProjectsEnabled(institutionIdOrTenantId: string): Promise<boolean> {
    if (!institutionIdOrTenantId) return false;

    let tenant = await this.getTenantById(institutionIdOrTenantId);
    if (!tenant) {
      tenant = await this.getTenantByInstitutionId(institutionIdOrTenantId);
    }

    if (!tenant) return false;
    return Boolean(tenant.academic_projects_enabled && tenant.status === 'ACTIVE');
  }

  /**
   * Creates a new tenant under strict 1:1 institution constraint and slug validation.
   */
  static async createTenant(params: CreateTenantParams): Promise<Tenant> {
    const { institution_id, slug, status = 'ACTIVE', global_access_enabled = true, academic_projects_enabled = true, deployment_mode = 'SHARED_DB', schema_version = '1.0.0' } = params;

    if (!institution_id) {
      throw new Error('institution_id is required');
    }

    // 1. Slug validation
    const normalizedSlug = this.normalizeTenantSlug(slug);
    const slugCheck = this.isValidTenantSlug(normalizedSlug);
    if (!slugCheck.valid) {
      throw new Error(`Invalid tenant slug: ${slugCheck.reason}`);
    }

    // 2. Check 1:1 institution uniqueness
    const existingForInst = await this.getTenantByInstitutionId(institution_id);
    if (existingForInst) {
      throw new Error(`Institution '${institution_id}' already has an active tenant (ID: ${existingForInst.id}, slug: '${existingForInst.slug}'). Multi-tenant per institution is not permitted.`);
    }

    // 3. Check slug uniqueness
    const existingSlug = await this.getTenantBySlug(normalizedSlug);
    if (existingSlug) {
      throw new Error(`Tenant slug '${normalizedSlug}' is already taken by tenant ${existingSlug.id}`);
    }

    const { data, error } = await pgDb
      .from('tenants')
      .insert({
        institution_id,
        slug: normalizedSlug,
        status,
        global_access_enabled,
        academic_projects_enabled,
        deployment_mode,
        schema_version,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to create tenant: ${error.message}`);
    }

    return data as Tenant;
  }

  /**
   * Adds a hostname configuration to an existing tenant.
   */
  static async addTenantHostname(params: AddTenantHostnameParams): Promise<TenantHostname> {
    const { tenant_id, hostname, type = 'DEFAULT', status = 'ACTIVE', is_primary = false, verified_at = null } = params;

    if (!tenant_id) {
      throw new Error('tenant_id is required');
    }

    const normalizedHost = this.normalizeHostname(hostname);
    const hostCheck = this.isValidHostname(normalizedHost);
    if (!hostCheck.valid) {
      throw new Error(`Invalid hostname: ${hostCheck.reason}`);
    }

    // If is_primary and type == 'DEFAULT', check whether tenant already has a primary default
    if (is_primary && type === 'DEFAULT') {
      const { data: existingPrimary } = await pgDb
        .from('tenant_hostnames')
        .select('id')
        .eq('tenant_id', tenant_id)
        .eq('type', 'DEFAULT')
        .eq('is_primary', true)
        .maybeSingle();

      if (existingPrimary) {
        // Demote existing primary or throw
        await pgDb
          .from('tenant_hostnames')
          .update({ is_primary: false, updated_at: new Date().toISOString() })
          .eq('id', existingPrimary.id);
      }
    }

    const { data, error } = await pgDb
      .from('tenant_hostnames')
      .insert({
        tenant_id,
        hostname: normalizedHost,
        type,
        status,
        is_primary,
        verified_at: verified_at || (status === 'ACTIVE' ? new Date().toISOString() : null),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to add tenant hostname: ${error.message}`);
    }

    return data as TenantHostname;
  }

  /**
   * Updates tenant lifecycle status.
   */
  static async updateTenantStatus(tenantId: string, status: TenantStatus): Promise<Tenant> {
    const { data, error } = await pgDb
      .from('tenants')
      .update({
        status,
        updated_at: new Date().toISOString()
      })
      .eq('id', tenantId)
      .select()
      .single();

    if (error || !data) {
      throw new Error(`Failed to update tenant status: ${error?.message || 'Tenant not found'}`);
    }

    return data as Tenant;
  }

  /**
   * Updates feature flags on a tenant and synchronizes to Main DB if configured.
   */
  static async setTenantFeatureFlags(tenantId: string, flags: { global_access_enabled?: boolean; academic_projects_enabled?: boolean }): Promise<Tenant> {
    const updatePayload: any = { updated_at: new Date().toISOString() };
    if (flags.global_access_enabled !== undefined) updatePayload.global_access_enabled = Boolean(flags.global_access_enabled);
    if (flags.academic_projects_enabled !== undefined) updatePayload.academic_projects_enabled = Boolean(flags.academic_projects_enabled);

    const { data, error } = await pgDb
      .from('tenants')
      .update(updatePayload)
      .eq('id', tenantId)
      .select()
      .single();

    if (error || !data) {
      throw new Error(`Failed to update tenant feature flags: ${error?.message || 'Tenant not found'}`);
    }

    // Optional S2S Sync to Main DB if Main URL is configured
    try {
      const mainUrl = process.env.MAIN_APP_URL || process.env.MAIN_API_URL;
      if (mainUrl) {
        const { getAmsServiceToken } = await import('@/lib/ams-jwt');
        const token = await getAmsServiceToken({ sub: 'system', isSuperAdmin: true });
        await fetch(`${mainUrl.replace(/\/+$/, '')}/api/internal/ams/institutions/sync`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            action: 'SYNC_TENANT_FLAGS',
            institutionId: data.institution_id,
            global_access_enabled: data.global_access_enabled,
            academic_projects_enabled: data.academic_projects_enabled
          })
        });
      }
    } catch (syncErr) {
      console.warn('[TenantService] Warning: Could not sync tenant flags to Main:', syncErr);
    }

    return data as Tenant;
  }
}
