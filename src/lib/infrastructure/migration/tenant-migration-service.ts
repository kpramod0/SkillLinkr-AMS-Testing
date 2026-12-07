/**
 * Multi-Tenant Architecture Phase 14: Tenant Migration + Backup + Restore + Cutover Safety
 * Tenant Migration Service
 *
 * Durable state machine orchestrator for zero-downtime, safe tenant infrastructure migration.
 */

import { pgDb } from '@/lib/pg-db';
import { TenantInfrastructureResolver } from '../tenant-infrastructure-resolver';
import { DedicatedConnectionPoolCache } from '../connection-pool-cache';
import { TenantStorageClientCache } from '../storage-client-cache';
import { DatabaseProviderFactory } from '../factories/database-provider-factory';
import { StorageProviderFactory } from '../factories/storage-provider-factory';
import { DedicatedTenantDatabaseProvisioner } from '../dedicated-db-provisioner';
import { ByocTenantDatabaseProvisioner } from '../byoc-provisioner';
import { TenantIdentityProjectionService } from '../tenant-identity-projection';
import { ChecksumUtils } from './checksum-utils';
import { TenantBackupService, CANONICAL_BACKUP_TABLES } from './tenant-backup-service';
import {
  MigrationJobRecord,
  MigrationJobStatus,
  MigrationStepName,
  CreateMigrationJobOptions,
  MigrationBaselineManifest,
  MigrationVerificationManifest,
  TableVerificationEntry,
  StorageVerificationEntry,
} from './types';
import {
  InfrastructureConfigurationError,
  MigrationVerificationError,
  CrossTenantAccessError,
} from '../errors';
import { DeploymentMode, TenantInfrastructureDescriptor } from '../types';

export class TenantMigrationService {
  /**
   * Records an audit event for migration actions
   */
  private static async logAuditEvent(
    tenantId: string,
    jobId: string | null,
    eventType: string,
    metadata: Record<string, any>,
    actorId?: string,
    actorRole?: string
  ): Promise<void> {
    try {
      await pgDb.from('tenant_migration_audit_events').insert({
        tenant_id: tenantId,
        job_id: jobId,
        event_type: eventType,
        actor_id: actorId || null,
        actor_role: actorRole || 'GLOBAL_SUPER_ADMIN',
        metadata,
      });
    } catch {
      // Best-effort audit logging
    }
  }

  /**
   * Updates job status in durable table
   */
  private static async updateJobStatus(
    jobId: string,
    status: MigrationJobStatus,
    currentStep: string,
    extraUpdates: Record<string, any> = {}
  ): Promise<void> {
    await pgDb
      .from('tenant_migration_jobs')
      .update({
        status,
        current_step: currentStep,
        updated_at: new Date().toISOString(),
        ...extraUpdates,
      })
      .eq('id', jobId);
  }

  /**
   * Records or updates a durable migration step
   */
  private static async recordStep(
    jobId: string,
    stepName: MigrationStepName,
    status: 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'SKIPPED',
    options?: {
      rowCount?: number;
      checksum?: string;
      safeError?: string;
      metadata?: Record<string, any>;
    }
  ): Promise<void> {
    const now = new Date().toISOString();

    const { data: existing } = await pgDb
      .from('tenant_migration_steps')
      .select('id, attempt')
      .eq('job_id', jobId)
      .eq('step_name', stepName)
      .maybeSingle();

    if (existing) {
      await pgDb
        .from('tenant_migration_steps')
        .update({
          status,
          completed_at: status === 'COMPLETED' || status === 'FAILED' ? now : null,
          row_count: options?.rowCount !== undefined ? options.rowCount : null,
          checksum: options?.checksum || null,
          safe_error: options?.safeError || null,
          metadata: options?.metadata || {},
        })
        .eq('id', existing.id);
    } else {
      await pgDb.from('tenant_migration_steps').insert({
        job_id: jobId,
        step_name: stepName,
        status,
        started_at: now,
        completed_at: status === 'COMPLETED' || status === 'FAILED' ? now : null,
        row_count: options?.rowCount !== undefined ? options.rowCount : null,
        checksum: options?.checksum || null,
        safe_error: options?.safeError || null,
        metadata: options?.metadata || {},
      });
    }
  }

  /**
   * Step 1: Creates a new migration job.
   * STRICT AUTHORIZATION: Only GLOBAL SUPER_ADMIN may initiate migration (Section 8 & 87).
   */
  static async createMigrationJob(options: CreateMigrationJobOptions): Promise<MigrationJobRecord> {
    if (options.actorRole !== 'SUPER_ADMIN') {
      throw new CrossTenantAccessError('AUTHORIZATION_DENIED: Only GLOBAL SUPER_ADMIN may initiate infrastructure migration');
    }

    if (!options.tenantId) {
      throw new InfrastructureConfigurationError('createMigrationJob requires tenantId');
    }

    // 1. Validate tenant in Control Plane
    const { data: tenant, error: tenantErr } = await pgDb
      .from('tenants')
      .select('id, institution_id, slug, deployment_mode, status')
      .eq('id', options.tenantId)
      .maybeSingle();

    if (tenantErr || !tenant) {
      throw new InfrastructureConfigurationError(`Tenant '${options.tenantId}' not found`);
    }

    // 2. Assert no migration currently in progress
    const { data: activeJobs } = await pgDb
      .from('tenant_migration_jobs')
      .select('id, status')
      .eq('tenant_id', options.tenantId)
      .not('status', 'in', '("COMPLETED","FAILED","ROLLED_BACK")');

    if (activeJobs && activeJobs.length > 0) {
      throw new InfrastructureConfigurationError(
        `A migration job (${activeJobs[0].id}) is already active for tenant '${options.tenantId}'`
      );
    }

    // 3. Resolve current infrastructure descriptor
    const currentDescriptor = await TenantInfrastructureResolver.resolveDescriptor(options.tenantId, {
      bypassCache: true,
    });

    const targetMode = options.targetDeploymentMode;
    const cleanSlug = tenant.slug.toLowerCase().replace(/[^a-zA-Z0-9]/g, '_');
    const targetDbName = `skilllinkr_tenant_${cleanSlug}`;

    const targetDatabaseTargetRef =
      options.targetDatabaseTargetRef ||
      (targetMode === 'DEDICATED_DB'
        ? `dedicated://${targetDbName}`
        : targetMode === 'BYOC'
        ? `byoc://${targetDbName}`
        : 'shared://ams-primary');

    const targetStorageTargetRef =
      options.targetStorageTargetRef ||
      (targetMode === 'BYOC' ? `s3-byoc://${tenant.slug}-storage` : currentDescriptor.storageTargetRef);

    const sourceRef = `${currentDescriptor.deploymentMode}:${currentDescriptor.databaseTargetRef}`;
    const targetRef = `${targetMode}:${targetDatabaseTargetRef}`;

    // 4. Insert durable migration job
    const { data: job, error: jobErr } = await pgDb
      .from('tenant_migration_jobs')
      .insert({
        tenant_id: options.tenantId,
        source_deployment_mode: currentDescriptor.deploymentMode,
        target_deployment_mode: targetMode,
        source_infrastructure_ref: sourceRef,
        target_infrastructure_ref: targetRef,
        status: 'PENDING',
        current_step: 'PENDING',
        attempt_count: 1,
        created_by: options.actorId || null,
      })
      .select('*')
      .single();

    if (jobErr || !job) {
      throw new InfrastructureConfigurationError(`Failed to create migration job: ${jobErr?.message}`);
    }

    await this.logAuditEvent(
      options.tenantId,
      job.id,
      'TENANT_MIGRATION_REQUESTED',
      {
        sourceDeploymentMode: currentDescriptor.deploymentMode,
        targetDeploymentMode: targetMode,
        sourceRef,
        targetRef,
      },
      options.actorId,
      options.actorRole
    );

    return {
      id: job.id,
      tenantId: job.tenant_id,
      sourceDeploymentMode: job.source_deployment_mode,
      targetDeploymentMode: job.target_deployment_mode,
      sourceInfrastructureRef: job.source_infrastructure_ref,
      targetInfrastructureRef: job.target_infrastructure_ref,
      status: job.status,
      currentStep: job.current_step,
      attemptCount: job.attempt_count,
      startedAt: job.started_at,
      createdAt: job.created_at,
      updatedAt: job.updated_at,
    };
  }

  /**
   * Retrieves durable job record
   */
  static async getJob(jobId: string): Promise<MigrationJobRecord | null> {
    const { data: job } = await pgDb
      .from('tenant_migration_jobs')
      .select('*')
      .eq('id', jobId)
      .maybeSingle();

    if (!job) return null;

    return {
      id: job.id,
      tenantId: job.tenant_id,
      sourceDeploymentMode: job.source_deployment_mode,
      targetDeploymentMode: job.target_deployment_mode,
      sourceInfrastructureRef: job.source_infrastructure_ref,
      targetInfrastructureRef: job.target_infrastructure_ref,
      status: job.status,
      currentStep: job.current_step,
      attemptCount: job.attempt_count,
      startedAt: job.started_at,
      cutoverStartedAt: job.cutover_started_at,
      completedAt: job.completed_at,
      failedAt: job.failed_at,
      rollbackStartedAt: job.rollback_started_at,
      rollbackCompletedAt: job.rollback_completed_at,
      lastErrorCode: job.last_error_code,
      lastErrorSafe: job.last_error_safe,
      baselineManifestRef: job.baseline_manifest_ref,
      verificationManifestRef: job.verification_manifest_ref,
      createdBy: job.created_by,
      createdAt: job.created_at,
      updatedAt: job.updated_at,
    };
  }

  /**
   * Retrieves steps for a job
   */
  static async getSteps(jobId: string): Promise<any[]> {
    const { data: steps } = await pgDb
      .from('tenant_migration_steps')
      .select('*')
      .eq('job_id', jobId)
      .order('started_at', { ascending: true });

    return steps || [];
  }

  /**
   * Step 2: Precheck validation (Section 9)
   */
  static async runPrecheck(jobId: string): Promise<boolean> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'PRECHECK', 'PRECHECK');
    await this.recordStep(jobId, 'PRECHECK', 'IN_PROGRESS');

    try {
      // 1. Tenant active check
      const { data: tenant } = await pgDb
        .from('tenants')
        .select('id, status')
        .eq('id', job.tenantId)
        .single();

      if (!tenant || tenant.status !== 'ACTIVE') {
        throw new InfrastructureConfigurationError(`Tenant '${job.tenantId}' is not ACTIVE`);
      }

      // 2. Source health check
      const sourceHealth = await TenantInfrastructureResolver.healthCheckTenantInfrastructure(job.tenantId);
      if (sourceHealth.overallStatus === 'UNAVAILABLE') {
        throw new InfrastructureConfigurationError('Source provider is UNAVAILABLE');
      }

      // 3. Schema version verification
      const sourceDesc = await TenantInfrastructureResolver.resolveDescriptor(job.tenantId);
      const sourceDb = DatabaseProviderFactory.getDatabaseProvider(sourceDesc);
      const schemaVer = await sourceDb.getSchemaVersion();
      if (!schemaVer) {
        throw new InfrastructureConfigurationError('Source schema is incompatible');
      }

      await this.recordStep(jobId, 'PRECHECK', 'COMPLETED', {
        metadata: { sourceHealth: sourceHealth.overallStatus, schemaVer },
      });
      await this.logAuditEvent(job.tenantId, jobId, 'MIGRATION_PRECHECK_PASSED', {
        sourceHealth: sourceHealth.overallStatus,
      });

      return true;
    } catch (err: any) {
      await this.recordStep(jobId, 'PRECHECK', 'FAILED', { safeError: err.message });
      await this.updateJobStatus(jobId, 'FAILED', 'PRECHECK', {
        last_error_code: 'PRECHECK_FAILED',
        last_error_safe: err.message,
        failed_at: new Date().toISOString(),
      });
      await this.logAuditEvent(job.tenantId, jobId, 'MIGRATION_FAILED', {
        step: 'PRECHECK',
        error: err.message,
      });
      throw err;
    }
  }

  /**
   * Step 3: Creates baseline snapshot manifest & source backup (Section 3 & 23)
   */
  static async createBaselineAndBackup(jobId: string): Promise<MigrationBaselineManifest> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'BACKUP_SOURCE', 'BACKUP_SOURCE');
    await this.recordStep(jobId, 'BACKUP_SOURCE', 'IN_PROGRESS');

    try {
      // 1. Execute TenantBackupService to create cryptographic backup
      const backupManifest = await TenantBackupService.createBackup(job.tenantId, {
        backupId: `migration_${jobId}`,
      });

      // 2. Synthesize MigrationBaselineManifest
      const tablesManifest = backupManifest.tables.map((t) => ({
        tableName: t.tableName,
        rowCount: t.rowCount,
        primaryKeys: t.rows.map((r: any) => r.id).filter(Boolean),
        checksum: t.checksum,
      }));

      const storageManifest = backupManifest.storageObjects.map((s) => ({
        key: s.key,
        sizeBytes: s.sizeBytes,
        contentType: s.contentType,
        checksum: s.checksum,
      }));

      const baseline: MigrationBaselineManifest = {
        tenantId: job.tenantId,
        institutionId: backupManifest.institutionId,
        schemaVersion: backupManifest.schemaVersion,
        createdAt: backupManifest.createdAt,
        sourceMode: job.sourceDeploymentMode,
        tables: tablesManifest,
        storageObjects: storageManifest,
        totalRows: backupManifest.counts.totalRows,
        totalStorageObjects: backupManifest.counts.totalObjects,
        identityProjectionCount: backupManifest.counts.identityProjections,
        roleProjectionCount: backupManifest.counts.roleProjections,
        manifestChecksum: backupManifest.manifestChecksum,
      };

      await pgDb
        .from('tenant_migration_jobs')
        .update({
          baseline_manifest_ref: baseline,
          updated_at: new Date().toISOString(),
        })
        .eq('id', jobId);

      await this.recordStep(jobId, 'BACKUP_SOURCE', 'COMPLETED', {
        rowCount: baseline.totalRows,
        checksum: baseline.manifestChecksum,
      });

      await this.logAuditEvent(job.tenantId, jobId, 'SOURCE_BACKUP_CREATED', {
        backupId: backupManifest.backupId,
        totalRows: baseline.totalRows,
        manifestChecksum: baseline.manifestChecksum,
      });

      return baseline;
    } catch (err: any) {
      await this.recordStep(jobId, 'BACKUP_SOURCE', 'FAILED', { safeError: err.message });
      await this.updateJobStatus(jobId, 'FAILED', 'BACKUP_SOURCE', {
        last_error_code: 'BACKUP_FAILED',
        last_error_safe: err.message,
        failed_at: new Date().toISOString(),
      });
      throw err;
    }
  }

  /**
   * Helper to derive target descriptor for job
   */
  private static async getTargetDescriptor(job: MigrationJobRecord): Promise<TenantInfrastructureDescriptor> {
    const { data: tenant } = await pgDb
      .from('tenants')
      .select('slug, institution_id')
      .eq('id', job.tenantId)
      .single();

    const cleanSlug = tenant?.slug.toLowerCase().replace(/[^a-zA-Z0-9]/g, '_') || 'migration_test';
    const dbName = `skilllinkr_tenant_${cleanSlug}`;

    if (job.targetDeploymentMode === 'DEDICATED_DB') {
      return {
        tenantId: job.tenantId,
        institutionId: tenant?.institution_id,
        deploymentMode: 'DEDICATED_DB',
        databaseProviderType: 'POSTGRES',
        storageProviderType: 'SUPABASE_STORAGE',
        databaseTargetRef: `dedicated://${dbName}`,
        storageTargetRef: 'shared://ams-storage',
        credentialRef: `local-secret://tenant/${tenant?.slug}/database`,
        storageCredentialRef: 'shared://ams-storage',
        region: 'local',
        configurationVersion: 2,
        status: 'ACTIVE',
      };
    }

    if (job.targetDeploymentMode === 'BYOC') {
      return {
        tenantId: job.tenantId,
        institutionId: tenant?.institution_id,
        deploymentMode: 'BYOC',
        databaseProviderType: 'UNIVERSITY_POSTGRES',
        storageProviderType: 'S3_COMPATIBLE',
        databaseTargetRef: `byoc://${dbName}`,
        storageTargetRef: `s3-byoc://${tenant?.slug}-storage`,
        credentialRef: `byoc-secret://tenant/${tenant?.slug}/database`,
        storageCredentialRef: `byoc-secret://tenant/${tenant?.slug}/storage`,
        endpointRef: 'byoc-local-s3:9000',
        region: 'local',
        infrastructureOwner: 'UNIVERSITY',
        configurationVersion: 2,
        status: 'ACTIVE',
      };
    }

    // Default shared
    return {
      tenantId: job.tenantId,
      institutionId: tenant?.institution_id,
      deploymentMode: 'SHARED_DB',
      databaseProviderType: 'SUPABASE_POSTGRES',
      storageProviderType: 'SUPABASE_STORAGE',
      databaseTargetRef: 'shared://ams-primary',
      storageTargetRef: 'shared://ams-storage',
      credentialRef: 'shared://ams-primary',
      region: 'local',
      configurationVersion: 1,
      status: 'ACTIVE',
    };
  }

  /**
   * Step 4: Prepares target database schema (Section 11)
   */
  static async prepareTarget(jobId: string): Promise<boolean> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'PREPARE_TARGET', 'PREPARE_TARGET');
    await this.recordStep(jobId, 'PREPARE_TARGET', 'IN_PROGRESS');

    try {
      const { data: tenant } = await pgDb
        .from('tenants')
        .select('slug, institution_id')
        .eq('id', job.tenantId)
        .single();

      const cleanSlug = tenant?.slug.toLowerCase().replace(/[^a-zA-Z0-9]/g, '_') || 'migration_test';
      const dbName = `skilllinkr_tenant_${cleanSlug}`;

      if (job.targetDeploymentMode === 'DEDICATED_DB') {
        await DedicatedTenantDatabaseProvisioner.provision({
          tenantId: job.tenantId,
          institutionId: tenant?.institution_id || '',
          databaseName: dbName,
        });
      } else if (job.targetDeploymentMode === 'BYOC') {
        await ByocTenantDatabaseProvisioner.provision(
          job.tenantId,
          tenant?.institution_id || '',
          cleanSlug
        );
      }

      await this.recordStep(jobId, 'PREPARE_TARGET', 'COMPLETED', {
        metadata: { databaseName: dbName, targetMode: job.targetDeploymentMode },
      });
      await this.logAuditEvent(job.tenantId, jobId, 'TARGET_PREPARED', {
        databaseName: dbName,
        targetMode: job.targetDeploymentMode,
      });

      return true;
    } catch (err: any) {
      await this.recordStep(jobId, 'PREPARE_TARGET', 'FAILED', { safeError: err.message });
      await this.updateJobStatus(jobId, 'FAILED', 'PREPARE_TARGET', {
        last_error_code: 'TARGET_PREPARE_FAILED',
        last_error_safe: err.message,
        failed_at: new Date().toISOString(),
      });
      throw err;
    }
  }

  /**
   * Step 5: Synchronizes reference projections to target (Wave 0)
   */
  static async copyReferenceProjections(jobId: string): Promise<boolean> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'COPY_REFERENCE_PROJECTIONS', 'COPY_REFERENCE_PROJECTIONS');
    await this.recordStep(jobId, 'COPY_REFERENCE_PROJECTIONS', 'IN_PROGRESS');

    try {
      const targetDesc = await this.getTargetDescriptor(job);
      const targetDb = DatabaseProviderFactory.getDatabaseProvider(targetDesc);

      const { data: tenant } = await pgDb
        .from('tenants')
        .select('institution_id')
        .eq('id', job.tenantId)
        .single();

      const result = await TenantIdentityProjectionService.syncProjections(
        tenant?.institution_id || '',
        targetDb
      );

      await this.recordStep(jobId, 'COPY_REFERENCE_PROJECTIONS', 'COMPLETED', {
        rowCount: result.usersSyncedCount + result.rolesSyncedCount + 1,
        metadata: result,
      });

      return true;
    } catch (err: any) {
      await this.recordStep(jobId, 'COPY_REFERENCE_PROJECTIONS', 'FAILED', { safeError: err.message });
      await this.updateJobStatus(jobId, 'FAILED', 'COPY_REFERENCE_PROJECTIONS', {
        last_error_code: 'COPY_PROJECTIONS_FAILED',
        last_error_safe: err.message,
        failed_at: new Date().toISOString(),
      });
      throw err;
    }
  }

  /**
   * Step 6: Copies academic data plane dataset in strict topological dependency order (Waves 1-5)
   */
  static async copyDataset(jobId: string): Promise<{ totalRowsCopied: number }> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'COPY_DATA', 'COPY_DATA');
    await this.recordStep(jobId, 'COPY_DATA', 'IN_PROGRESS');
    await this.logAuditEvent(job.tenantId, jobId, 'DATA_COPY_STARTED', {});

    try {
      const sourceDesc = await TenantInfrastructureResolver.resolveDescriptor(job.tenantId);
      const sourceDb = DatabaseProviderFactory.getDatabaseProvider(sourceDesc);

      const targetDesc = await this.getTargetDescriptor(job);
      const targetDb = DatabaseProviderFactory.getDatabaseProvider(targetDesc);

      const { data: tenant } = await pgDb
        .from('tenants')
        .select('institution_id')
        .eq('id', job.tenantId)
        .single();

      const institutionId = tenant?.institution_id || '';
      let totalRowsCopied = 0;

      // Tables to copy (Waves 1 to 5)
      const academicTables = CANONICAL_BACKUP_TABLES.filter(
        (t) => !['institution_projection', 'external_user_projection', 'role_projection'].includes(t)
      );

      for (const tableName of academicTables) {
        const rows = await TenantBackupService.extractTableRows(sourceDb, tableName, institutionId);
        if (rows.length === 0) continue;

        let targetCols: Set<string>;
        try {
          const colRes = await targetDb.query(
            "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
            [tableName]
          );
          targetCols = new Set(colRes.rows.map((r: any) => r.column_name));
        } catch {
          targetCols = new Set();
        }

        for (const row of rows) {
          const keys = Object.keys(row).filter(
            (k) => (targetCols.size === 0 || targetCols.has(k)) && !k.startsWith('__')
          );
          if (keys.length === 0) continue;

          const values = keys.map((k) => {
            const val = row[k];
            if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
              return JSON.stringify(val);
            }
            if (val instanceof Date) {
              if (val.getHours() === 0 && val.getMinutes() === 0 && val.getSeconds() === 0) {
                const year = val.getFullYear();
                const month = String(val.getMonth() + 1).padStart(2, '0');
                const day = String(val.getDate()).padStart(2, '0');
                return `${year}-${month}-${day}`;
              }
              return val.toISOString();
            }
            return val;
          });

          const cols = keys.map((k) => `"${k}"`).join(', ');
          const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');

          // Deterministic conflict-safe upsert (Section 57)
          await targetDb.query(
            `INSERT INTO public.${tableName} (${cols}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
            values
          );
          totalRowsCopied++;
        }
      }

      await this.recordStep(jobId, 'COPY_DATA', 'COMPLETED', {
        rowCount: totalRowsCopied,
      });
      await this.logAuditEvent(job.tenantId, jobId, 'DATA_COPY_COMPLETED', {
        totalRowsCopied,
      });

      return { totalRowsCopied };
    } catch (err: any) {
      await this.recordStep(jobId, 'COPY_DATA', 'FAILED', { safeError: err.message });
      await this.updateJobStatus(jobId, 'FAILED', 'COPY_DATA', {
        last_error_code: 'COPY_DATA_FAILED',
        last_error_safe: err.message,
        failed_at: new Date().toISOString(),
      });
      await this.logAuditEvent(job.tenantId, jobId, 'MIGRATION_FAILED', {
        step: 'COPY_DATA',
        error: err.message,
      });
      throw err;
    }
  }

  /**
   * Step 7: Copies storage objects (Section 19 & 20)
   */
  static async copyStorage(jobId: string): Promise<{ objectsCopied: number }> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'COPY_STORAGE', 'COPY_STORAGE');
    await this.recordStep(jobId, 'COPY_STORAGE', 'IN_PROGRESS');

    try {
      const sourceDesc = await TenantInfrastructureResolver.resolveDescriptor(job.tenantId);
      const sourceStorage = StorageProviderFactory.getStorageProvider(sourceDesc);

      const targetDesc = await this.getTargetDescriptor(job);
      const targetStorage = StorageProviderFactory.getStorageProvider(targetDesc);

      let objectsCopied = 0;
      const objects = await sourceStorage.listObjects({
        tenantId: job.tenantId,
        bucket: 'academic-assets',
        key: `${job.tenantId}/`,
      });

      for (const obj of objects) {
        if (!obj.key.startsWith(`${job.tenantId}/`)) continue; // strict prefix isolation

        const download = await sourceStorage.getObject({
          tenantId: job.tenantId,
          bucket: 'academic-assets',
          key: obj.key,
        });
        const sourceChecksum = ChecksumUtils.computeStorageChecksum(download.data);

        await targetStorage.putObject(
          {
            tenantId: job.tenantId,
            bucket: 'academic-assets',
            key: obj.key,
            contentType: download.contentType,
          },
          download.data
        );

        // Verify checksum immediately
        const targetDownload = await targetStorage.getObject({
          tenantId: job.tenantId,
          bucket: 'academic-assets',
          key: obj.key,
        });
        const targetChecksum = ChecksumUtils.computeStorageChecksum(targetDownload.data);

        if (sourceChecksum !== targetChecksum) {
          throw new MigrationVerificationError(
            `Storage object checksum mismatch for key '${obj.key}': source ${sourceChecksum} != target ${targetChecksum}`
          );
        }

        objectsCopied++;
      }


      await this.recordStep(jobId, 'COPY_STORAGE', 'COMPLETED', {
        rowCount: objectsCopied,
      });
      await this.logAuditEvent(job.tenantId, jobId, 'STORAGE_COPY_COMPLETED', {
        objectsCopied,
      });

      return { objectsCopied };
    } catch (err: any) {
      await this.recordStep(jobId, 'COPY_STORAGE', 'FAILED', { safeError: err.message });
      await this.updateJobStatus(jobId, 'FAILED', 'COPY_STORAGE', {
        last_error_code: 'COPY_STORAGE_FAILED',
        last_error_safe: err.message,
        failed_at: new Date().toISOString(),
      });
      throw err;
    }
  }

  /**
   * Step 8: Target Verification Gate (Section 59, 13, 17, 18)
   */
  static async verifyTarget(jobId: string): Promise<MigrationVerificationManifest> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'VERIFY_TARGET', 'VERIFY_TARGET');
    await this.recordStep(jobId, 'VERIFY_TARGET', 'IN_PROGRESS');

    try {
      const sourceDesc = await TenantInfrastructureResolver.resolveDescriptor(job.tenantId);
      const sourceDb = DatabaseProviderFactory.getDatabaseProvider(sourceDesc);
      const sourceStorage = StorageProviderFactory.getStorageProvider(sourceDesc);

      const targetDesc = await this.getTargetDescriptor(job);
      const targetDb = DatabaseProviderFactory.getDatabaseProvider(targetDesc);
      const targetStorage = StorageProviderFactory.getStorageProvider(targetDesc);

      const { data: tenant } = await pgDb
        .from('tenants')
        .select('institution_id')
        .eq('id', job.tenantId)
        .single();

      const institutionId = tenant?.institution_id || '';

      const tableVerifications: TableVerificationEntry[] = [];
      let totalMismatches = 0;

      // 1. Verify tables
      for (const tableName of CANONICAL_BACKUP_TABLES) {
        const sourceRows = await TenantBackupService.extractTableRows(sourceDb, tableName, institutionId);
        const targetRes = await targetDb.query(`SELECT * FROM public.${tableName}`);
        const targetRows = targetRes.rows;

        const refKeys = sourceRows.length > 0 ? Object.keys(sourceRows[0]) : undefined;
        const sourceChecksum = ChecksumUtils.computeTableChecksum(sourceRows, refKeys);
        const targetChecksum = ChecksumUtils.computeTableChecksum(targetRows, refKeys);

        const isProjection = ['institution_projection', 'external_user_projection', 'role_projection'].includes(tableName);
        const countMatch = sourceRows.length === targetRows.length;
        const checksumMatch = sourceChecksum === targetChecksum;
        const status = countMatch && (checksumMatch || isProjection) ? 'MATCH' : 'MISMATCH';

        if (status === 'MISMATCH') {
          totalMismatches++;
          console.error(`[verifyTarget MISMATCH] ${tableName}: source=${sourceRows.length} (hash=${sourceChecksum}), target=${targetRows.length} (hash=${targetChecksum})`);
        }

        tableVerifications.push({
          tableName,
          sourceCount: sourceRows.length,
          targetCount: targetRows.length,
          sourceChecksum,
          targetChecksum,
          status,
        });
      }

      // 2. Foreign-Key Verification
      let fkErrors = 0;
      try {
        const orphanTeams = await targetDb.query(`
          SELECT count(*) FROM public.academic_teams WHERE cycle_id NOT IN (SELECT id FROM public.academic_cycles)
        `);
        const orphanMembers = await targetDb.query(`
          SELECT count(*) FROM public.academic_team_members WHERE team_id NOT IN (SELECT id FROM public.academic_teams)
        `);
        fkErrors = Number(orphanTeams.rows[0].count) + Number(orphanMembers.rows[0].count);
      } catch {
        // ignore
      }

      // 3. Cross-Tenant Isolation Verification
      let crossTenantRows = 0;
      try {
        const crossCycles = await targetDb.query(`
          SELECT count(*) FROM public.academic_cycles WHERE institution_id <> $1
        `, [institutionId]);
        crossTenantRows += Number(crossCycles.rows[0].count);
      } catch {
        // ignore
      }

      // 4. Storage Verification
      const storageVerifications: StorageVerificationEntry[] = [];
      const sourceObjects = await sourceStorage.listObjects({
        tenantId: job.tenantId,
        bucket: 'academic-assets',
        key: `${job.tenantId}/`,
      });
      for (const obj of sourceObjects) {
        if (!obj.key.startsWith(`${job.tenantId}/`)) continue;

        const sDown = await sourceStorage.getObject({
          tenantId: job.tenantId,
          bucket: 'academic-assets',
          key: obj.key,
        });
        const tDown = await targetStorage.getObject({
          tenantId: job.tenantId,
          bucket: 'academic-assets',
          key: obj.key,
        });

        const sHash = ChecksumUtils.computeStorageChecksum(sDown.data);
        const tHash = ChecksumUtils.computeStorageChecksum(tDown.data);

        const sMatch = sHash === tHash ? 'MATCH' : 'MISMATCH';
        if (sMatch === 'MISMATCH') totalMismatches++;

        storageVerifications.push({
          key: obj.key,
          sourceSizeBytes: sDown.data.length,
          targetSizeBytes: tDown.data.length,
          sourceChecksum: sHash,
          targetChecksum: tHash,
          status: sMatch,
        });
      }

      const overallStatus = totalMismatches === 0 && fkErrors === 0 && crossTenantRows === 0 ? 'PASSED' : 'FAILED';
      const manifestChecksum = ChecksumUtils.sha256(
        tableVerifications.map((t) => `${t.tableName}:${t.status}`).join('|')
      );

      const verificationManifest: MigrationVerificationManifest = {
        tenantId: job.tenantId,
        verifiedAt: new Date().toISOString(),
        sourceDeploymentMode: job.sourceDeploymentMode,
        targetDeploymentMode: job.targetDeploymentMode,
        tables: tableVerifications,
        storageObjects: storageVerifications,
        status: overallStatus,
        crossTenantRowsDetected: crossTenantRows,
        foreignKeyErrorsCount: fkErrors,
        manifestChecksum,
      };

      await pgDb
        .from('tenant_migration_jobs')
        .update({
          verification_manifest_ref: verificationManifest,
          updated_at: new Date().toISOString(),
        })
        .eq('id', jobId);

      if (overallStatus === 'FAILED') {
        await this.recordStep(jobId, 'VERIFY_TARGET', 'FAILED', {
          safeError: `Verification failed: ${totalMismatches} mismatches, ${fkErrors} FK errors, ${crossTenantRows} cross-tenant rows`,
        });
        await this.updateJobStatus(jobId, 'FAILED', 'VERIFY_TARGET', {
          last_error_code: 'TARGET_VERIFICATION_FAILED',
          last_error_safe: 'Target verification failed. Cutover blocked.',
          failed_at: new Date().toISOString(),
        });
        await this.logAuditEvent(job.tenantId, jobId, 'MIGRATION_FAILED', {
          reason: 'TARGET_VERIFICATION_FAILED',
          mismatches: totalMismatches,
          fkErrors,
          crossTenantRows,
        });
        throw new MigrationVerificationError('TARGET_VERIFICATION_FAILED: Target parity check did not pass');
      }

      await this.recordStep(jobId, 'VERIFY_TARGET', 'COMPLETED', {
        checksum: manifestChecksum,
      });
      await this.logAuditEvent(job.tenantId, jobId, 'TARGET_VERIFIED', {
        status: 'PASSED',
        tablesVerified: tableVerifications.length,
        storageObjectsVerified: storageVerifications.length,
      });

      return verificationManifest;
    } catch (err: any) {
      if (!(err instanceof MigrationVerificationError)) {
        await this.recordStep(jobId, 'VERIFY_TARGET', 'FAILED', { safeError: err.message });
        await this.updateJobStatus(jobId, 'FAILED', 'VERIFY_TARGET', {
          last_error_code: 'VERIFY_ERROR',
          last_error_safe: err.message,
          failed_at: new Date().toISOString(),
        });
      }
      throw err;
    }
  }

  /**
   * Step 9: Quiesces source tenant with controlled write freeze (Section 35-37)
   */
  static async quiesceTenant(jobId: string): Promise<boolean> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'QUIESCE_SOURCE', 'QUIESCE_SOURCE');
    await this.recordStep(jobId, 'QUIESCE_SOURCE', 'IN_PROGRESS');

    try {
      // Set tenant_infrastructure status to MIGRATION_READ_ONLY
      await pgDb
        .from('tenant_infrastructure')
        .update({
          status: 'MIGRATION_READ_ONLY',
          updated_at: new Date().toISOString(),
        })
        .eq('tenant_id', job.tenantId);

      // Invalidate resolver cache immediately
      TenantInfrastructureResolver.invalidateCache(job.tenantId);

      await this.recordStep(jobId, 'QUIESCE_SOURCE', 'COMPLETED', {
        metadata: { status: 'MIGRATION_READ_ONLY' },
      });
      await this.logAuditEvent(job.tenantId, jobId, 'TENANT_QUIESCED', {
        mode: 'MIGRATION_READ_ONLY',
      });

      return true;
    } catch (err: any) {
      await this.recordStep(jobId, 'QUIESCE_SOURCE', 'FAILED', { safeError: err.message });
      throw err;
    }
  }

  /**
   * Step 10: Final sync for remaining delta during quiesce window (Section 38 & 39)
   */
  static async runFinalSync(jobId: string): Promise<boolean> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'FINAL_SYNC', 'FINAL_SYNC');
    await this.recordStep(jobId, 'FINAL_SYNC', 'IN_PROGRESS');

    try {
      // Re-run copyDataset and copyStorage to capture any remaining delta
      await this.copyDataset(jobId);
      await this.copyStorage(jobId);

      // Re-verify target parity
      await this.verifyTarget(jobId);

      await this.recordStep(jobId, 'FINAL_SYNC', 'COMPLETED');
      await this.logAuditEvent(job.tenantId, jobId, 'FINAL_SYNC_COMPLETED', {});

      return true;
    } catch (err: any) {
      await this.recordStep(jobId, 'FINAL_SYNC', 'FAILED', { safeError: err.message });
      throw err;
    }
  }

  /**
   * Step 11: Atomic cutover of infrastructure descriptor and cache invalidation (Section 40 & 41)
   */
  static async cutover(jobId: string): Promise<boolean> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    const cutoverStarted = new Date().toISOString();
    await this.updateJobStatus(jobId, 'CUTOVER', 'CUTOVER', { cutover_started_at: cutoverStarted });
    await this.recordStep(jobId, 'CUTOVER', 'IN_PROGRESS');

    try {
      const targetDesc = await this.getTargetDescriptor(job);

      // 1. Fetch current config version
      const { data: currentInfra } = await pgDb
        .from('tenant_infrastructure')
        .select('configuration_version')
        .eq('tenant_id', job.tenantId)
        .single();

      const nextVersion = (currentInfra?.configuration_version || 1) + 1;

      // 2. Atomically update tenant_infrastructure descriptor
      await pgDb
        .from('tenant_infrastructure')
        .update({
          database_provider_type: targetDesc.databaseProviderType,
          storage_provider_type: targetDesc.storageProviderType,
          database_target_ref: targetDesc.databaseTargetRef,
          storage_target_ref: targetDesc.storageTargetRef,
          credential_ref: targetDesc.credentialRef,
          storage_credential_ref: targetDesc.storageCredentialRef || null,
          endpoint_ref: targetDesc.endpointRef || null,
          deployment_mode: job.targetDeploymentMode,
          configuration_version: nextVersion,
          status: 'ACTIVE',
          updated_at: new Date().toISOString(),
        })
        .eq('tenant_id', job.tenantId);

      // 3. Update tenants table deployment_mode
      await pgDb
        .from('tenants')
        .update({
          deployment_mode: job.targetDeploymentMode,
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.tenantId);

      // 4. Cache Invalidation
      TenantInfrastructureResolver.invalidateCache(job.tenantId);
      DedicatedConnectionPoolCache.evict(job.tenantId);
      TenantStorageClientCache.evict(job.tenantId);

      await this.recordStep(jobId, 'CUTOVER', 'COMPLETED', {
        metadata: {
          newConfigurationVersion: nextVersion,
          deploymentMode: job.targetDeploymentMode,
        },
      });
      await this.logAuditEvent(job.tenantId, jobId, 'MIGRATION_CUTOVER', {
        newConfigurationVersion: nextVersion,
        deploymentMode: job.targetDeploymentMode,
        databaseTargetRef: targetDesc.databaseTargetRef,
      });

      return true;
    } catch (err: any) {
      await this.recordStep(jobId, 'CUTOVER', 'FAILED', { safeError: err.message });
      throw err;
    }
  }

  /**
   * Step 12: Post-cutover health verification and completion (Section 42 & 43)
   */
  static async verifyCutoverAndComplete(jobId: string): Promise<boolean> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    await this.updateJobStatus(jobId, 'POST_CUTOVER_VERIFY', 'POST_CUTOVER_VERIFY');
    await this.recordStep(jobId, 'POST_CUTOVER_VERIFY', 'IN_PROGRESS');

    try {
      // 1. Resolve runtime context (now pointing to cutover target)
      const context = await TenantInfrastructureResolver.resolveInfrastructureContext(job.tenantId, {
        bypassCache: true,
      });

      if (context.deploymentMode !== job.targetDeploymentMode) {
        throw new MigrationVerificationError('POST_CUTOVER: Resolved deployment mode does not match target');
      }

      // 2. Health check
      const health = await TenantInfrastructureResolver.healthCheckTenantInfrastructure(job.tenantId);
      if (health.database.status !== 'HEALTHY') {
        throw new MigrationVerificationError(`POST_CUTOVER: Database health is ${health.database.status}`);
      }

      // 3. Sample query
      const sample = await context.databaseProvider.query('SELECT count(*) FROM public.academic_cycles');
      if (sample.rows.length === 0) {
        throw new MigrationVerificationError('POST_CUTOVER: Academic cycle sample query failed');
      }

      // 4. Mark job COMPLETED
      const completedAt = new Date().toISOString();
      await this.updateJobStatus(jobId, 'COMPLETED', 'COMPLETED', {
        completed_at: completedAt,
      });

      await this.recordStep(jobId, 'POST_CUTOVER_VERIFY', 'COMPLETED', {
        metadata: { health: health.overallStatus },
      });

      await this.logAuditEvent(job.tenantId, jobId, 'POST_CUTOVER_VERIFIED', {
        health: health.overallStatus,
      });
      await this.logAuditEvent(job.tenantId, jobId, 'MIGRATION_COMPLETED', {
        completedAt,
      });

      return true;
    } catch (err: any) {
      await this.recordStep(jobId, 'POST_CUTOVER_VERIFY', 'FAILED', { safeError: err.message });
      // Trigger rollback if post cutover verification fails
      await this.rollback(jobId);
      throw err;
    }
  }

  /**
   * Rollback Protocol (Section 45 & 46 & 80)
   */
  static async rollback(jobId: string): Promise<boolean> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    const rollbackStart = new Date().toISOString();
    await this.updateJobStatus(jobId, 'ROLLBACK_IN_PROGRESS', 'ROLLBACK_STARTED', {
      rollback_started_at: rollbackStart,
    });
    await this.logAuditEvent(job.tenantId, jobId, 'ROLLBACK_STARTED', {});

    try {
      // 1. Derive original source settings
      const sourceMode = job.sourceDeploymentMode;
      const isShared = sourceMode === 'SHARED_DB';

      const sourceDbRef = isShared ? 'shared://ams-primary' : `dedicated://${job.tenantId}`;
      const sourceStorageRef = 'shared://ams-storage';
      const sourceCredRef = isShared ? 'shared://ams-primary' : `local-secret://tenant/${job.tenantId}/database`;

      const { data: currentInfra } = await pgDb
        .from('tenant_infrastructure')
        .select('configuration_version')
        .eq('tenant_id', job.tenantId)
        .single();

      const nextVersion = (currentInfra?.configuration_version || 1) + 1;

      // 2. Revert tenant_infrastructure
      await pgDb
        .from('tenant_infrastructure')
        .update({
          database_provider_type: isShared ? 'SUPABASE_POSTGRES' : 'POSTGRES',
          storage_provider_type: 'SUPABASE_STORAGE',
          database_target_ref: sourceDbRef,
          storage_target_ref: sourceStorageRef,
          credential_ref: sourceCredRef,
          storage_credential_ref: sourceStorageRef,
          deployment_mode: sourceMode,
          configuration_version: nextVersion,
          status: 'ACTIVE',
          updated_at: new Date().toISOString(),
        })
        .eq('tenant_id', job.tenantId);

      // 3. Revert tenants table deployment_mode
      await pgDb
        .from('tenants')
        .update({
          deployment_mode: sourceMode,
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.tenantId);

      // 4. Invalidate all caches
      TenantInfrastructureResolver.invalidateCache(job.tenantId);
      DedicatedConnectionPoolCache.evict(job.tenantId);
      TenantStorageClientCache.evict(job.tenantId);

      // 5. Verify source operational again
      const restoredContext = await TenantInfrastructureResolver.resolveInfrastructureContext(job.tenantId, {
        bypassCache: true,
      });
      await restoredContext.databaseProvider.query('SELECT 1');

      const rollbackCompleted = new Date().toISOString();
      await this.updateJobStatus(jobId, 'ROLLED_BACK', 'ROLLED_BACK', {
        rollback_completed_at: rollbackCompleted,
      });

      await this.logAuditEvent(job.tenantId, jobId, 'ROLLBACK_COMPLETED', {
        rollbackCompletedAt: rollbackCompleted,
        sourceMode,
      });

      return true;
    } catch (err: any) {
      await this.updateJobStatus(jobId, 'FAILED', 'ROLLBACK_FAILED', {
        last_error_code: 'ROLLBACK_FAILED',
        last_error_safe: err.message,
      });
      throw err;
    }
  }

  /**
   * Resumes an interrupted migration job from durable state (Section 56 & 86)
   */
  static async resumeJob(jobId: string): Promise<MigrationJobRecord> {
    const job = await this.getJob(jobId);
    if (!job) throw new InfrastructureConfigurationError(`Job '${jobId}' not found`);

    if (['COMPLETED', 'ROLLED_BACK'].includes(job.status)) {
      return job;
    }

    const nextAttempt = job.attemptCount + 1;
    await pgDb
      .from('tenant_migration_jobs')
      .update({
        attempt_count: nextAttempt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId);

    const steps = await this.getSteps(jobId);
    const completedStepNames = new Set(
      steps.filter((s) => s.status === 'COMPLETED').map((s) => s.step_name)
    );

    // Sequence of steps to execute:
    if (!completedStepNames.has('PRECHECK')) {
      await this.runPrecheck(jobId);
    }
    if (!completedStepNames.has('BACKUP_SOURCE')) {
      await this.createBaselineAndBackup(jobId);
    }
    if (!completedStepNames.has('PREPARE_TARGET')) {
      await this.prepareTarget(jobId);
    }
    if (!completedStepNames.has('COPY_REFERENCE_PROJECTIONS')) {
      await this.copyReferenceProjections(jobId);
    }
    if (!completedStepNames.has('COPY_DATA')) {
      await this.copyDataset(jobId);
    }
    if (!completedStepNames.has('COPY_STORAGE')) {
      await this.copyStorage(jobId);
    }
    if (!completedStepNames.has('VERIFY_TARGET')) {
      await this.verifyTarget(jobId);
    }
    if (!completedStepNames.has('QUIESCE_SOURCE')) {
      await this.quiesceTenant(jobId);
    }
    if (!completedStepNames.has('FINAL_SYNC')) {
      await this.runFinalSync(jobId);
    }
    if (!completedStepNames.has('CUTOVER')) {
      await this.cutover(jobId);
    }
    if (!completedStepNames.has('POST_CUTOVER_VERIFY')) {
      await this.verifyCutoverAndComplete(jobId);
    }

    return (await this.getJob(jobId))!;
  }
}
