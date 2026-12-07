/**
 * Multi-Tenant Architecture Phase 4: Cloudflare Edge, DNS & University Routing
 * Custom Domain Workflow Engine
 */

import { supabaseAdmin } from '@/lib/supabase-admin';
import { DnsProvider, CanonicalCustomDomainStatus } from '../infrastructure/dns-provider.interface';
import { DnsProviderFactory } from '../infrastructure/factories/dns-provider-factory';
import { RESERVED_HOSTNAMES, RESERVED_SUBDOMAINS, TenantHostResolver } from '../tenants/tenant-host-resolver';

export interface DomainActorContext {
  isSuperAdmin: boolean;
  institutionId?: string;
  userId: string;
}

export interface DomainWorkflowResult {
  id: string;
  tenantId: string;
  hostname: string;
  status: CanonicalCustomDomainStatus;
  sslStatus: string;
  verificationChallengeHost?: string;
  verificationToken?: string;
  verificationMethod: 'TXT' | 'CNAME';
  isPrimary: boolean;
  errorMessage?: string;
}

export class CustomDomainWorkflowService {
  private static dnsProvider: DnsProvider = DnsProviderFactory.create();

  /**
   * Override provider for testing/sandbox
   */
  static setDnsProvider(provider: DnsProvider): void {
    this.dnsProvider = provider;
  }

  /**
   * Validates custom hostname syntax, rejects platform reserved hosts, and prevents collisions.
   */
  static validateCustomHostname(hostname: string): { valid: boolean; normalized?: string; error?: string } {
    const norm = TenantHostResolver.normalizeHost(hostname);
    if (!norm) {
      return { valid: false, error: 'MALFORMED_HOSTNAME: Invalid DNS syntax or RFC 1035 format violation' };
    }

    if (TenantHostResolver.isReservedHost(norm)) {
      return { valid: false, error: 'RESERVED_HOSTNAME: Cannot use platform reserved infrastructure domain' };
    }

    // Custom domain cannot be on skilllinkr.com apex or subdomains
    if (norm === 'skilllinkr.com' || norm.endsWith('.skilllinkr.com')) {
      return { valid: false, error: 'INVALID_DOMAIN_SPACE: Custom domains cannot reside within the skilllinkr.com domain space' };
    }

    // Must have at least one dot (domain + tld or subdomain + domain + tld)
    if (!norm.includes('.')) {
      return { valid: false, error: 'INVALID_HOSTNAME: Domain must include a valid public TLD' };
    }

    return { valid: true, normalized: norm };
  }

  /**
   * Step 1 & 2: Registers custom domain for a university tenant.
   * Status: PENDING_CONFIGURATION -> PENDING_VERIFICATION
   */
  static async registerCustomDomain(
    tenantId: string,
    rawHostname: string,
    actor: DomainActorContext,
    verificationMethod: 'TXT' | 'CNAME' = 'TXT'
  ): Promise<DomainWorkflowResult> {
    // 1. Authorize: Super Admin or Institution Admin for OWN tenant
    const { data: tenant } = await supabaseAdmin
      .from('tenants')
      .select('id, institution_id, slug, status')
      .eq('id', tenantId)
      .maybeSingle();

    if (!tenant) {
      throw new Error('TENANT_NOT_FOUND: The specified university tenant does not exist');
    }

    if (!actor.isSuperAdmin && actor.institutionId !== tenant.institution_id) {
      throw new Error('FORBIDDEN_CROSS_TENANT: Institution admin cannot register domains for other institutions');
    }

    // 2. Validate syntax
    const validation = this.validateCustomHostname(rawHostname);
    if (!validation.valid || !validation.normalized) {
      throw new Error(validation.error || 'INVALID_HOSTNAME');
    }
    const hostname = validation.normalized;

    // 3. Prevent duplicate active or pending registrations across all tenants
    const { data: existing } = await supabaseAdmin
      .from('tenant_hostnames')
      .select('id, tenant_id, hostname, status')
      .eq('hostname', hostname)
      .maybeSingle();

    if (existing) {
      if (existing.tenant_id !== tenantId) {
        throw new Error('DOMAIN_ALREADY_REGISTERED: This hostname is claimed by another institution');
      }
      throw new Error('DOMAIN_ALREADY_EXISTS: This hostname is already associated with this tenant');
    }

    // 4. Create Custom Hostname on Edge DNS Provider (Cloudflare for SaaS)
    const edgeResult = await this.dnsProvider.createCustomHostname(hostname);
    const verificationToken = edgeResult.verification?.value || `sl-verify-${Buffer.from(hostname).toString('base64').substring(0, 16)}`;
    const challengeHost = edgeResult.verification?.name || `_skilllinkr.${hostname}`;

    // 5. Store record in database with PENDING_VERIFICATION
    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from('tenant_hostnames')
      .insert({
        tenant_id: tenantId,
        hostname,
        type: 'CUSTOM',
        status: 'PENDING_VERIFICATION',
        verification_status: 'PENDING',
        verification_token: verificationToken,
        verification_method: verificationMethod,
        verification_challenge_host: challengeHost,
        cloudflare_hostname_id: edgeResult.cloudflareHostnameId,
        ssl_status: edgeResult.sslStatus,
        is_primary: false,
      })
      .select()
      .single();

    if (insertErr || !inserted) {
      throw new Error(`DB_INSERT_FAILED: ${insertErr?.message || 'Failed to save hostname record'}`);
    }

    return {
      id: inserted.id,
      tenantId,
      hostname,
      status: 'PENDING_VERIFICATION',
      sslStatus: inserted.ssl_status,
      verificationChallengeHost: challengeHost,
      verificationToken,
      verificationMethod,
      isPrimary: false,
    };
  }

  /**
   * Step 3 & 4: Verifies ownership of custom domain against DNS challenge record.
   * Transitions: PENDING_VERIFICATION -> PENDING_TLS (if verified)
   */
  static async verifyDomainOwnership(
    hostnameId: string,
    actor: DomainActorContext
  ): Promise<DomainWorkflowResult> {
    const { data: record } = await supabaseAdmin
      .from('tenant_hostnames')
      .select('*, tenants(id, institution_id)')
      .eq('id', hostnameId)
      .maybeSingle();

    if (!record) {
      throw new Error('HOSTNAME_NOT_FOUND: Record does not exist');
    }

    if (!actor.isSuperAdmin && actor.institutionId !== record.tenants?.institution_id) {
      throw new Error('FORBIDDEN_CROSS_TENANT: Access denied');
    }

    // Call DNS Provider to check records
    const check = await this.dnsProvider.verifyDomainOwnership(
      record.hostname,
      record.verification_token,
      record.verification_method as any
    );

    if (!check.verified) {
      await supabaseAdmin
        .from('tenant_hostnames')
        .update({
          last_status_check: new Date().toISOString(),
          verification_status: 'FAILED',
        })
        .eq('id', hostnameId);

      return {
        id: record.id,
        tenantId: record.tenant_id,
        hostname: record.hostname,
        status: record.status as CanonicalCustomDomainStatus,
        sslStatus: record.ssl_status,
        verificationChallengeHost: record.verification_challenge_host,
        verificationToken: record.verification_token,
        verificationMethod: record.verification_method,
        isPrimary: record.is_primary,
        errorMessage: check.error || 'DNS challenge record verification failed',
      };
    }

    // Ownership verified -> Move to PENDING_TLS
    const updatedStatus: CanonicalCustomDomainStatus = 'PENDING_TLS';
    await supabaseAdmin
      .from('tenant_hostnames')
      .update({
        status: updatedStatus,
        verification_status: 'VERIFIED',
        verified_at: new Date().toISOString(),
        last_status_check: new Date().toISOString(),
      })
      .eq('id', hostnameId);

    return {
      id: record.id,
      tenantId: record.tenant_id,
      hostname: record.hostname,
      status: updatedStatus,
      sslStatus: record.ssl_status,
      verificationChallengeHost: record.verification_challenge_host,
      verificationToken: record.verification_token,
      verificationMethod: record.verification_method,
      isPrimary: record.is_primary,
    };
  }

  /**
   * Step 5 & 6: Checks TLS status and activates custom domain if TLS is active.
   * Transitions: PENDING_TLS -> ACTIVE
   */
  static async checkTlsAndActivate(
    hostnameId: string,
    actor: DomainActorContext
  ): Promise<DomainWorkflowResult> {
    const { data: record } = await supabaseAdmin
      .from('tenant_hostnames')
      .select('*, tenants(id, institution_id)')
      .eq('id', hostnameId)
      .maybeSingle();

    if (!record) {
      throw new Error('HOSTNAME_NOT_FOUND: Record does not exist');
    }

    if (!actor.isSuperAdmin && actor.institutionId !== record.tenants?.institution_id) {
      throw new Error('FORBIDDEN_CROSS_TENANT: Access denied');
    }

    // Query Edge DNS provider for certificate status
    const cert = await this.dnsProvider.getCertificateStatus(record.hostname);

    if (cert.sslStatus === 'ACTIVE') {
      const activeStatus: CanonicalCustomDomainStatus = 'ACTIVE';
      await supabaseAdmin
        .from('tenant_hostnames')
        .update({
          status: activeStatus,
          ssl_status: 'ACTIVE',
          tls_status: 'READY',
          activated_at: new Date().toISOString(),
          last_status_check: new Date().toISOString(),
        })
        .eq('id', hostnameId);

      return {
        id: record.id,
        tenantId: record.tenant_id,
        hostname: record.hostname,
        status: activeStatus,
        sslStatus: 'ACTIVE',
        verificationMethod: record.verification_method,
        isPrimary: record.is_primary,
      };
    }

    // TLS still pending or failed
    await supabaseAdmin
      .from('tenant_hostnames')
      .update({
        ssl_status: cert.sslStatus,
        last_status_check: new Date().toISOString(),
      })
      .eq('id', hostnameId);

    return {
      id: record.id,
      tenantId: record.tenant_id,
      hostname: record.hostname,
      status: record.status as CanonicalCustomDomainStatus,
      sslStatus: cert.sslStatus,
      verificationMethod: record.verification_method,
      isPrimary: record.is_primary,
      errorMessage: cert.validationErrors?.[0] || 'TLS certificate still provisioning',
    };
  }

  /**
   * Step 7: Safely removes custom domain from Edge provider and marks REMOVING -> deleted.
   */
  static async removeCustomDomain(
    hostnameId: string,
    actor: DomainActorContext
  ): Promise<boolean> {
    const { data: record } = await supabaseAdmin
      .from('tenant_hostnames')
      .select('*, tenants(id, institution_id)')
      .eq('id', hostnameId)
      .maybeSingle();

    if (!record) {
      return true;
    }

    if (!actor.isSuperAdmin && actor.institutionId !== record.tenants?.institution_id) {
      throw new Error('FORBIDDEN_CROSS_TENANT: Access denied');
    }

    if (record.type === 'DEFAULT') {
      throw new Error('CANNOT_DELETE_DEFAULT_HOSTNAME: The default platform subdomain cannot be removed');
    }

    // Set status to REMOVING
    await supabaseAdmin
      .from('tenant_hostnames')
      .update({ status: 'REMOVING' })
      .eq('id', hostnameId);

    // Delete from Edge DNS provider
    await this.dnsProvider.deleteHostname(record.hostname);

    // Delete record from DB
    await supabaseAdmin
      .from('tenant_hostnames')
      .delete()
      .eq('id', hostnameId);

    return true;
  }
}

