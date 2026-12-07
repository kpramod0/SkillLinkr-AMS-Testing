-- Multi-Tenant Phase 7: Automated University Provisioning Foundation
-- Migration: 20261028000005_tenant_provisioning.sql
-- Authoritative Tenant Lifecycle: GLOBAL AMS / CONTROL PLANE ONLY

-- 1. Ensure schema_version on tenants has canonical default
ALTER TABLE public.tenants ALTER COLUMN schema_version SET DEFAULT '1.0.0';
UPDATE public.tenants SET schema_version = '1.0.0' WHERE schema_version IS NULL;

-- 2. Durable Tenant Provisioning Jobs table
CREATE TABLE IF NOT EXISTS public.tenant_provisioning_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
    tenant_id UUID REFERENCES public.tenants(id) ON DELETE SET NULL,
    requested_by UUID NOT NULL,
    idempotency_key TEXT UNIQUE NOT NULL,
    deployment_mode TEXT NOT NULL DEFAULT 'SHARED_DB',
    status TEXT NOT NULL DEFAULT 'PENDING',
    current_step TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_error_code TEXT,
    last_error_message_safe TEXT,
    request_payload JSONB NOT NULL,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_provisioning_job_status CHECK (
        status IN (
            'PENDING',
            'CREATING_TENANT',
            'CREATING_DATABASE',
            'APPLYING_SCHEMA',
            'CONFIGURING_DOMAIN',
            'CONFIGURING_ADMIN',
            'VERIFYING',
            'ACTIVE',
            'FAILED'
        )
    ),
    CONSTRAINT chk_provisioning_deployment_mode CHECK (
        deployment_mode IN ('SHARED_DB')
    )
);

-- 3. Durable Tenant Provisioning Step Audit table
CREATE TABLE IF NOT EXISTS public.tenant_provisioning_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES public.tenant_provisioning_jobs(id) ON DELETE CASCADE,
    step_name TEXT NOT NULL,
    status TEXT NOT NULL,
    attempt INTEGER NOT NULL DEFAULT 1,
    started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    completed_at TIMESTAMPTZ,
    error_code TEXT,
    safe_message TEXT,
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_provisioning_step_status CHECK (
        status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'SKIPPED')
    ),
    CONSTRAINT uq_provisioning_step_attempt UNIQUE (job_id, step_name, attempt)
);

-- 4. Indexes for fast query and lookup
CREATE INDEX IF NOT EXISTS idx_provisioning_jobs_idempotency ON public.tenant_provisioning_jobs(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_provisioning_jobs_status ON public.tenant_provisioning_jobs(status);
CREATE INDEX IF NOT EXISTS idx_provisioning_jobs_tenant ON public.tenant_provisioning_jobs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_provisioning_jobs_institution ON public.tenant_provisioning_jobs(institution_id);
CREATE INDEX IF NOT EXISTS idx_provisioning_steps_job ON public.tenant_provisioning_steps(job_id, step_name);

-- 5. Strict RLS enforcement - Control Plane Service Role only
ALTER TABLE public.tenant_provisioning_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_provisioning_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_provisioning_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_provisioning_steps FORCE ROW LEVEL SECURITY;

GRANT ALL ON public.tenant_provisioning_jobs TO postgres, service_role;
GRANT ALL ON public.tenant_provisioning_steps TO postgres, service_role;
REVOKE ALL ON public.tenant_provisioning_jobs FROM anon, authenticated;
REVOKE ALL ON public.tenant_provisioning_steps FROM anon, authenticated;

-- 6. Helper function to verify academic schema invariants
CREATE OR REPLACE FUNCTION public.fn_verify_academic_schema_invariants()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_teams_exists boolean;
    v_members_exists boolean;
    v_invites_exists boolean;
    v_unique_constraint_exists boolean;
    v_cycles_exists boolean;
BEGIN
    SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'academic_teams') INTO v_teams_exists;
    SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'academic_team_members') INTO v_members_exists;
    SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'academic_team_invitations') INTO v_invites_exists;
    SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'academic_cycles') INTO v_cycles_exists;

    SELECT EXISTS (
        SELECT 1 
        FROM pg_constraint 
        WHERE conrelid = 'public.academic_team_members'::regclass 
          AND conname = 'uq_academic_team_member_cycle' 
          AND contype = 'u'
    ) INTO v_unique_constraint_exists;

    RETURN jsonb_build_object(
        'valid', (v_teams_exists AND v_members_exists AND v_invites_exists AND v_cycles_exists AND v_unique_constraint_exists),
        'academic_teams', v_teams_exists,
        'academic_team_members', v_members_exists,
        'academic_team_invitations', v_invites_exists,
        'academic_cycles', v_cycles_exists,
        'uq_academic_team_member_cycle', v_unique_constraint_exists
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_verify_academic_schema_invariants() TO postgres, service_role;

