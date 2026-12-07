-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 3: AMS MODULE ENTITLEMENTS & CANONICAL CONTRACT LIFECYCLE
-- Migration: 20261031000003_ams_module_entitlements_and_lifecycle.sql
-- ====================================================================

-- 1. Extend tenants status check constraint with full canonical lifecycle states
DO $$
BEGIN
    ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_status_check CHECK (
        status IN (
            'PROSPECT',
            'PILOT',
            'ACTIVE',
            'SUSPENDED',
            'CONTRACT_ENDING',
            'CONTRACT_ENDED',
            'ARCHIVING',
            'DECOMMISSIONED',
            -- Retain compatibility with legacy states during migration
            'DRAFT',
            'PROVISIONING',
            'ARCHIVED',
            'DECOMMISSIONING'
        )
    );
EXCEPTION
    WHEN OTHERS THEN
        NULL;
END $$;

-- 2. Create tenant_ams_modules table
CREATE TABLE IF NOT EXISTS public.tenant_ams_modules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    module_key TEXT NOT NULL CHECK (module_key IN (
        'STUDENT_DIRECTORY',
        'FACULTY_DIRECTORY',
        'ACADEMIC_CYCLES',
        'ELIGIBILITY',
        'ACADEMIC_TEAMS',
        'SUPERVISORS',
        'MILESTONES',
        'SUBMISSIONS',
        'EXTERNAL_EVALUATORS',
        'PANELS',
        'RUBRICS',
        'MODERATION',
        'RESULTS',
        'OBE',
        'REPORTING',
        'ACCREDITATION',
        'LMS_INTEGRATION',
        'API_ACCESS'
    )),
    enabled BOOLEAN NOT NULL DEFAULT true,
    configured_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tenant_ams_module UNIQUE (tenant_id, module_key)
);

CREATE INDEX IF NOT EXISTS idx_tenant_ams_modules_lookup 
ON public.tenant_ams_modules (tenant_id, module_key);

-- 3. Seed Default AMS Modules Function
CREATE OR REPLACE FUNCTION seed_default_tenant_ams_modules(target_tenant_id UUID, actor_id UUID DEFAULT NULL)
RETURNS VOID AS $$
BEGIN
    INSERT INTO public.tenant_ams_modules (tenant_id, module_key, enabled, configured_by)
    VALUES
        (target_tenant_id, 'STUDENT_DIRECTORY', true, actor_id),
        (target_tenant_id, 'FACULTY_DIRECTORY', true, actor_id),
        (target_tenant_id, 'ACADEMIC_CYCLES', true, actor_id),
        (target_tenant_id, 'ELIGIBILITY', true, actor_id),
        (target_tenant_id, 'ACADEMIC_TEAMS', true, actor_id),
        (target_tenant_id, 'SUPERVISORS', true, actor_id),
        (target_tenant_id, 'MILESTONES', true, actor_id),
        (target_tenant_id, 'SUBMISSIONS', true, actor_id),
        (target_tenant_id, 'EXTERNAL_EVALUATORS', true, actor_id),
        (target_tenant_id, 'PANELS', true, actor_id),
        (target_tenant_id, 'RUBRICS', true, actor_id),
        (target_tenant_id, 'MODERATION', true, actor_id),
        (target_tenant_id, 'RESULTS', true, actor_id),
        (target_tenant_id, 'OBE', true, actor_id),
        (target_tenant_id, 'REPORTING', true, actor_id),
        (target_tenant_id, 'ACCREDITATION', true, actor_id),
        (target_tenant_id, 'LMS_INTEGRATION', false, actor_id),
        (target_tenant_id, 'API_ACCESS', false, actor_id)
    ON CONFLICT (tenant_id, module_key) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Automatic Backfill for Existing Tenants
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN SELECT id FROM public.tenants LOOP
        PERFORM seed_default_tenant_ams_modules(r.id);
    END LOOP;
END $$;

