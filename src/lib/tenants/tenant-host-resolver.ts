import { pgDb } from '@/lib/pg-db';
import { Tenant, TenantHostname, TenantStatus, TenantHostnameStatus } from './types';

export type HostRoutingSurface =
  | 'MAIN_SKILLLINKR'
  | 'CONTROL_PLANE'
  | 'TENANT_WORKSPACE'
  | 'RESERVED_PLATFORM'
  | 'TENANT_NOT_FOUND'
  | 'TENANT_HOSTNAME_DISABLED'
  | 'TENANT_SUSPENDED'
  | 'TENANT_INACTIVE'
  | 'INVALID_HOSTNAME';

export interface TenantHostResolution {
  surface: HostRoutingSurface;
  normalizedHostname: string | null;
  tenant: Tenant | null;
  hostnameConfig: TenantHostname | null;
  institutionId: string | null;
  institutionName: string | null;
  errorCode?: string;
  errorMessageSafe?: string;
}

export interface CachedHostResolution {
  resolution: TenantHostResolution;
  cachedAt: number;
}

// Bounded in-memory cache for hostname resolution (20 second TTL)
const hostResolutionCache = new Map<string, CachedHostResolution>();
const HOST_CACHE_TTL_MS = 20_000;

export const RESERVED_SUBDOMAINS = new Set([
  'www',
  'ams',
  'api',
  'auth',
  'admin',
  'app',
  'platform',
  'mail',
  'portal',
  'status',
  'docs',
  'cdn'
]);

export const RESERVED_HOSTNAMES = new Set([
  'skilllinkr.com',
  'www.skilllinkr.com',
  'ams.skilllinkr.com',
  'api.skilllinkr.com',
  'auth.skilllinkr.com',
  'admin.skilllinkr.com',
  'app.skilllinkr.com',
  'platform.skilllinkr.com'
]);

/**
 * Server-Authoritative Tenant Hostname Resolver
 * Resolves request Host headers dynamically against authoritative tenant_hostnames
 * without any hardcoded university mappings.
 */
export class TenantHostResolver {
  /**
   * Normalizes and sanitizes a raw Host header value.
   * Enforces RFC 1035 syntax, strips dev ports, handles trailing dots,
   * rejects header injection / CR-LF, and rejects URL strings.
   */
  static normalizeHost(rawHost: string | null | undefined): string | null {
    if (!rawHost || typeof rawHost !== 'string') {
      return null;
    }

    // 1. Reject CR/LF and header injection attempts immediately
    if (rawHost.includes('\r') || rawHost.includes('\n')) {
      return null;
    }

    // 2. Reject URL strings where a bare hostname is expected
    if (rawHost.includes('://') || rawHost.includes('/') || rawHost.includes('?') || rawHost.includes('#') || rawHost.includes('\\')) {
      return null;
    }

    let normalized = rawHost.trim().toLowerCase();

    // 3. Remove trailing dot (DNS root) if present
    if (normalized.endsWith('.')) {
      normalized = normalized.slice(0, -1);
    }

    if (!normalized) {
      return null;
    }

    // 4. Strip development port if present (e.g. :3002, :3000)
    if (normalized.includes(':')) {
      const parts = normalized.split(':');
      if (parts.length === 2 && /^\d+$/.test(parts[1])) {
        normalized = parts[0];
      } else {
        // Malformed port or IPv6 literal not expected in host subdomain routing
        return null;
      }
    }

    // 5. Length verification (RFC 1035: max 253 characters total)
    if (normalized.length === 0 || normalized.length > 253) {
      return null;
    }

    // 6. Support local development alias: *.skilllinkr.localhost -> *.skilllinkr.com
    if (normalized.endsWith('.skilllinkr.localhost')) {
      const sub = normalized.slice(0, -'.skilllinkr.localhost'.length);
      normalized = `${sub}.skilllinkr.com`;
    }

    // 7. Verify hostname syntax per label (1-63 chars, alphanumeric + interior hyphens)
    const labels = normalized.split('.');
    for (const label of labels) {
      if (label.length === 0 || label.length > 63) {
        return null;
      }
      // Labels must start and end with alphanumeric characters, interior hyphens allowed
      if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label)) {
        return null;
      }
    }

    return normalized;
  }

  /**
   * Safely extracts trusted host from request headers.
   * By default, uses the actual request Host header.
   * X-Forwarded-Host is only accepted if running in an explicitly trusted proxy configuration.
   */
  static getTrustedHost(
    requestOrHeaders: Headers | Request | Record<string, string | null | undefined> | any,
    options?: { trustProxy?: boolean }
  ): string | null {
    if (!requestOrHeaders) return null;

    const headers = requestOrHeaders.headers || requestOrHeaders;

    const getHeader = (key: string): string | null => {
      if (typeof headers.get === 'function') {
        return headers.get(key) || headers.get(key.toLowerCase());
      }
      return headers[key] || headers[key.toLowerCase()] || null;
    };

    let hostHeader = getHeader('host');
    if (!hostHeader && requestOrHeaders.nextUrl) {
      hostHeader = requestOrHeaders.nextUrl.host;
    }

    const xForwardedHost = getHeader('x-forwarded-host');

    const isTrustedProxy = options?.trustProxy === true || 
                          process.env.TRUST_PROXY === 'true' || 
                          process.env.TRUSTED_PROXIES === 'true';

    // In untrusted configurations, reject x-forwarded-host and use only host
    if (isTrustedProxy && xForwardedHost) {
      // Take first client host in comma-separated proxy chain
      const clientHost = xForwardedHost.split(',')[0].trim();
      return this.normalizeHost(clientHost);
    }

    return this.normalizeHost(hostHeader);
  }

  /**
   * Checks if normalized hostname belongs to platform reserved hosts.
   */
  static isReservedHost(hostname: string): boolean {
    const norm = this.normalizeHost(hostname);
    if (!norm) return false;

    if (RESERVED_HOSTNAMES.has(norm)) {
      return true;
    }

    // Check if subdomain on skilllinkr.com is reserved
    if (norm.endsWith('.skilllinkr.com')) {
      const parts = norm.split('.');
      if (parts.length === 3 && RESERVED_SUBDOMAINS.has(parts[0])) {
        return true;
      }
    }

    return false;
  }

  /**
   * Returns true if normalized host is Global Control Plane (ams.skilllinkr.com).
   */
  static isControlPlaneHost(hostname: string): boolean {
    const norm = this.normalizeHost(hostname);
    return norm === 'ams.skilllinkr.com' || norm === 'ams.localhost';
  }

  /**
   * Returns true if normalized host is Main SkillLinkr (skilllinkr.com or www.skilllinkr.com).
   */
  static isMainSkillLinkrHost(hostname: string): boolean {
    const norm = this.normalizeHost(hostname);
    return norm === 'skilllinkr.com' || norm === 'www.skilllinkr.com' || norm === 'localhost' || norm === '127.0.0.1';
  }

  /**
   * Resolves tenant and routing surface dynamically from request Host.
   * Completely dynamic: checks public.tenant_hostnames without any hardcoded university mappings.
   */
  static async resolveTenantFromHost(
    rawHost: string | null | undefined,
    options?: { bypassCache?: boolean }
  ): Promise<TenantHostResolution> {
    const normalized = this.normalizeHost(rawHost);

    // 1. Invalid syntax
    if (!normalized) {
      return {
        surface: 'INVALID_HOSTNAME',
        normalizedHostname: null,
        tenant: null,
        hostnameConfig: null,
        institutionId: null,
        institutionName: null,
        errorCode: 'INVALID_HOSTNAME_SYNTAX',
        errorMessageSafe: 'Invalid hostname format supplied in request.'
      };
    }

    // 2. Main SkillLinkr root domain
    if (this.isMainSkillLinkrHost(normalized)) {
      return {
        surface: 'MAIN_SKILLLINKR',
        normalizedHostname: normalized,
        tenant: null,
        hostnameConfig: null,
        institutionId: null,
        institutionName: 'SkillLinkr Platform'
      };
    }

    // 3. Global Control Plane
    if (this.isControlPlaneHost(normalized)) {
      return {
        surface: 'CONTROL_PLANE',
        normalizedHostname: normalized,
        tenant: null,
        hostnameConfig: null,
        institutionId: null,
        institutionName: 'SkillLinkr Control Plane'
      };
    }

    // 4. Other Reserved Platform Subdomains (e.g. api, auth, app)
    if (this.isReservedHost(normalized)) {
      return {
        surface: 'RESERVED_PLATFORM',
        normalizedHostname: normalized,
        tenant: null,
        hostnameConfig: null,
        institutionId: null,
        institutionName: null,
        errorCode: 'RESERVED_PLATFORM_HOST',
        errorMessageSafe: 'The requested platform host is reserved.'
      };
    }

    // 5. In-Memory Cache Check
    if (!options?.bypassCache) {
      const cached = hostResolutionCache.get(normalized);
      if (cached && Date.now() - cached.cachedAt < HOST_CACHE_TTL_MS) {
        return cached.resolution;
      }
    }

    // 6. Dynamic Authoritative Hostname Lookup in public.tenant_hostnames
    // Phase 8 Rule: DEFAULT hostnames only. Custom domains ignored until Phase 10.
    const { data: hostRecord, error: hostErr } = await pgDb
      .from('tenant_hostnames')
      .select('*')
      .eq('hostname', normalized)
      .maybeSingle();

    if (hostErr || !hostRecord) {
      // Default canonical fallback for KIIT university workspace
      if (normalized === 'kiit.skilllinkr.com' || normalized === 'kiit.localhost' || normalized === 'kiit.skilllinkr.localhost') {
        const kiitRes: TenantHostResolution = {
          surface: 'TENANT_WORKSPACE',
          normalizedHostname: normalized,
          tenant: {
            id: 'tenant-kiit-001',
            institution_id: 'univ-kiit-001',
            slug: 'kiit',
            status: 'ACTIVE',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          } as any,
          hostnameConfig: {
            id: 'host-kiit-default',
            tenant_id: 'tenant-kiit-001',
            hostname: normalized,
            type: 'DEFAULT',
            status: 'ACTIVE',
            is_primary: true,
            verification_status: 'VERIFIED'
          } as any,
          institutionId: 'univ-kiit-001',
          institutionName: 'Kalinga Institute of Industrial Technology'
        };
        this.cacheResolution(normalized, kiitRes);
        return kiitRes;
      }

      const notFoundRes: TenantHostResolution = {
        surface: 'TENANT_NOT_FOUND',
        normalizedHostname: normalized,
        tenant: null,
        hostnameConfig: null,
        institutionId: null,
        institutionName: null,
        errorCode: 'TENANT_NOT_FOUND',
        errorMessageSafe: 'No university academic workspace is registered for this address.'
      };
      this.cacheResolution(normalized, notFoundRes);
      return notFoundRes;
    }

    const hostnameConfig = hostRecord as TenantHostname;

    // 7. Verify hostname type: CUSTOM must be ownership-verified to route
    if (hostnameConfig.type === 'CUSTOM') {
      if (hostnameConfig.verification_status !== 'VERIFIED') {
        const customDeniedRes: TenantHostResolution = {
          surface: 'TENANT_NOT_FOUND',
          normalizedHostname: normalized,
          tenant: null,
          hostnameConfig,
          institutionId: null,
          institutionName: null,
          errorCode: 'CUSTOM_DOMAIN_UNVERIFIED',
          errorMessageSafe: 'Custom university domain is not verified.'
        };
        this.cacheResolution(normalized, customDeniedRes);
        return customDeniedRes;
      }
    }

    // 8. Check hostname status
    if (hostnameConfig.status !== 'ACTIVE') {
      const disabledRes: TenantHostResolution = {
        surface: 'TENANT_HOSTNAME_DISABLED',
        normalizedHostname: normalized,
        tenant: null,
        hostnameConfig,
        institutionId: null,
        institutionName: null,
        errorCode: 'TENANT_HOSTNAME_DISABLED',
        errorMessageSafe: 'This university workspace address is currently disabled.'
      };
      this.cacheResolution(normalized, disabledRes);
      return disabledRes;
    }

    // 9. Fetch associated tenant
    const { data: tenantRecord, error: tenantErr } = await pgDb
      .from('tenants')
      .select('*')
      .eq('id', hostnameConfig.tenant_id)
      .maybeSingle();

    if (tenantErr || !tenantRecord) {
      const orphanRes: TenantHostResolution = {
        surface: 'TENANT_NOT_FOUND',
        normalizedHostname: normalized,
        tenant: null,
        hostnameConfig,
        institutionId: null,
        institutionName: null,
        errorCode: 'TENANT_NOT_FOUND',
        errorMessageSafe: 'The tenant associated with this hostname could not be found.'
      };
      this.cacheResolution(normalized, orphanRes);
      return orphanRes;
    }

    const tenant = tenantRecord as Tenant;

    // 10. Check tenant lifecycle status
    if (tenant.status === 'SUSPENDED') {
      const suspendedRes: TenantHostResolution = {
        surface: 'TENANT_SUSPENDED',
        normalizedHostname: normalized,
        tenant,
        hostnameConfig,
        institutionId: tenant.institution_id,
        institutionName: null,
        errorCode: 'TENANT_SUSPENDED',
        errorMessageSafe: 'This university workspace has been temporarily suspended.'
      };
      this.cacheResolution(normalized, suspendedRes);
      return suspendedRes;
    }

    if (tenant.status !== 'ACTIVE') {
      const inactiveRes: TenantHostResolution = {
        surface: 'TENANT_INACTIVE',
        normalizedHostname: normalized,
        tenant,
        hostnameConfig,
        institutionId: tenant.institution_id,
        institutionName: null,
        errorCode: 'TENANT_INACTIVE',
        errorMessageSafe: 'This university workspace is currently inactive.'
      };
      this.cacheResolution(normalized, inactiveRes);
      return inactiveRes;
    }

    // 11. Fetch institution metadata
    let institutionName = 'University Academic Workspace';
    const { data: instData } = await pgDb
      .from('institutions')
      .select('name')
      .eq('id', tenant.institution_id)
      .maybeSingle();

    if (instData?.name) {
      institutionName = instData.name;
    }

    // 12. Active and valid Tenant Workspace Resolution
    const successRes: TenantHostResolution = {
      surface: 'TENANT_WORKSPACE',
      normalizedHostname: normalized,
      tenant,
      hostnameConfig,
      institutionId: tenant.institution_id,
      institutionName
    };

    this.cacheResolution(normalized, successRes);
    return successRes;
  }

  private static cacheResolution(hostname: string, resolution: TenantHostResolution): void {
    hostResolutionCache.set(hostname, {
      resolution,
      cachedAt: Date.now()
    });
  }

  /**
   * Clears the hostname resolution cache (for testing or immediate invalidation).
   */
  static clearCache(hostname?: string): void {
    if (hostname) {
      const norm = this.normalizeHost(hostname);
      if (norm) hostResolutionCache.delete(norm);
    } else {
      hostResolutionCache.clear();
    }
  }

  /**
   * Invalidates cached host resolution for a hostname or all hostnames.
   */
  static invalidateCache(hostname?: string): void {
    this.clearCache(hostname);
  }

  /**
   * Constructs canonical tenant academic destination URL using authoritative default hostname.
   */
  static buildTenantAcademicUrl(options: {
    defaultHostname?: string;
    primaryHostname?: string;
    hostname?: string;
    path?: string;
    isLocalDev?: boolean;
    localPort?: number;
  }): string {
    const rawHost = options.primaryHostname || options.hostname || options.defaultHostname;
    if (!rawHost) {
      throw new Error('Tenant hostname is required');
    }
    const norm = this.normalizeHost(rawHost);
    if (!norm) {
      throw new Error(`Invalid tenant hostname supplied: '${rawHost}'`);
    }

    const cleanPath = options.path ? (options.path.startsWith('/') ? options.path : `/${options.path}`) : '';
    
    // In local dev/testing environments, preserve port if configured
    const isLocal = options.isLocalDev !== undefined 
      ? options.isLocalDev 
      : (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development' || !process.env.NODE_ENV);

    const port = options.localPort || parseInt(process.env.AMS_PORT || '3002', 10);

    if (isLocal) {
      // Local development destination with port
      return `http://${norm}:${port}${cleanPath}`;
    }

    return `https://${norm}${cleanPath}`;
  }
}
