-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 11: COMPLETE DATABASE + STORAGE PROVIDER ABSTRACTION
-- ====================================================================

-- 1. Create tenant_infrastructure table
CREATE TABLE IF NOT EXISTS public.tenant_infrastructure (
    tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
    database_provider_type TEXT NOT NULL DEFAULT 'SUPABASE_POSTGRES'
        CHECK (database_provider_type IN ('SUPABASE_POSTGRES', 'POSTGRES', 'MANAGED_POSTGRES', 'UNIVERSITY_POSTGRES')),
    storage_provider_type TEXT NOT NULL DEFAULT 'SUPABASE_STORAGE'
        CHECK (storage_provider_type IN ('SUPABASE_STORAGE', 'S3_COMPATIBLE', 'AWS_S3', 'CLOUDFLARE_R2', 'MINIO')),
    database_target_ref TEXT NOT NULL DEFAULT 'shared://ams-primary',
    storage_target_ref TEXT NOT NULL DEFAULT 'shared://ams-storage',
    credential_ref TEXT NOT NULL DEFAULT 'shared://ams-primary',
    region TEXT NOT NULL DEFAULT 'local',
    configuration_version INT NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'MIGRATING', 'DEGRADED', 'DISABLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenant_infrastructure_status ON public.tenant_infrastructure(status);

-- 2. Backfill existing tenants
INSERT INTO public.tenant_infrastructure (
    tenant_id,
    database_provider_type,
    storage_provider_type,
    database_target_ref,
    storage_target_ref,
    credential_ref,
    region,
    configuration_version,
    status
)
SELECT
    t.id,
    'SUPABASE_POSTGRES',
    'SUPABASE_STORAGE',
    'shared://ams-primary',
    'shared://ams-storage',
    'shared://ams-primary',
    'local',
    1,
    'ACTIVE'
FROM public.tenants t
ON CONFLICT (tenant_id) DO NOTHING;

-- 3. Automatic trigger to ensure every new tenant gets an infrastructure record
CREATE OR REPLACE FUNCTION trg_auto_provision_tenant_infrastructure()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.tenant_infrastructure (
        tenant_id,
        database_provider_type,
        storage_provider_type,
        database_target_ref,
        storage_target_ref,
        credential_ref,
        region,
        configuration_version,
        status
    )
    VALUES (
        NEW.id,
        'SUPABASE_POSTGRES',
        'SUPABASE_STORAGE',
        'shared://ams-primary',
        'shared://ams-storage',
        'shared://ams-primary',
        'local',
        1,
        'ACTIVE'
    )
    ON CONFLICT (tenant_id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_infrastructure_auto_provision ON public.tenants;
CREATE TRIGGER trg_tenant_infrastructure_auto_provision
AFTER INSERT ON public.tenants
FOR EACH ROW EXECUTE FUNCTION trg_auto_provision_tenant_infrastructure();
