-- ====================================================================
-- SKILLLINKR AMS - PHASE 1: TENANT + INSTITUTION + ADMIN FOUNDATION
-- Migration: 20261028000001_ams_multitenant_phase1_foundation.sql
-- ====================================================================

-- 1. Create tenants configuration table (Strict 1:1 with institutions)
CREATE TABLE IF NOT EXISTS public.tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID UNIQUE NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    slug TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE' 
        CHECK (status IN ('DRAFT', 'PROVISIONING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED', 'DECOMMISSIONING', 'DECOMMISSIONED')),
    global_access_enabled BOOLEAN NOT NULL DEFAULT true,
    academic_projects_enabled BOOLEAN NOT NULL DEFAULT true,
    deployment_mode TEXT NOT NULL DEFAULT 'SHARED_DB' 
        CHECK (deployment_mode IN ('SHARED_DB', 'DEDICATED_DB', 'SELF_HOSTED')),
    schema_version TEXT DEFAULT '1.0.0',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Slug format constraint: lowercase alphanumeric and hyphens only, no leading/trailing hyphens, 2-63 chars
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tenants_slug_format') THEN
        ALTER TABLE public.tenants ADD CONSTRAINT chk_tenants_slug_format
            CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 2 AND 63);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tenants_institution_id ON public.tenants(institution_id);
CREATE INDEX IF NOT EXISTS idx_tenants_slug ON public.tenants(slug);
CREATE INDEX IF NOT EXISTS idx_tenants_status ON public.tenants(status);

-- 2. Create tenant_hostnames entity (Decoupled from identity institution_domains)
CREATE TABLE IF NOT EXISTS public.tenant_hostnames (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    hostname TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL DEFAULT 'DEFAULT' CHECK (type IN ('DEFAULT', 'CUSTOM')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING_VERIFICATION', 'ACTIVE', 'DISABLED')),
    is_primary BOOLEAN NOT NULL DEFAULT false,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Hostname format constraint: lowercase valid domain / subdomain format
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tenant_hostnames_format') THEN
        ALTER TABLE public.tenant_hostnames ADD CONSTRAINT chk_tenant_hostnames_format
            CHECK (hostname ~ '^[a-z0-9]+([-\.[a-z0-9]+)*\.[a-z]{2,}$' AND length(hostname) BETWEEN 4 AND 255);
    END IF;
END $$;

-- Enforce at most ONE primary DEFAULT hostname per tenant
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_hostnames_single_primary_default
ON public.tenant_hostnames (tenant_id)
WHERE is_primary = true AND type = 'DEFAULT';

CREATE INDEX IF NOT EXISTS idx_tenant_hostnames_lookup ON public.tenant_hostnames(LOWER(TRIM(hostname)));
CREATE INDEX IF NOT EXISTS idx_tenant_hostnames_tenant_id ON public.tenant_hostnames(tenant_id);

-- 3. Extend institution_role_assignments with INSTITUTION_ADMIN and main_auth_user_id
ALTER TABLE public.institution_role_assignments
    DROP CONSTRAINT IF EXISTS institution_role_assignments_role_check;

ALTER TABLE public.institution_role_assignments
    ADD CONSTRAINT institution_role_assignments_role_check
    CHECK (role IN (
        'SUPER_ADMIN',
        'INSTITUTION_ADMIN',
        'SUPER_ACADEMIC_ADMIN',
        'ACADEMIC_ADMIN',
        'BRANCH_ADMIN',
        'HOD',
        'PROGRAM_COORDINATOR',
        'PROJECT_COORDINATOR',
        'EXAMINATION_AUTHORITY',
        'ACADEMIC_AUDITOR',
        'READ_ONLY_OBSERVER'
    ));

ALTER TABLE public.institution_role_assignments
    ADD COLUMN IF NOT EXISTS main_auth_user_id UUID NULL;

CREATE INDEX IF NOT EXISTS idx_inst_role_assignments_main_auth 
    ON public.institution_role_assignments(main_auth_user_id);

-- 4. Row Level Security for tenants and tenant_hostnames
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_hostnames ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenants read access" ON public.tenants;
CREATE POLICY "Tenants read access" ON public.tenants
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Tenants super admin mutation" ON public.tenants;
CREATE POLICY "Tenants super admin mutation" ON public.tenants
    FOR ALL USING (
        public.is_super_admin()
    ) WITH CHECK (
        public.is_super_admin()
    );

DROP POLICY IF EXISTS "Tenant hostnames read access" ON public.tenant_hostnames;
CREATE POLICY "Tenant hostnames read access" ON public.tenant_hostnames
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Tenant hostnames super admin mutation" ON public.tenant_hostnames;
CREATE POLICY "Tenant hostnames super admin mutation" ON public.tenant_hostnames
    FOR ALL USING (
        public.is_super_admin()
    ) WITH CHECK (
        public.is_super_admin()
    );

-- 5. Seed Initial KIIT Tenant and Default Hostname
DO $$
DECLARE
    v_kiit_id UUID := '11111111-1111-1111-1111-111111111111';
    v_tenant_id UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM public.institutions WHERE id = v_kiit_id) THEN
        INSERT INTO public.tenants (
            institution_id,
            slug,
            status,
            global_access_enabled,
            academic_projects_enabled,
            deployment_mode,
            schema_version
        ) VALUES (
            v_kiit_id,
            'kiit',
            'ACTIVE',
            true,
            true,
            'SHARED_DB',
            '1.0.0'
        )
        ON CONFLICT (institution_id) DO UPDATE SET
            slug = 'kiit',
            status = 'ACTIVE',
            global_access_enabled = true,
            academic_projects_enabled = true,
            updated_at = now()
        RETURNING id INTO v_tenant_id;

        IF v_tenant_id IS NULL THEN
            SELECT id INTO v_tenant_id FROM public.tenants WHERE institution_id = v_kiit_id;
        END IF;

        INSERT INTO public.tenant_hostnames (
            tenant_id,
            hostname,
            type,
            status,
            is_primary,
            verified_at
        ) VALUES (
            v_tenant_id,
            'kiit.skilllinkr.com',
            'DEFAULT',
            'ACTIVE',
            true,
            now()
        )
        ON CONFLICT (hostname) DO UPDATE SET
            tenant_id = v_tenant_id,
            type = 'DEFAULT',
            status = 'ACTIVE',
            is_primary = true,
            updated_at = now();
    END IF;
END $$;
