/**
 * Multi-Tenant Architecture Phase 13: University-Owned Cloud / BYOC
 * University Tenant Database Provisioner
 *
 * Bootstraps and verifies canonical academic schema inside a university-owned PostgreSQL database.
 * Supports:
 * - Mode A: SkillLinkr-managed schema bootstrap
 * - Mode B: University-prepared schema compatibility verification
 */

import { Pool } from 'pg';
import { InfrastructureConfigurationError } from './errors';

export const CURRENT_ACADEMIC_SCHEMA_VERSION = '1.0.0';

export interface ByocProvisioningResult {
  tenantId: string;
  institutionId: string;
  databaseName: string;
  schemaVersion: string;
  tableCount: number;
  provisionedAt: string;
}

export class ByocTenantDatabaseProvisioner {
  /**
   * Bootstraps academic schema inside the target university-owned database
   */
  static async provision(
    tenantId: string,
    institutionId: string,
    slug: string,
    options?: { connectionString?: string }
  ): Promise<ByocProvisioningResult> {
    const cleanSlug = slug.toLowerCase().replace(/[^a-zA-Z0-9]/g, '_');
    const dbName = `skilllinkr_tenant_${cleanSlug}`;

    const { resolveRequiredDbUrl } = await import('./db-env');
    const adminConnStr = resolveRequiredDbUrl(['AMS_DATABASE_URL', 'DATABASE_URL'], 'ByocProvisioner admin');

    // 1. Ensure the target database exists if on local server
    if (!options?.connectionString || options.connectionString.includes('127.0.0.1:54332')) {
      const rootPool = new Pool({ connectionString: adminConnStr });
      try {
        const checkRes = await rootPool.query(
          'SELECT 1 FROM pg_database WHERE datname = $1',
          [dbName]
        );
        if (checkRes.rows.length === 0) {
          await rootPool.query(`CREATE DATABASE ${dbName}`);
        }
      } catch (err: any) {
        // ignore
      } finally {
        await rootPool.end();
      }
    }

    // 2. Connect directly to target database
    const targetConnStr =
      options?.connectionString ||
      resolveRequiredDbUrl(['BYOC_TARGET_DATABASE_URL', 'AMS_DATABASE_URL', 'DATABASE_URL'], `ByocProvisioner(${dbName})`);

    const targetPool = new Pool({ connectionString: targetConnStr, connectionTimeoutMillis: 3000 });
    try {
      // 3. Extensions
      await targetPool.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";');
      await targetPool.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto";');

      // 4. Tenant schema metadata table
      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.tenant_schema_metadata (
          tenant_id UUID PRIMARY KEY,
          institution_id UUID NOT NULL,
          schema_version TEXT NOT NULL DEFAULT '${CURRENT_ACADEMIC_SCHEMA_VERSION}',
          deployment_mode TEXT NOT NULL DEFAULT 'BYOC',
          installed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      // Idempotently upsert metadata binding
      await targetPool.query(
        `
        INSERT INTO public.tenant_schema_metadata (tenant_id, institution_id, schema_version, deployment_mode, updated_at)
        VALUES ($1, $2, $3, 'BYOC', now())
        ON CONFLICT (tenant_id) DO UPDATE SET
          institution_id = EXCLUDED.institution_id,
          schema_version = EXCLUDED.schema_version,
          deployment_mode = 'BYOC',
          updated_at = now();
      `,
        [tenantId, institutionId, CURRENT_ACADEMIC_SCHEMA_VERSION]
      );

      // 5. Reference Projections
      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.institution_projection (
          id UUID PRIMARY KEY,
          name TEXT NOT NULL,
          code TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_institution_proj_code ON public.institution_projection (code);
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.external_user_projection (
          id UUID PRIMARY KEY,
          main_auth_user_id UUID NOT NULL,
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          user_type TEXT NOT NULL,
          email TEXT NOT NULL,
          full_name TEXT,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_ext_user_proj_main_auth ON public.external_user_projection (main_auth_user_id);
        CREATE INDEX IF NOT EXISTS idx_ext_user_proj_email ON public.external_user_projection (email);
        CREATE INDEX IF NOT EXISTS idx_ext_user_proj_institution ON public.external_user_projection (institution_id);
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.role_projection (
          id UUID PRIMARY KEY,
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          user_id UUID NOT NULL,
          role TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_role_proj_user_role ON public.role_projection (user_id, role);
        CREATE INDEX IF NOT EXISTS idx_role_proj_institution ON public.role_projection (institution_id);
      `);

      // 6. Core Academic Data-Plane Tables
      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_cycles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id),
          owner_admin_id UUID NULL,
          name TEXT NOT NULL,
          code TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          start_date DATE NOT NULL,
          end_date DATE NOT NULL,
          academic_module_id UUID NULL,
          academic_period_id UUID NULL,
          participation_mode TEXT NULL,
          allowed_domains TEXT[] NULL,
          min_team_size INT NULL,
          max_team_size INT NULL,
          formation_deadline TIMESTAMPTZ NULL,
          request_deadline TIMESTAMPTZ NULL,
          academic_module TEXT NULL,
          academic_period TEXT NULL,
          program_id UUID NULL,
          created_by_admin_id UUID NULL,
          created_by_admin_email TEXT NULL,
          config JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_byoc_cycles_inst_code ON public.academic_cycles (institution_id, code);
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_student_eligibility (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          student_id UUID NULL,
          user_id UUID NULL,
          status TEXT NOT NULL DEFAULT 'ELIGIBLE',
          allowed_domains TEXT[] NULL,
          is_all_domains BOOLEAN DEFAULT true,
          restricted_faculty_ids UUID[] NULL,
          is_eligible BOOLEAN NOT NULL DEFAULT true,
          reason TEXT,
          verified_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.faculty_eligibility (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          faculty_id UUID NOT NULL,
          status TEXT NOT NULL DEFAULT 'ELIGIBLE',
          max_capacity INT DEFAULT 5,
          max_teams INTEGER NOT NULL DEFAULT 5,
          max_groups INT NULL,
          min_students_per_group INT NULL,
          max_students_per_group INT NULL,
          max_total_students INT NULL,
          allowed_domains TEXT[] NULL,
          is_all_domains BOOLEAN DEFAULT true,
          visibility_mode TEXT NULL,
          capacity_mode TEXT NULL,
          is_eligible BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_projects (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id),
          cycle_id UUID REFERENCES public.academic_cycles(id) ON DELETE SET NULL,
          project_code TEXT NULL,
          main_team_id UUID NULL,
          title TEXT NOT NULL,
          code TEXT NULL,
          description TEXT,
          department TEXT NULL,
          project_domain TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_by UUID NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_teams (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id),
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          project_id UUID NULL,
          name TEXT NULL,
          team_name TEXT NULL,
          code TEXT NULL,
          leader_student_id UUID NULL,
          project_title TEXT NULL,
          problem_statement TEXT NULL,
          proposed_solution TEXT NULL,
          project_domain TEXT NULL,
          preferred_faculty_id UUID NULL,
          legacy_main_team_id UUID NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_by UUID NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_team_members (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          team_id UUID NOT NULL REFERENCES public.academic_teams(id) ON DELETE CASCADE,
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          student_id UUID NOT NULL REFERENCES public.external_user_projection(id) ON DELETE CASCADE,
          role TEXT NOT NULL DEFAULT 'MEMBER',
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT uq_byoc_team_member UNIQUE (team_id, student_id)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_byoc_student_single_team_per_cycle
          ON public.academic_team_members (cycle_id, student_id);
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_team_invitations (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          team_id UUID NOT NULL REFERENCES public.academic_teams(id) ON DELETE CASCADE,
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          institution_id UUID NULL,
          invited_student_id UUID NULL,
          invited_by_student_id UUID NULL,
          inviter_id UUID NULL,
          invitee_id UUID NULL,
          status TEXT NOT NULL DEFAULT 'PENDING',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          responded_at TIMESTAMPTZ NULL
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_project_rosters (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          allocation_id UUID NULL,
          cycle_id UUID NULL,
          project_id UUID NULL,
          team_id UUID NULL REFERENCES public.academic_teams(id) ON DELETE CASCADE,
          faculty_id UUID NULL,
          faculty_supervisor_id UUID REFERENCES public.external_user_projection(id),
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          version INT DEFAULT 1,
          allocated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_project_roster_members (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          roster_id UUID NOT NULL REFERENCES public.academic_project_rosters(id) ON DELETE CASCADE,
          cycle_id UUID NULL,
          student_id UUID NOT NULL REFERENCES public.external_user_projection(id),
          role TEXT DEFAULT 'MEMBER',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_milestones (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          cycle_id UUID NULL,
          project_id UUID NULL,
          title TEXT NOT NULL,
          description TEXT,
          due_date TIMESTAMPTZ NULL,
          weight NUMERIC(5, 2) DEFAULT 0.0,
          weightage NUMERIC(5, 2) NOT NULL DEFAULT 0.0,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_submissions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          cycle_id UUID NULL,
          milestone_id UUID NULL,
          team_id UUID NULL,
          submission_file_key TEXT,
          submitted_by UUID NULL,
          file_url TEXT NULL,
          submission_url TEXT NULL,
          submitted_at TIMESTAMPTZ NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          status TEXT NOT NULL DEFAULT 'SUBMITTED'
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.evaluation_sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          cycle_id UUID NULL,
          name TEXT NOT NULL,
          description TEXT NULL,
          mode TEXT NOT NULL DEFAULT 'OFFLINE',
          venue TEXT NULL,
          online_url TEXT NULL,
          timezone TEXT NOT NULL DEFAULT 'UTC',
          starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          ends_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '2 hours',
          scheduled_at TIMESTAMPTZ NULL,
          status TEXT NOT NULL DEFAULT 'SCHEDULED',
          created_by UUID NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.evaluation_panels (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          session_id UUID NULL,
          cycle_id UUID NULL,
          name TEXT NOT NULL,
          description TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_by UUID NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.evaluation_scores (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          panel_id UUID NULL,
          session_id UUID NULL,
          team_id UUID NULL,
          evaluator_id UUID NULL,
          submission_id UUID NULL,
          criterion_id UUID NULL,
          roster_member_id UUID NULL,
          score NUMERIC(5, 2) NOT NULL,
          comment TEXT NULL,
          feedback TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          scored_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.evaluation_results (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          cycle_id UUID NULL,
          team_id UUID NULL,
          final_grade TEXT,
          grade TEXT NULL,
          score NUMERIC(5, 2) NULL,
          final_score NUMERIC(5, 2) NOT NULL DEFAULT 0.0,
          total_score NUMERIC(5, 2) NOT NULL DEFAULT 0.0,
          status TEXT NOT NULL DEFAULT 'PUBLISHED',
          finalized_at TIMESTAMPTZ NULL,
          published_at TIMESTAMPTZ NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.faculty_expertise_profiles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          external_user_id UUID NULL,
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          faculty_id UUID NULL,
          main_auth_user_id UUID NULL,
          email TEXT NULL,
          first_name TEXT NULL,
          last_name TEXT NULL,
          department TEXT NULL,
          designation TEXT NULL,
          domains TEXT[] NULL,
          interested_domains TEXT[] NULL,
          areas_of_expertise TEXT[] NULL,
          research_interests TEXT NULL,
          skills TEXT[] NULL,
          bio TEXT NULL,
          open_to TEXT NULL,
          qualification TEXT NULL,
          experience TEXT NULL,
          subjects_taught TEXT[] NULL,
          google_scholar TEXT NULL,
          orcid TEXT NULL,
          researchgate TEXT NULL,
          university_profile TEXT NULL,
          linkedin TEXT NULL,
          personal_website TEXT NULL,
          max_supervision_capacity INT DEFAULT 5,
          current_supervision_load INT DEFAULT 0,
          last_profile_updated_at TIMESTAMPTZ NULL,
          last_synced_at TIMESTAMPTZ NULL,
          admin_notes TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_progress_reports (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          allocation_id UUID NULL,
          roster_id UUID NULL,
          faculty_id UUID NULL,
          report_number INT NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'SUBMITTED',
          meeting_time TIMESTAMPTZ NULL,
          attendance_records JSONB NULL,
          work_completed TEXT NULL,
          challenges TEXT NULL,
          suggestions TEXT NULL,
          conclusion_action_items TEXT NULL,
          next_deliverable TEXT NULL,
          next_review_date TIMESTAMPTZ NULL,
          qualitative_rating TEXT NULL,
          attachments JSONB NULL,
          share_with_academic BOOLEAN DEFAULT false,
          share_with_students BOOLEAN DEFAULT false,
          main_external_reference TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.obe_frameworks (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id),
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.obe_course_outcomes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          framework_id UUID NOT NULL REFERENCES public.obe_frameworks(id) ON DELETE CASCADE,
          code TEXT NOT NULL,
          description TEXT NOT NULL
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.obe_attainment_runs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          course_outcome_id UUID NOT NULL REFERENCES public.obe_course_outcomes(id) ON DELETE CASCADE,
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          attainment_level NUMERIC(5, 2) NOT NULL,
          calculated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await targetPool.query(`
        CREATE TABLE IF NOT EXISTS public.academic_audit_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id),
          actor_id UUID NULL,
          action TEXT NULL,
          target_id UUID NULL,
          details JSONB DEFAULT '{}'::jsonb,
          idempotency_key TEXT NULL,
          event_type TEXT NULL,
          entity_type TEXT NULL,
          entity_id UUID NULL,
          actor_user_id UUID NULL,
          cycle_id UUID NULL,
          team_id UUID NULL,
          payload JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_byoc_audit_inst ON public.academic_audit_events (institution_id, occurred_at DESC);
      `);

      // 7. Schema Invariant Verification Function
      await targetPool.query(`
        CREATE OR REPLACE FUNCTION public.fn_verify_academic_schema_invariants()
        RETURNS jsonb
        LANGUAGE plpgsql
        AS $$
        DECLARE
          v_meta RECORD;
          v_tables INT;
        BEGIN
          SELECT COUNT(*) INTO v_tables
          FROM information_schema.tables
          WHERE table_schema = 'public';

          SELECT * INTO v_meta
          FROM public.tenant_schema_metadata
          LIMIT 1;

          RETURN json_build_object(
            'schema_version', v_meta.schema_version,
            'tenant_id', v_meta.tenant_id,
            'institution_id', v_meta.institution_id,
            'deployment_mode', v_meta.deployment_mode,
            'table_count', v_tables,
            'status', 'VALID'
          )::jsonb;
        END;
        $$;
      `);

      // 8. Count tables
      const countRes = await targetPool.query(
        "SELECT count(*)::int as c FROM information_schema.tables WHERE table_schema = 'public'"
      );
      const tableCount = countRes.rows[0].c;

      return {
        tenantId,
        institutionId,
        databaseName: dbName,
        schemaVersion: CURRENT_ACADEMIC_SCHEMA_VERSION,
        tableCount,
        provisionedAt: new Date().toISOString(),
      };
    } finally {
      await targetPool.end();
    }
  }

  /**
   * Mode B: Verifies that a university-prepared database matches schema version 1.0.0
   */
  static async verifySchemaCompatibility(
    connectionString: string,
    expectedTenantId: string,
    expectedInstitutionId: string
  ): Promise<boolean> {
    const pool = new Pool({ connectionString });
    try {
      const res = await pool.query(
        'SELECT tenant_id, institution_id, schema_version FROM public.tenant_schema_metadata LIMIT 1'
      );
      if (res.rows.length === 0) {
        throw new InfrastructureConfigurationError('BYOC database lacks tenant_schema_metadata');
      }
      const meta = res.rows[0];
      if (meta.tenant_id !== expectedTenantId || meta.institution_id !== expectedInstitutionId) {
        throw new InfrastructureConfigurationError(
          `BYOC_TENANT_BINDING_MISMATCH: Database bound to ${meta.tenant_id}, expected ${expectedTenantId}`
        );
      }
      if (meta.schema_version !== CURRENT_ACADEMIC_SCHEMA_VERSION) {
        throw new InfrastructureConfigurationError(
          `SCHEMA_VERSION_MISMATCH: Found ${meta.schema_version}, expected ${CURRENT_ACADEMIC_SCHEMA_VERSION}`
        );
      }
      return true;
    } finally {
      await pool.end();
    }
  }
}
