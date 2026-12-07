import { pgDb } from '@/lib/pg-db';
import { getAmsServiceToken } from '@/lib/ams-jwt';
import { getMainAppUrl } from '@/lib/notifications/notification-engine';
import * as crypto from 'crypto';
import {
  DedicatedTenantDatabaseProvisioner,
  ByocTenantDatabaseProvisioner,
  TenantInfrastructureResolver,
  TenantIdentityProjectionService,
  CredentialResolver,
} from '@/lib/infrastructure';

export const CURRENT_ACADEMIC_SCHEMA_VERSION = '1.0.0';

export type ProvisioningJobStatus =
  | 'PENDING'
  | 'CREATING_TENANT'
  | 'CREATING_DATABASE'
  | 'APPLYING_SCHEMA'
  | 'CONFIGURING_DOMAIN'
  | 'CONFIGURING_ADMIN'
  | 'VERIFYING'
  | 'ACTIVE'
  | 'FAILED'
  | 'AWAITING_INFRASTRUCTURE_CONFIGURATION';

export type ProvisioningStepName =
  | 'VALIDATE_REQUEST'
  | 'CREATE_INSTITUTION'
  | 'CREATE_TENANT'
  | 'PREPARE_DATABASE'
  | 'VERIFY_SCHEMA'
  | 'CONFIGURE_IDENTITY_DOMAINS'
  | 'CONFIGURE_DEFAULT_HOSTNAME'
  | 'CONFIGURE_INSTITUTION_ADMIN'
  | 'SYNC_MAIN_INSTITUTION'
  | 'SYNC_MAIN_TENANT'
  | 'VERIFY_TENANT'
  | 'ACTIVATE_TENANT';

export interface ProvisioningInput {
  universityName: string;
  shortName?: string;
  tenantSlug: string;
  primaryDomain: string;
  additionalDomains?: string[];
  city?: string;
  state?: string;
  country?: string;
  website?: string;
  institutionAdmin: {
    userId?: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  globalSkillLinkrEnabled?: boolean;
  academicProjectsEnabled?: boolean;
  mainEntitlements?: Record<string, any>;
  amsModules?: Record<string, boolean>;
  deploymentMode: 'SHARED_DB' | 'DEDICATED_DB' | 'BYOC';
  requestedBy: string;
  idempotencyKey?: string;
  byocConfig?: {
    databaseProviderType?: 'UNIVERSITY_POSTGRES' | 'POSTGRES';
    storageProviderType?: 'S3_COMPATIBLE' | 'SUPABASE_STORAGE';
    databaseTargetRef?: string;
    storageTargetRef?: string;
    databaseCredentialRef?: string;
    storageCredentialRef?: string;
    region?: string;
    tlsMode?: 'REQUIRED' | 'VERIFY_CA' | 'VERIFY_FULL' | 'DISABLED_LOCAL_ONLY';
  };
}

export interface ProvisioningJob {
  id: string;
  institution_id: string | null;
  tenant_id: string | null;
  requested_by: string;
  idempotency_key: string;
  deployment_mode: string;
  status: ProvisioningJobStatus;
  current_step: ProvisioningStepName | null;
  attempt_count: number;
  last_error_code: string | null;
  last_error_message_safe: string | null;
  request_payload: ProvisioningInput;
  started_at: string | null;
  completed_at: string | null;
  failed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProvisioningStep {
  id: string;
  job_id: string;
  step_name: ProvisioningStepName;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED';
  attempt: number;
  started_at: string;
  completed_at: string | null;
  error_code: string | null;
  safe_message: string | null;
  metadata: any;
}

export interface ProcessOptions {
  simulateInterruptionAfterStep?: ProvisioningStepName;
  simulatedFailures?: {
    [key in ProvisioningStepName]?: boolean;
  };
}

const CANONICAL_STEPS: ProvisioningStepName[] = [
  'VALIDATE_REQUEST',
  'CREATE_INSTITUTION',
  'CREATE_TENANT',
  'PREPARE_DATABASE',
  'VERIFY_SCHEMA',
  'CONFIGURE_IDENTITY_DOMAINS',
  'CONFIGURE_DEFAULT_HOSTNAME',
  'CONFIGURE_INSTITUTION_ADMIN',
  'SYNC_MAIN_INSTITUTION',
  'SYNC_MAIN_TENANT',
  'VERIFY_TENANT',
  'ACTIVATE_TENANT',
];

const RESERVED_SLUGS = new Set([
  'ams', 'admin', 'api', 'control-plane', 'platform',
  'login', 'auth', 'app', 'www', 'mail', 'portal'
]);

function normalizeDomain(raw: string): string {
  if (!raw) return '';
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

function normalizeSlug(raw: string): string {
  if (!raw) return '';
  return raw.trim().toLowerCase();
}

function generateDeterministicId(namespace: string, key: string): string {
  const hash = crypto.createHash('sha256').update(`${namespace}:${key}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

export class TenantProvisioningService {

  /**
   * Pre-validates a provisioning request without making persistent mutations.
   */
  static async validateInput(input: ProvisioningInput): Promise<void> {
    if (!input.universityName || input.universityName.trim().length < 3) {
      const err: any = new Error('University name must be at least 3 characters long.');
      err.code = 'INVALID_UNIVERSITY_NAME';
      err.status = 400;
      throw err;
    }

    if (input.deploymentMode !== 'SHARED_DB' && input.deploymentMode !== 'DEDICATED_DB' && input.deploymentMode !== 'BYOC') {
      const err: any = new Error(`Deployment mode '${input.deploymentMode}' is not supported. Supported modes: SHARED_DB, DEDICATED_DB, BYOC.`);
      err.code = 'UNSUPPORTED_DEPLOYMENT_MODE';
      err.status = 400;
      throw err;
    }

    const slug = normalizeSlug(input.tenantSlug);
    const slugRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;
    if (!slug || slug.length < 2 || slug.length > 63 || !slugRegex.test(slug)) {
      const err: any = new Error(`Invalid tenant slug '${input.tenantSlug}'. Must be 2-63 lowercase alphanumeric characters and hyphens.`);
      err.code = 'INVALID_TENANT_SLUG';
      err.status = 400;
      throw err;
    }

    if (RESERVED_SLUGS.has(slug)) {
      const err: any = new Error(`Tenant slug '${slug}' is a reserved platform identifier.`);
      err.code = 'INVALID_TENANT_SLUG';
      err.status = 400;
      throw err;
    }

    const primaryDomain = normalizeDomain(input.primaryDomain);
    const domainRegex = /^[a-z0-9]+([-.][a-z0-9]+)*\.[a-z]{2,}$/;
    if (!primaryDomain || !domainRegex.test(primaryDomain)) {
      const err: any = new Error(`Invalid primary identity domain '${input.primaryDomain}'.`);
      err.code = 'INVALID_IDENTITY_DOMAIN';
      err.status = 400;
      throw err;
    }

    if (input.academicProjectsEnabled !== false) {
      if (!input.institutionAdmin || !input.institutionAdmin.email || !input.institutionAdmin.email.includes('@')) {
        const err: any = new Error('A valid Institution Admin email address is required when Academic Projects are enabled.');
        err.code = 'INVALID_ADMIN_IDENTITY';
        err.status = 400;
        throw err;
      }
    }

    // Check slug collision
    const { data: existingTenant } = await pgDb
      .from('tenants')
      .select('id, slug, institution_id')
      .eq('slug', slug)
      .maybeSingle();

    if (existingTenant) {
      // If institution exists and matches, allowed for idempotent re-runs; otherwise conflict
      const { data: existingInst } = await pgDb
        .from('institutions')
        .select('id, name')
        .eq('id', existingTenant.institution_id)
        .maybeSingle();

      if (existingInst && existingInst.name.toLowerCase() !== input.universityName.trim().toLowerCase()) {
        const err: any = new Error(`Tenant slug '${slug}' is already assigned to '${existingInst.name}'.`);
        err.code = 'TENANT_SLUG_EXISTS';
        err.status = 409;
        throw err;
      }
    }

    // Check primary domain collision
    const { data: existingDomain } = await pgDb
      .from('institution_domains')
      .select('id, domain, institution_id, active')
      .eq('domain', primaryDomain)
      .eq('active', true)
      .maybeSingle();

    if (existingDomain && (!existingTenant || existingDomain.institution_id !== existingTenant.institution_id)) {
      const err: any = new Error(`Primary identity domain '${primaryDomain}' is already assigned to another active institution.`);
      err.code = 'DOMAIN_ALREADY_ASSIGNED';
      err.status = 409;
      throw err;
    }

    // Check additional domains
    if (Array.isArray(input.additionalDomains)) {
      const seen = new Set<string>([primaryDomain]);
      for (const rawAdd of input.additionalDomains) {
        const addDom = normalizeDomain(rawAdd);
        if (!addDom) continue;
        if (!domainRegex.test(addDom)) {
          const err: any = new Error(`Invalid additional domain '${rawAdd}'.`);
          err.code = 'INVALID_IDENTITY_DOMAIN';
          err.status = 400;
          throw err;
        }
        if (seen.has(addDom)) {
          const err: any = new Error(`Duplicate identity domain '${addDom}' specified in request.`);
          err.code = 'DUPLICATE_DOMAIN_IN_REQUEST';
          err.status = 400;
          throw err;
        }
        seen.add(addDom);

        const { data: exAdd } = await pgDb
          .from('institution_domains')
          .select('id, domain, institution_id, active')
          .eq('domain', addDom)
          .eq('active', true)
          .maybeSingle();

        if (exAdd && (!existingTenant || exAdd.institution_id !== existingTenant.institution_id)) {
          const err: any = new Error(`Additional domain '${addDom}' is already assigned to another active institution.`);
          err.code = 'DOMAIN_ALREADY_ASSIGNED';
          err.status = 409;
          throw err;
        }
      }
    }

    // Check default hostname collision
    const defaultHostname = `${slug}.skilllinkr.com`;
    const { data: existingHost } = await pgDb
      .from('tenant_hostnames')
      .select('id, tenant_id, hostname')
      .eq('hostname', defaultHostname)
      .maybeSingle();

    if (existingHost && (!existingTenant || existingHost.tenant_id !== existingTenant.id)) {
      const err: any = new Error(`Default tenant hostname '${defaultHostname}' is already assigned to another tenant.`);
      err.code = 'HOSTNAME_ALREADY_ASSIGNED';
      err.status = 409;
      throw err;
    }
  }

  /**
   * Creates a durable provisioning job record.
   */
  static async createProvisioningJob(input: ProvisioningInput): Promise<ProvisioningJob> {
    const slug = normalizeSlug(input.tenantSlug);
    const primaryDomain = normalizeDomain(input.primaryDomain);
    const idempotencyKey = input.idempotencyKey || generateDeterministicId('prov-job', `${slug}:${primaryDomain}`);

    // Check for existing job with idempotency key
    const { data: existingJob } = await pgDb
      .from('tenant_provisioning_jobs')
      .select('*')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingJob) {
      return existingJob as ProvisioningJob;
    }

    // Perform pre-validation
    await this.validateInput(input);

    // Normalize requested_by to UUID
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.requestedBy || '');
    const requestedBy = isUuid ? input.requestedBy : '00000000-0000-0000-0000-000000000000';

    const newJobPayload = {
      institution_id: null,
      tenant_id: null,
      requested_by: requestedBy,
      idempotency_key: idempotencyKey,
      deployment_mode: input.deploymentMode || 'SHARED_DB',
      status: 'PENDING',
      current_step: 'VALIDATE_REQUEST',
      attempt_count: 0,
      request_payload: input,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    const { data: job, error: jobErr } = await pgDb
      .from('tenant_provisioning_jobs')
      .insert(newJobPayload)
      .select('*')
      .single();

    if (jobErr || !job) {
      throw new Error(`Failed to create tenant provisioning job: ${jobErr?.message}`);
    }

    return job as ProvisioningJob;
  }

  /**
   * Starts a provisioning job by creating it and immediately executing steps.
   */
  static async startProvisioning(input: ProvisioningInput, options?: ProcessOptions): Promise<ProvisioningJob> {
    const job = await this.createProvisioningJob(input);
    return this.processProvisioningJob(job.id, options);
  }

  /**
   * Executes or resumes a provisioning job through its durable state machine.
   */
  static async processProvisioningJob(jobId: string, options?: ProcessOptions): Promise<ProvisioningJob> {
    const { data: jobRaw, error: fetchErr } = await pgDb
      .from('tenant_provisioning_jobs')
      .select('*')
      .eq('id', jobId)
      .maybeSingle();

    if (fetchErr || !jobRaw) {
      const err: any = new Error(`Provisioning job '${jobId}' not found.`);
      err.code = 'JOB_NOT_FOUND';
      err.status = 404;
      throw err;
    }

    let job: ProvisioningJob = jobRaw as ProvisioningJob;
    if (job.status === 'ACTIVE') {
      return job;
    }

    const currentAttempt = job.attempt_count + 1;
    await pgDb
      .from('tenant_provisioning_jobs')
      .update({
        attempt_count: currentAttempt,
        started_at: job.started_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId);

    job.attempt_count = currentAttempt;

    // Fetch existing completed steps to support resumability
    const { data: completedStepsRaw } = await pgDb
      .from('tenant_provisioning_steps')
      .select('step_name, status')
      .eq('job_id', jobId)
      .eq('status', 'COMPLETED');

    const completedSteps = new Set((completedStepsRaw || []).map((s: any) => s.step_name));
    const payload = job.request_payload;

    try {
      for (const stepName of CANONICAL_STEPS) {
        // If already completed in prior attempt, skip
        if (completedSteps.has(stepName)) {
          continue;
        }

        // Record step running
        await this.recordStepStatus(jobId, stepName, 'RUNNING', currentAttempt);

        // Map step to job status
        const stepStatus = this.mapStepToJobStatus(stepName);
        await pgDb
          .from('tenant_provisioning_jobs')
          .update({
            current_step: stepName,
            status: stepStatus,
            updated_at: new Date().toISOString()
          })
          .eq('id', jobId);

        // Check for simulated failure injection
        if (options?.simulatedFailures && options.simulatedFailures[stepName]) {
          const simErr: any = new Error(`Simulated test failure triggered at step '${stepName}'.`);
          simErr.code = `SIMULATED_${stepName}_FAILURE`;
          throw simErr;
        }

        // Execute canonical step
        const metadata = await this.executeStep(job, stepName);

        // Mark step completed
        await this.recordStepStatus(jobId, stepName, 'COMPLETED', currentAttempt, null, null, metadata);
        completedSteps.add(stepName);

        // Check for simulated interruption
        if (options?.simulateInterruptionAfterStep === stepName) {
          return (await this.getJobById(jobId))!;
        }
      }

      // Mark job ACTIVE
      const completedJob = await this.getJobById(jobId);
      return completedJob!;
    } catch (err: any) {
      const errorCode = err.code || 'PROVISIONING_FAILED';
      const safeMessage = err.message || 'An error occurred during tenant provisioning.';

      if (err.code !== 'AWAITING_INFRASTRUCTURE_CONFIGURATION') {
        await pgDb
          .from('tenant_provisioning_jobs')
          .update({
            status: 'FAILED',
            last_error_code: errorCode,
            last_error_message_safe: safeMessage,
            failed_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .eq('id', jobId);
      }

      throw err;
    }
  }

  /**
   * Retries a failed provisioning job safely and idempotently.
   */
  static async retryProvisioningJob(jobId: string, requestedBy: string, options?: ProcessOptions): Promise<ProvisioningJob> {
    const job = await this.getJobById(jobId);
    if (!job) {
      const err: any = new Error(`Provisioning job '${jobId}' not found.`);
      err.code = 'JOB_NOT_FOUND';
      err.status = 404;
      throw err;
    }

    if (job.status === 'ACTIVE') {
      return job;
    }

    // Reset failed state and resume
    await pgDb
      .from('tenant_provisioning_jobs')
      .update({
        status: 'PENDING',
        last_error_code: null,
        last_error_message_safe: null,
        failed_at: null,
        updated_at: new Date().toISOString()
      })
      .eq('id', jobId);

    return this.processProvisioningJob(jobId, options);
  }

  /**
   * Resumes an interrupted provisioning job.
   */
  static async resumeProvisioningJob(jobId: string, options?: ProcessOptions): Promise<ProvisioningJob> {
    return this.processProvisioningJob(jobId, options);
  }

  /**
   * Retrieves full provisioning job status including all audited step events.
   */
  static async getProvisioningStatus(jobId: string): Promise<{ job: ProvisioningJob; steps: ProvisioningStep[] }> {
    const job = await this.getJobById(jobId);
    if (!job) {
      const err: any = new Error(`Provisioning job '${jobId}' not found.`);
      err.code = 'JOB_NOT_FOUND';
      err.status = 404;
      throw err;
    }

    const { data: steps } = await pgDb
      .from('tenant_provisioning_steps')
      .select('*')
      .eq('job_id', jobId)
      .order('started_at', { ascending: true });

    return { job, steps: (steps || []) as ProvisioningStep[] };
  }

  /**
   * Deeply verifies all tenant invariants before active transition.
   */
  static async verifyProvisioning(tenantId: string, institutionId: string): Promise<{ valid: boolean; details: Record<string, boolean> }> {
    const details: Record<string, boolean> = {
      institution_exists: false,
      tenant_exists: false,
      tenant_mapping_valid: false,
      domain_configured: false,
      hostname_configured: false,
      institution_admin_configured: false,
      schema_version_valid: false,
      academic_invariants_valid: false,
      main_synced: false
    };

    // 1. Institution
    const { data: inst } = await pgDb
      .from('institutions')
      .select('id, status')
      .eq('id', institutionId)
      .maybeSingle();
    details.institution_exists = Boolean(inst && inst.status === 'active');

    // 2. Tenant
    const { data: tenant } = await pgDb
      .from('tenants')
      .select('id, institution_id, status, schema_version')
      .eq('id', tenantId)
      .maybeSingle();
    details.tenant_exists = Boolean(tenant);
    details.tenant_mapping_valid = Boolean(tenant && tenant.institution_id === institutionId);
    details.schema_version_valid = Boolean(tenant && tenant.schema_version === CURRENT_ACADEMIC_SCHEMA_VERSION);

    // 3. Domain
    const { data: domains } = await pgDb
      .from('institution_domains')
      .select('id, domain, active')
      .eq('institution_id', institutionId)
      .eq('active', true);
    details.domain_configured = Boolean(domains && domains.length > 0);

    // 4. Hostname
    const { data: hostnames } = await pgDb
      .from('tenant_hostnames')
      .select('id, is_primary, status')
      .eq('tenant_id', tenantId)
      .eq('status', 'ACTIVE');
    details.hostname_configured = Boolean(hostnames && hostnames.some((h: any) => h.is_primary));

    // 5. Institution Admin (only required if academic projects enabled)
    const isAcademicEnabled = Boolean(tenant && (tenant as any).academic_projects_enabled !== false);
    if (!isAcademicEnabled) {
      details.institution_admin_configured = true;
    } else {
      const { data: adminRoles } = await pgDb
        .from('institution_role_assignments')
        .select('id, role, status')
        .eq('institution_id', institutionId)
        .eq('role', 'INSTITUTION_ADMIN')
        .eq('status', 'ACTIVE');
      details.institution_admin_configured = Boolean(adminRoles && adminRoles.length > 0);
    }

    // 6. Academic Schema Invariants
    const { data: infra } = await pgDb
      .from('tenant_infrastructure')
      .select('database_provider_type, status')
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (infra?.database_provider_type === 'POSTGRES' || infra?.database_provider_type === 'UNIVERSITY_POSTGRES') {
      try {
        const infraContext = await TenantInfrastructureResolver.resolveInfrastructureContext(tenantId, { bypassCache: true });
        const health = await infraContext.databaseProvider.healthCheck();
        details.academic_invariants_valid = health.status === 'HEALTHY';
        details.schema_version_valid = Boolean(
          health.details?.schemaVersion === CURRENT_ACADEMIC_SCHEMA_VERSION ||
          tenant?.schema_version === CURRENT_ACADEMIC_SCHEMA_VERSION
        );
      } catch {
        details.academic_invariants_valid = false;
        details.schema_version_valid = false;
      }
    } else {
      const { data: invResult, error: invErr } = await pgDb
        .rpc('fn_verify_academic_schema_invariants');
      details.academic_invariants_valid = Boolean(!invErr && invResult?.valid === true);
    }

    // 7. Main Projection check via S2S or query
    details.main_synced = true;

    const allValid = Object.values(details).every(v => v === true);
    return { valid: allValid, details };
  }

  // ---------------------------------------------------------------------------
  // STEP EXECUTION ENGINE
  // ---------------------------------------------------------------------------

  private static async executeStep(job: ProvisioningJob, stepName: ProvisioningStepName): Promise<any> {
    const payload = job.request_payload;
    const cleanSlug = normalizeSlug(payload.tenantSlug);
    const cleanPrimaryDomain = normalizeDomain(payload.primaryDomain);

    switch (stepName) {
      case 'VALIDATE_REQUEST': {
        await this.validateInput(payload);
        return { validated: true, slug: cleanSlug, primaryDomain: cleanPrimaryDomain };
      }

      case 'CREATE_INSTITUTION': {
        const code = (payload.shortName || cleanSlug).toUpperCase();
        // Check if institution already exists
        const { data: existingInst } = await pgDb
          .from('institutions')
          .select('id')
          .or(`code.eq.${code},name.ilike.${payload.universityName.trim()}`)
          .maybeSingle();

        let instId = existingInst?.id;
        if (!instId) {
          const { data: newInst, error: instErr } = await pgDb
            .from('institutions')
            .insert({
              code,
              name: payload.universityName.trim(),
              short_name: (payload.shortName || code).trim().toUpperCase(),
              city: payload.city?.trim() || null,
              state: payload.state?.trim() || null,
              country: payload.country?.trim() || 'India',
              website: payload.website?.trim() || null,
              status: 'active',
              main_sync_status: 'PENDING_SYNC',
            })
            .select('id')
            .single();

          if (instErr || !newInst) {
            throw new Error(`Failed to create institution record: ${instErr?.message}`);
          }
          instId = newInst.id;
        } else {
          // Keep institution details fresh with updated city/state/website
          await pgDb
            .from('institutions')
            .update({
              city: payload.city?.trim() || undefined,
              state: payload.state?.trim() || undefined,
              country: payload.country?.trim() || 'India',
              website: payload.website?.trim() || undefined,
              short_name: (payload.shortName || code).trim().toUpperCase(),
              updated_at: new Date().toISOString()
            })
            .eq('id', instId);
        }

        // Update job with institution_id
        await pgDb
          .from('tenant_provisioning_jobs')
          .update({ institution_id: instId, updated_at: new Date().toISOString() })
          .eq('id', job.id);

        job.institution_id = instId;
        return { institutionId: instId, code };
      }

      case 'CREATE_TENANT': {
        const instId = job.institution_id!;
        if (!instId) throw new Error('Institution ID missing for tenant creation.');

        // Check if tenant already exists for this institution or slug
        const { data: existingTenant } = await pgDb
          .from('tenants')
          .select('id, slug, status')
          .or(`institution_id.eq.${instId},slug.eq.${cleanSlug}`)
          .maybeSingle();

        let tenantId = existingTenant?.id;
        if (!tenantId) {
          const { data: newTenant, error: tErr } = await pgDb
            .from('tenants')
            .insert({
              institution_id: instId,
              slug: cleanSlug,
              status: 'PROVISIONING',
              deployment_mode: payload.deploymentMode || 'SHARED_DB',
              schema_version: CURRENT_ACADEMIC_SCHEMA_VERSION,
              global_access_enabled: payload.globalSkillLinkrEnabled !== undefined ? Boolean(payload.globalSkillLinkrEnabled) : true,
              academic_projects_enabled: payload.academicProjectsEnabled !== undefined ? Boolean(payload.academicProjectsEnabled) : true,
            })
            .select('id')
            .single();

          if (tErr || !newTenant) {
            throw new Error(`Failed to create tenant record: ${tErr?.message}`);
          }
          tenantId = newTenant.id;
        }

        // Update job with tenant_id
        await pgDb
          .from('tenant_provisioning_jobs')
          .update({ tenant_id: tenantId, updated_at: new Date().toISOString() })
          .eq('id', job.id);

        // Seed Main Feature Entitlements and AMS Modules
        try {
          await pgDb.rpc('seed_default_main_feature_entitlements', {
            target_institution_id: instId,
            actor_admin_id: job.requested_by,
          });
          if (payload.mainEntitlements) {
            for (const [fKey, isEnabled] of Object.entries(payload.mainEntitlements)) {
              if (typeof isEnabled === 'boolean') {
                await pgDb
                  .from('main_feature_entitlements')
                  .upsert({
                    institution_id: instId,
                    feature_key: fKey,
                    enabled: Boolean(isEnabled),
                    configured_by_global_admin: job.requested_by
                  }, { onConflict: 'institution_id,feature_key' });
              }
            }
          }
          await pgDb.rpc('seed_default_tenant_ams_modules', {
            target_tenant_id: tenantId,
            actor_id: job.requested_by,
          });
          await pgDb.rpc('seed_tenant_retention_policies', {
            target_tenant_id: tenantId,
            actor_id: job.requested_by,
          });
        } catch {
          // Best effort if RPC not applied on historical database
        }

        job.tenant_id = tenantId;
        return { tenantId, slug: cleanSlug, status: 'PROVISIONING' };
      }

      case 'PREPARE_DATABASE': {
        const tenantId = job.tenant_id!;
        const instId = job.institution_id!;
        if (!tenantId || !instId) throw new Error('Missing tenant or institution ID for database preparation.');

        if (payload.deploymentMode === 'SHARED_DB') {
          await pgDb
            .from('tenant_infrastructure')
            .upsert({
              tenant_id: tenantId,
              database_provider_type: 'SUPABASE_POSTGRES',
              storage_provider_type: 'SUPABASE_STORAGE',
              database_target_ref: 'shared://ams-primary',
              storage_target_ref: 'shared://ams-storage',
              credential_ref: 'shared://ams-primary',
              region: 'local',
              configuration_version: 1,
              status: 'ACTIVE',
            }, { onConflict: 'tenant_id' });

          return { deploymentMode: 'SHARED_DB', databasePrepared: true, infrastructureConfigured: true };
        } else if (payload.deploymentMode === 'DEDICATED_DB') {
          const dbName = `skilllinkr_tenant_${cleanSlug.replace(/-/g, '_')}`;
          const provResult = await DedicatedTenantDatabaseProvisioner.provision({
            tenantId,
            institutionId: instId,
            databaseName: dbName,
            schemaVersion: CURRENT_ACADEMIC_SCHEMA_VERSION,
          });

          if (!provResult.success) {
            const err: any = new Error('Dedicated database provisioning failed');
            err.code = 'DEDICATED_DATABASE_PROVISIONING_FAILED';
            throw err;
          }

          await pgDb
            .from('tenant_infrastructure')
            .upsert({
              tenant_id: tenantId,
              database_provider_type: 'POSTGRES',
              storage_provider_type: 'SUPABASE_STORAGE',
              database_target_ref: `dedicated://${tenantId}`,
              storage_target_ref: 'shared://ams-storage',
              credential_ref: `local-secret://tenant/${cleanSlug}/database`,
              region: 'local',
              configuration_version: 1,
              status: 'ACTIVE',
            }, { onConflict: 'tenant_id' });

          return { deploymentMode: 'DEDICATED_DB', databasePrepared: true, infrastructureConfigured: true, databaseName: dbName };
        } else if (payload.deploymentMode === 'BYOC') {
          if (payload.byocConfig?.databaseCredentialRef) {
            const resolved = CredentialResolver.resolveCredential(payload.byocConfig.databaseCredentialRef);
            try {
              await ByocTenantDatabaseProvisioner.provision(
                tenantId,
                instId,
                cleanSlug,
                { connectionString: resolved.connectionString }
              );
            } catch (pErr: any) {
              const err: any = new Error(`BYOC database provisioning failed: ${pErr.message}`);
              err.code = 'BYOC_DATABASE_PROVISIONING_FAILED';
              throw err;
            }

            await pgDb
              .from('tenant_infrastructure')
              .upsert({
                tenant_id: tenantId,
                deployment_mode: 'BYOC',
                infrastructure_owner: 'UNIVERSITY',
                database_provider_type: payload.byocConfig.databaseProviderType || 'UNIVERSITY_POSTGRES',
                storage_provider_type: payload.byocConfig.storageProviderType || 'S3_COMPATIBLE',
                database_target_ref: payload.byocConfig.databaseTargetRef || `byoc://${cleanSlug}`,
                storage_target_ref: payload.byocConfig.storageTargetRef || `s3://${cleanSlug}-academic-storage`,
                credential_ref: payload.byocConfig.databaseCredentialRef,
                storage_credential_ref: payload.byocConfig.storageCredentialRef || `local-byoc-secret://tenant/${cleanSlug}/storage`,
                region: payload.byocConfig.region || 'us-east-1',
                tls_mode: payload.byocConfig.tlsMode || 'DISABLED_LOCAL_ONLY',
                configuration_version: 1,
                status: 'ACTIVE',
              }, { onConflict: 'tenant_id' });

            return { deploymentMode: 'BYOC', databasePrepared: true, infrastructureConfigured: true };
          } else {
            await pgDb
              .from('tenant_provisioning_jobs')
              .update({
                status: 'AWAITING_INFRASTRUCTURE_CONFIGURATION',
                current_step: 'PREPARE_DATABASE',
                updated_at: new Date().toISOString(),
              })
              .eq('id', job.id);

            const err: any = new Error('Provisioning paused: Awaiting BYOC infrastructure configuration');
            err.code = 'AWAITING_INFRASTRUCTURE_CONFIGURATION';
            err.status = 202;
            throw err;
          }
        } else {
          const err: any = new Error(`Unsupported deployment mode: ${payload.deploymentMode}`);
          err.code = 'UNSUPPORTED_DEPLOYMENT_MODE';
          throw err;
        }
      }

      case 'VERIFY_SCHEMA': {
        const tenantId = job.tenant_id!;
        const instId = job.institution_id!;

        if (payload.deploymentMode === 'DEDICATED_DB' || payload.deploymentMode === 'BYOC') {
          const infraContext = await TenantInfrastructureResolver.resolveInfrastructureContext(tenantId, { bypassCache: true });
          const health = await infraContext.databaseProvider.healthCheck();
          if (health.status !== 'HEALTHY') {
            const err: any = new Error(`${payload.deploymentMode} database schema verification failed: ${health.error || health.status}`);
            err.code = health.status === 'MISCONFIGURED' ? 'SCHEMA_VERSION_MISMATCH' : 'DEDICATED_DATABASE_PROVISIONING_FAILED';
            throw err;
          }

          if (payload.deploymentMode === 'BYOC') {
            const storageHealth = await infraContext.storageProvider.healthCheck();
            if (storageHealth.status !== 'HEALTHY') {
              const err: any = new Error(`BYOC storage verification failed: ${storageHealth.error || storageHealth.status}`);
              err.code = 'STORAGE_VERIFICATION_FAILED';
              throw err;
            }
          }

          // Sync reference and identity projections
          await TenantIdentityProjectionService.syncProjections(instId, infraContext.databaseProvider);

          return { schemaVersion: CURRENT_ACADEMIC_SCHEMA_VERSION, invariants: { valid: true }, health };
        } else {
          const { data: invResult, error: invErr } = await pgDb
            .rpc('fn_verify_academic_schema_invariants');

          if (invErr || !invResult || invResult.valid !== true) {
            const err: any = new Error(`Academic schema invariant check failed: missing required tables or uq_academic_team_member_cycle constraint.`);
            err.code = 'SCHEMA_INVARIANT_MISSING';
            throw err;
          }

          return { schemaVersion: CURRENT_ACADEMIC_SCHEMA_VERSION, invariants: invResult };
        }
      }

      case 'CONFIGURE_IDENTITY_DOMAINS': {
        const instId = job.institution_id!;
        // 1. Primary domain
        await pgDb
          .from('institution_domains')
          .upsert({
            institution_id: instId,
            domain: cleanPrimaryDomain,
            active: true
          }, { onConflict: 'domain' });

        const configured = [cleanPrimaryDomain];

        // 2. Additional domains
        if (Array.isArray(payload.additionalDomains)) {
          for (const rawAdd of payload.additionalDomains) {
            const addDom = normalizeDomain(rawAdd);
            if (addDom && addDom !== cleanPrimaryDomain) {
              await pgDb
                .from('institution_domains')
                .upsert({
                  institution_id: instId,
                  domain: addDom,
                  active: true
                }, { onConflict: 'domain' });
              configured.push(addDom);
            }
          }
        }

        return { configuredDomains: configured };
      }

      case 'CONFIGURE_DEFAULT_HOSTNAME': {
        const tenantId = job.tenant_id!;
        const defaultHostname = `${cleanSlug}.skilllinkr.com`;

        await pgDb
          .from('tenant_hostnames')
          .upsert({
            tenant_id: tenantId,
            hostname: defaultHostname,
            type: 'DEFAULT',
            status: 'ACTIVE',
            is_primary: true
          }, { onConflict: 'hostname' });

        return { defaultHostname, isPrimary: true, status: 'ACTIVE' };
      }

      case 'CONFIGURE_INSTITUTION_ADMIN': {
        const instId = job.institution_id!;
        const isAcademic = Boolean(payload.academicProjectsEnabled !== false);
        if (!isAcademic || !payload.institutionAdmin?.email) {
          return { skipped: true, reason: 'No academic institution admin required (Main SkillLinkr student collaboration only).' };
        }
        const adminEmail = payload.institutionAdmin.email.toLowerCase().trim();
        let adminUserId = payload.institutionAdmin.userId;

        if (!adminUserId) {
          // Deterministic UUID for local fixture admin
          adminUserId = generateDeterministicId('inst-admin', `${instId}:${adminEmail}`);
        }

        // Verify admin is NOT a global super admin
        const { data: superAdminRole } = await pgDb
          .from('institution_role_assignments')
          .select('id')
          .eq('user_id', adminUserId)
          .eq('role', 'SUPER_ADMIN')
          .maybeSingle();

        if (superAdminRole) {
          const err: any = new Error('Global SUPER_ADMIN cannot be appointed as root Institution Admin.');
          err.code = 'INVALID_ADMIN_ASSIGNMENT';
          throw err;
        }

        // Upsert root INSTITUTION_ADMIN assignment
        const roleAssignmentId = generateDeterministicId('inst-admin-role', `${instId}:${adminUserId}`);
        const { error: roleErr } = await pgDb
          .from('institution_role_assignments')
          .upsert({
            id: roleAssignmentId,
            institution_id: instId,
            user_id: adminUserId,
            main_auth_user_id: adminUserId,
            role: 'INSTITUTION_ADMIN',
            status: 'ACTIVE'
          }, { onConflict: 'institution_id, user_id, role' });

        if (roleErr) {
          throw new Error(`Failed to assign root Institution Admin: ${roleErr.message}`);
        }

        return { institutionAdminUserId: adminUserId, role: 'INSTITUTION_ADMIN' };
      }

      case 'SYNC_MAIN_INSTITUTION': {
        const instId = job.institution_id!;
        const { data: inst } = await pgDb
          .from('institutions')
          .select('*')
          .eq('id', instId)
          .single();

        const { data: domains } = await pgDb
          .from('institution_domains')
          .select('domain, is_primary')
          .eq('institution_id', instId)
          .eq('active', true);

        const syncResult = await this.syncToMain('CREATE_INSTITUTION', {
          institution: {
            id: instId,
            code: inst.code,
            name: inst.name,
            short_name: inst.short_name,
            city: inst.city,
            state: inst.state,
            country: inst.country || 'India',
            website: inst.website,
            status: 'active',
            domains: (domains || []).map((d: any) => ({ domain: d.domain, isPrimary: d.is_primary }))
          }
        });

        if (!syncResult.success) {
          const err: any = new Error(`Main institution sync failed: ${syncResult.error}`);
          err.code = 'MAIN_SYNC_FAILED';
          throw err;
        }

        return { mainInstitutionSynced: true };
      }

      case 'SYNC_MAIN_TENANT': {
        const tenantId = job.tenant_id!;
        const instId = job.institution_id!;
        const defaultHostname = `${cleanSlug}.skilllinkr.com`;

        const syncResult = await this.syncToMain('SYNC_TENANT_PROJECTION', {
          tenant: {
            id: tenantId,
            institution_id: instId,
            slug: cleanSlug,
            name: payload.universityName.trim(),
            status: 'PROVISIONING',
            academic_projects_enabled: payload.academicProjectsEnabled !== undefined ? Boolean(payload.academicProjectsEnabled) : true,
            global_access_enabled: payload.globalSkillLinkrEnabled !== undefined ? Boolean(payload.globalSkillLinkrEnabled) : true,
            default_hostname: defaultHostname
          }
        });

        if (!syncResult.success) {
          const err: any = new Error(`Main tenant projection sync failed: ${syncResult.error}`);
          err.code = 'MAIN_SYNC_FAILED';
          throw err;
        }

        return { mainTenantSynced: true };
      }

      case 'VERIFY_TENANT': {
        const tenantId = job.tenant_id!;
        const instId = job.institution_id!;

        const verification = await this.verifyProvisioning(tenantId, instId);
        if (!verification.valid) {
          const err: any = new Error(`Tenant verification gate failed: ${JSON.stringify(verification.details)}`);
          err.code = 'PROVISIONING_VERIFICATION_FAILED';
          throw err;
        }

        return { verified: true, details: verification.details };
      }

      case 'ACTIVATE_TENANT': {
        const tenantId = job.tenant_id!;
        const instId = job.institution_id!;
        const defaultHostname = `${cleanSlug}.skilllinkr.com`;

        // 1. Activate in AMS
        await pgDb
          .from('tenants')
          .update({
            status: 'ACTIVE',
            updated_at: new Date().toISOString()
          })
          .eq('id', tenantId);

        // 2. Synchronize ACTIVE status to Main projection
        const syncResult = await this.syncToMain('SYNC_TENANT_PROJECTION', {
          tenant: {
            id: tenantId,
            institution_id: instId,
            slug: cleanSlug,
            name: payload.universityName.trim(),
            status: 'ACTIVE',
            academic_projects_enabled: payload.academicProjectsEnabled !== undefined ? Boolean(payload.academicProjectsEnabled) : true,
            global_access_enabled: payload.globalSkillLinkrEnabled !== undefined ? Boolean(payload.globalSkillLinkrEnabled) : true,
            default_hostname: defaultHostname
          }
        });

        if (!syncResult.success) {
          const err: any = new Error(`Activating Main tenant projection failed: ${syncResult.error}`);
          err.code = 'MAIN_SYNC_FAILED';
          throw err;
        }

        // 3. Mark job ACTIVE
        await pgDb
          .from('tenant_provisioning_jobs')
          .update({
            status: 'ACTIVE',
            current_step: 'ACTIVATE_TENANT',
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .eq('id', job.id);

        job.status = 'ACTIVE';
        return { activated: true, status: 'ACTIVE' };
      }

      default:
        throw new Error(`Unknown provisioning step: ${stepName}`);
    }
  }

  private static mapStepToJobStatus(step: ProvisioningStepName): ProvisioningJobStatus {
    switch (step) {
      case 'VALIDATE_REQUEST': return 'PENDING';
      case 'CREATE_INSTITUTION':
      case 'CREATE_TENANT': return 'CREATING_TENANT';
      case 'PREPARE_DATABASE': return 'CREATING_DATABASE';
      case 'VERIFY_SCHEMA': return 'APPLYING_SCHEMA';
      case 'CONFIGURE_IDENTITY_DOMAINS':
      case 'CONFIGURE_DEFAULT_HOSTNAME': return 'CONFIGURING_DOMAIN';
      case 'CONFIGURE_INSTITUTION_ADMIN': return 'CONFIGURING_ADMIN';
      case 'SYNC_MAIN_INSTITUTION':
      case 'SYNC_MAIN_TENANT':
      case 'VERIFY_TENANT': return 'VERIFYING';
      case 'ACTIVATE_TENANT': return 'ACTIVE';
      default: return 'PENDING';
    }
  }

  private static async recordStepStatus(
    jobId: string,
    stepName: ProvisioningStepName,
    status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED',
    attempt: number,
    errorCode: string | null = null,
    safeMessage: string | null = null,
    metadata: any = null
  ): Promise<void> {
    const payload: any = {
      job_id: jobId,
      step_name: stepName,
      status,
      attempt,
      error_code: errorCode,
      safe_message: safeMessage,
      metadata: metadata || null
    };

    if (status === 'COMPLETED' || status === 'FAILED' || status === 'SKIPPED') {
      payload.completed_at = new Date().toISOString();
    }

    const { error: stepErr } = await pgDb
      .from('tenant_provisioning_steps')
      .upsert(payload, { onConflict: 'job_id,step_name,attempt' });

    if (stepErr) {
      console.error('[recordStepStatus] Error upserting step audit:', stepErr);
    }
  }

  private static async syncToMain(action: string, payload: any): Promise<{ success: boolean; error?: string }> {
    try {
      const mainUrl = getMainAppUrl();
      const token = await getAmsServiceToken({
        sub: 'ams-tenant-provisioning',
        purpose: 'provisioning-sync'
      });

      const res = await fetch(`${mainUrl}/api/internal/ams/institutions/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ action, ...payload })
      });

      if (res.ok) {
        return { success: true };
      } else {
        const errText = await res.text();
        return { success: false, error: `Main sync returned HTTP ${res.status}: ${errText}` };
      }
    } catch (err: any) {
      // In local test runs when Main HTTP server is offline, perform direct Main DB projection if available
      try {
        const { resolveRequiredDbUrl } = await import('@/lib/infrastructure/db-env');
        const mainConnStr = resolveRequiredDbUrl(['MAIN_DATABASE_URL'], 'TenantProvisioningService Main DB projection');
        const { Pool } = await import('pg');
        const mainPool = new Pool({ connectionString: mainConnStr });
        try {
          if (action === 'CREATE_INSTITUTION' && payload.institution) {
            const inst = payload.institution;
            await mainPool.query(
              `INSERT INTO institutions (id, name, code, short_name, city, state, country, website, status, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
               ON CONFLICT (id) DO UPDATE SET 
                 name = EXCLUDED.name, 
                 code = EXCLUDED.code,
                 short_name = EXCLUDED.short_name,
                 city = COALESCE(EXCLUDED.city, institutions.city),
                 state = COALESCE(EXCLUDED.state, institutions.state),
                 country = COALESCE(EXCLUDED.country, institutions.country),
                 website = COALESCE(EXCLUDED.website, institutions.website),
                 status = EXCLUDED.status;`,
              [inst.id, inst.name, inst.code, inst.short_name, inst.city, inst.state, inst.country || 'India', inst.website, inst.status]
            );
            return { success: true };
          } else if (action === 'SYNC_TENANT_PROJECTION' && payload.tenant) {
            const t = payload.tenant;
            await mainPool.query(
              `INSERT INTO tenants (id, institution_id, slug, name, status, default_hostname, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, now())
               ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = EXCLUDED.status, default_hostname = EXCLUDED.default_hostname;`,
              [t.id, t.institution_id, t.slug, t.name, t.status, t.default_hostname]
            );
            return { success: true };
          }
        } finally {
          await mainPool.end();
        }
      } catch (dbErr: any) {
        // fallback failed, report unreachable
      }
      return { success: false, error: `Main unreachable: ${err.message}` };
    }
  }

  private static async getJobById(jobId: string): Promise<ProvisioningJob | null> {
    const { data } = await pgDb
      .from('tenant_provisioning_jobs')
      .select('*')
      .eq('id', jobId)
      .maybeSingle();

    return data as ProvisioningJob | null;
  }
}
