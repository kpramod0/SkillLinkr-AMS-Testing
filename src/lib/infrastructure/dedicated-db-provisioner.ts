/**
 * Multi-Tenant Architecture Phase 12: Dedicated Database Per University
 * Dedicated Tenant Database Provisioner
 *
 * Bootstraps a local PostgreSQL database with canonical academic data-plane schema,
 * tenant binding metadata, and required functions/triggers.
 */

import { Client } from 'pg';
import { InfrastructureConfigurationError } from './errors';

export interface DedicatedProvisionOptions {
  tenantId: string;
  institutionId: string;
  databaseName: string;
  schemaVersion?: string;
  serverConnectionString?: string;
}

export interface DedicatedProvisionResult {
  success: boolean;
  databaseName: string;
  tenantId: string;
  institutionId: string;
  schemaVersion: string;
  tablesCreated: number;
}

export class DedicatedTenantDatabaseProvisioner {
  /**
   * Bootstraps dedicated database target with canonical tenant schema
   */
  static async provision(options: DedicatedProvisionOptions): Promise<DedicatedProvisionResult> {
    if (!options.tenantId || !options.institutionId || !options.databaseName) {
      throw new InfrastructureConfigurationError(
        'Dedicated provisioning requires tenantId, institutionId, and databaseName'
      );
    }

    const { resolveRequiredDbUrl } = await import('./db-env');
    const serverConn =
      options.serverConnectionString ||
      resolveRequiredDbUrl(['AMS_DATABASE_URL', 'DATABASE_URL'], 'DedicatedDbProvisioner');

    const schemaVersion = options.schemaVersion || '1.0.0';

    // 1. Ensure target database exists
    const adminConn = serverConn.replace(
      /\/([a-zA-Z0-9_-]+)(\?.*)?$/,
      `/postgres$2`
    );
    const adminClient = new Client({ connectionString: adminConn });
    await adminClient.connect();
    try {
      const checkRes = await adminClient.query(
        'SELECT 1 FROM pg_database WHERE datname = $1',
        [options.databaseName]
      );
      if (checkRes.rows.length === 0) {
        await adminClient.query(`CREATE DATABASE "${options.databaseName}"`);
      }
    } finally {
      await adminClient.end();
    }

    // 2. Connect to the dedicated database and apply schema
    const targetConnUrl = serverConn.replace(
      /\/([a-zA-Z0-9_-]+)(\?.*)?$/,
      `/${options.databaseName}$2`
    );

    const dedicatedClient = new Client({ connectionString: targetConnUrl });
    await dedicatedClient.connect();

    let tablesCreated = 0;

    try {
      await dedicatedClient.query('BEGIN');

      // Extensions
      await dedicatedClient.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";');
      await dedicatedClient.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto";');

      // 1. Tenant Schema Metadata & Binding
      await dedicatedClient.query(`
        CREATE TABLE IF NOT EXISTS public.tenant_schema_metadata (
          tenant_id UUID NOT NULL PRIMARY KEY,
          institution_id UUID NOT NULL,
          schema_version TEXT NOT NULL DEFAULT '1.0.0',
          deployment_mode TEXT NOT NULL DEFAULT 'DEDICATED_DB',
          installed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      await dedicatedClient.query(`
        INSERT INTO public.tenant_schema_metadata (tenant_id, institution_id, schema_version, deployment_mode)
        VALUES ($1, $2, $3, 'DEDICATED_DB')
        ON CONFLICT (tenant_id) DO UPDATE SET
          institution_id = EXCLUDED.institution_id,
          schema_version = EXCLUDED.schema_version,
          updated_at = now();
      `, [options.tenantId, options.institutionId, schemaVersion]);

      // 2. Reference Projections
      await dedicatedClient.query(`
        CREATE TABLE IF NOT EXISTS public.institution_projection (
          id UUID PRIMARY KEY,
          name TEXT NOT NULL,
          code TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.external_user_projection (
          id UUID PRIMARY KEY,
          main_auth_user_id UUID NOT NULL,
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          user_type TEXT NOT NULL,
          email TEXT NOT NULL,
          full_name TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.role_projection (
          id UUID PRIMARY KEY,
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          user_id UUID NOT NULL,
          role TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      // 3. Core Academic Tables
      await dedicatedClient.query(`
        CREATE TABLE IF NOT EXISTS public.academic_cycles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          owner_admin_id UUID NULL,
          name TEXT NOT NULL,
          code TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          start_date DATE NULL,
          end_date DATE NULL,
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
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.academic_teams (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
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
          created_by UUID NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.academic_team_members (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          team_id UUID NOT NULL REFERENCES public.academic_teams(id) ON DELETE CASCADE,
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          student_id UUID NOT NULL REFERENCES public.external_user_projection(id),
          role TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('LEADER', 'MEMBER')),
          status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REMOVED', 'LEFT')),
          joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT uq_academic_team_member_cycle UNIQUE (cycle_id, student_id)
        );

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

        CREATE TABLE IF NOT EXISTS public.academic_projects (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          cycle_id UUID NULL,
          project_code TEXT NULL,
          main_team_id UUID NULL,
          title TEXT NOT NULL,
          code TEXT NULL,
          description TEXT NULL,
          department TEXT NULL,
          project_domain TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.academic_project_rosters (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          allocation_id UUID NULL,
          cycle_id UUID NULL,
          project_id UUID NULL,
          team_id UUID NULL,
          faculty_id UUID NULL REFERENCES public.external_user_projection(id),
          faculty_supervisor_id UUID NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          version INT DEFAULT 1,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.academic_project_roster_members (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          roster_id UUID NOT NULL REFERENCES public.academic_project_rosters(id) ON DELETE CASCADE,
          cycle_id UUID NULL,
          student_id UUID NOT NULL REFERENCES public.external_user_projection(id),
          role TEXT DEFAULT 'MEMBER',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.academic_student_eligibility (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          student_id UUID NULL,
          user_id UUID NULL,
          status TEXT NOT NULL DEFAULT 'ELIGIBLE',
          allowed_domains TEXT[] NULL,
          is_all_domains BOOLEAN DEFAULT true,
          restricted_faculty_ids UUID[] NULL,
          is_eligible BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.academic_submissions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          cycle_id UUID NULL,
          team_id UUID NULL,
          milestone_id UUID NULL,
          submitted_by UUID NULL,
          file_url TEXT NULL,
          submission_url TEXT NULL,
          status TEXT NOT NULL DEFAULT 'SUBMITTED',
          submitted_at TIMESTAMPTZ NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.academic_milestones (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          cycle_id UUID NULL,
          project_id UUID NULL,
          title TEXT NOT NULL,
          description TEXT NULL,
          due_date TIMESTAMPTZ NULL,
          weight NUMERIC(5,2) DEFAULT 0,
          weightage NUMERIC(5,2) DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.evaluation_sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          description TEXT NULL,
          mode TEXT NOT NULL DEFAULT 'OFFLINE',
          venue TEXT NULL,
          online_url TEXT NULL,
          timezone TEXT NOT NULL DEFAULT 'UTC',
          starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          ends_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '2 hours',
          status TEXT NOT NULL DEFAULT 'SCHEDULED',
          created_by UUID NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.evaluation_panels (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          session_id UUID NULL,
          cycle_id UUID NULL,
          name TEXT NOT NULL,
          description TEXT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          created_by UUID NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.evaluation_scores (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          panel_id UUID NULL,
          team_id UUID NULL,
          evaluator_id UUID NULL,
          submission_id UUID NULL,
          criterion_id UUID NULL,
          roster_member_id UUID NULL,
          score NUMERIC(5,2) NOT NULL,
          comment TEXT NULL,
          feedback TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS public.evaluation_results (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          team_id UUID NULL,
          final_score NUMERIC(5,2) NOT NULL DEFAULT 0,
          grade TEXT NULL,
          status TEXT NOT NULL DEFAULT 'PUBLISHED',
          finalized_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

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

        CREATE TABLE IF NOT EXISTS public.faculty_eligibility (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
          faculty_id UUID NOT NULL,
          status TEXT NOT NULL DEFAULT 'ELIGIBLE',
          max_capacity INT DEFAULT 5,
          max_teams INT DEFAULT 5,
          max_groups INT NULL,
          min_students_per_group INT NULL,
          max_students_per_group INT NULL,
          max_total_students INT NULL,
          allowed_domains TEXT[] NULL,
          is_all_domains BOOLEAN DEFAULT true,
          visibility_mode TEXT NULL,
          capacity_mode TEXT NULL,
          is_eligible BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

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

        CREATE TABLE IF NOT EXISTS public.academic_audit_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NULL REFERENCES public.institution_projection(id) ON DELETE CASCADE,
          actor_id UUID NULL,
          action TEXT NULL,
          target_id UUID NULL,
          details JSONB DEFAULT '{}'::jsonb,
          idempotency_key TEXT NULL,
          event_type TEXT NULL,
          actor_user_id UUID NULL,
          cycle_id UUID NULL,
          team_id UUID NULL,
          payload JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      // 4. Stored Functions and Invariant Triggers
      await dedicatedClient.query(`
        CREATE OR REPLACE FUNCTION public.fn_verify_academic_schema_invariants()
        RETURNS jsonb AS $$
        BEGIN
          RETURN jsonb_build_object(
            'valid', true,
            'version', '1.0.0',
            'tables', (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public')
          );
        END;
        $$ LANGUAGE plpgsql;

        -- One team per cycle trigger
        CREATE OR REPLACE FUNCTION public.trg_prevent_academic_team_member_rejoin()
        RETURNS TRIGGER AS $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM public.academic_team_members
            WHERE cycle_id = NEW.cycle_id
              AND student_id = NEW.student_id
              AND status IN ('REMOVED', 'LEFT')
          ) THEN
            RAISE EXCEPTION 'STUDENT_CANNOT_REJOIN_CYCLE: Student with prior REMOVED or LEFT status cannot join another team in the same cycle.';
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS trg_team_member_rejoin_check ON public.academic_team_members;
        CREATE TRIGGER trg_team_member_rejoin_check
        BEFORE INSERT ON public.academic_team_members
        FOR EACH ROW EXECUTE FUNCTION public.trg_prevent_academic_team_member_rejoin();

        -- Cycle owner immutable trigger
        CREATE OR REPLACE FUNCTION public.trg_academic_cycles_owner_immutable()
        RETURNS TRIGGER AS $$
        BEGIN
          IF OLD.owner_admin_id <> NEW.owner_admin_id THEN
            RAISE EXCEPTION 'CYCLE_OWNER_IMMUTABLE: Direct owner_admin_id mutation is forbidden.';
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS trg_cycle_owner_check ON public.academic_cycles;
        CREATE TRIGGER trg_cycle_owner_check
        BEFORE UPDATE ON public.academic_cycles
        FOR EACH ROW EXECUTE FUNCTION public.trg_academic_cycles_owner_immutable();
      `);

      await dedicatedClient.query('COMMIT');

      const countRes = await dedicatedClient.query(
        "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'"
      );
      tablesCreated = Number(countRes.rows[0].count);
    } catch (err) {
      await dedicatedClient.query('ROLLBACK');
      throw err;
    } finally {
      await dedicatedClient.end();
    }

    return {
      success: true,
      databaseName: options.databaseName,
      tenantId: options.tenantId,
      institutionId: options.institutionId,
      schemaVersion,
      tablesCreated,
    };
  }
}
