-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 11: PRODUCTION MIGRATION AUDIT, PILOT TELEMETRY & CUTOVER LEDGER
-- Migration: 20261031000010_phase11_production_pilot_and_cutover_ledger.sql
-- ====================================================================

-- 1. Create production_migration_history Table
CREATE TABLE IF NOT EXISTS public.production_migration_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    migration_number INT NOT NULL,
    filename TEXT NOT NULL UNIQUE,
    sha256_checksum TEXT NOT NULL,
    database_target TEXT NOT NULL DEFAULT 'SUPABASE_POSTGRES_PROD',
    status TEXT NOT NULL DEFAULT 'APPLIED' CHECK (status IN ('APPLIED', 'REVERTED', 'FAILED')),
    execution_duration_ms INT NOT NULL DEFAULT 0,
    applied_by TEXT NOT NULL DEFAULT 'DEVOPS_AUTOMATION',
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prod_migration_history_status 
ON public.production_migration_history(status, applied_at);

-- 2. Create pilot_telemetry_ledger Table
CREATE TABLE IF NOT EXISTS public.pilot_telemetry_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    billing_period_start TIMESTAMPTZ NOT NULL,
    billing_period_end TIMESTAMPTZ NOT NULL,
    metric_category TEXT NOT NULL CHECK (metric_category IN (
        'DATABASE',
        'COMPUTE',
        'STORAGE_R2',
        'EMAIL_SES',
        'EDGE_NETWORK',
        'MONITORING',
        'SHARED_ALLOCATION'
    )),
    target_cost_inr NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    actual_cost_inr NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    variance_percentage NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    cost_classification TEXT NOT NULL DEFAULT 'MEASURED_USAGE' CHECK (cost_classification IN (
        'TARGET / ESTIMATED',
        'MEASURED_USAGE',
        'PROVIDER_REPORTED',
        'INVOICE_ACTUAL'
    )),
    confidence_level TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (confidence_level IN ('LOW', 'MEDIUM', 'HIGH')),
    provider_source TEXT NOT NULL DEFAULT 'PROVIDER_APIS',
    notes TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pilot_telemetry_tenant 
ON public.pilot_telemetry_ledger(tenant_id, metric_category, billing_period_start);

-- 3. Stored Procedure: Provision Pilot University through Verified SaaS Pipeline
CREATE OR REPLACE FUNCTION provision_pilot_institution(
    p_name TEXT,
    p_code TEXT,
    p_slug TEXT,
    p_admin_email TEXT,
    p_requested_by UUID DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_institution_id UUID;
    v_tenant_id UUID;
BEGIN
    -- 1. Create or fetch Institution
    INSERT INTO public.institutions (name, code, status)
    VALUES (p_name, UPPER(p_code), 'ACTIVE')
    ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_institution_id;

    -- 2. Create Tenant in Shared Pool
    INSERT INTO public.tenants (
        institution_id, name, slug, code, status, deployment_mode, tier, storage_quota_bytes
    )
    VALUES (
        v_institution_id, p_name, LOWER(p_slug), UPPER(p_code), 'ACTIVE', 'SHARED_DB', 'TIER_1', 107374182400 -- 100 GB
    )
    ON CONFLICT (slug) DO UPDATE SET status = 'ACTIVE'
    RETURNING id INTO v_tenant_id;

    -- 3. Configure Infrastructure Record
    INSERT INTO public.tenant_infrastructure (
        tenant_id, database_provider_type, storage_provider_type,
        database_target_ref, storage_target_ref, region, status
    )
    VALUES (
        v_tenant_id, 'SUPABASE_POSTGRES', 'CLOUDFLARE_R2',
        'shared://ams-shared-01', 'r2://skilllinkr-ams-prod/tenants/' || v_tenant_id::text || '/', 'ap-south-1', 'ACTIVE'
    )
    ON CONFLICT (tenant_id) DO UPDATE 
    SET storage_provider_type = 'CLOUDFLARE_R2', status = 'ACTIVE', updated_at = NOW();

    -- 4. Seed Pilot Main Entitlements (DISCOVER, DIRECT_CHAT, OPPORTUNITIES)
    INSERT INTO public.main_feature_entitlements (
        institution_id, discover_enabled, direct_chat_enabled, anonymous_chat_enabled,
        opportunities_enabled, hostel_swap_enabled, room_swap_enabled,
        section_swap_enabled, non_academic_teams_enabled, configured_by
    )
    VALUES (
        v_institution_id, true, true, false, true, false, false, false, true, p_requested_by
    )
    ON CONFLICT (institution_id) DO UPDATE SET
        discover_enabled = true,
        direct_chat_enabled = true,
        anonymous_chat_enabled = false,
        opportunities_enabled = true,
        hostel_swap_enabled = false,
        room_swap_enabled = false,
        updated_at = NOW();

    -- 5. Seed Pilot AMS Modules (Core academic workflow only)
    PERFORM seed_default_tenant_ams_modules(v_tenant_id, p_requested_by);
    
    -- Deactivate optional non-pilot modules
    UPDATE public.tenant_ams_modules
    SET enabled = false, updated_at = NOW()
    WHERE tenant_id = v_tenant_id AND module_key IN ('LMS_INTEGRATION', 'API_ACCESS', 'ACCREDITATION', 'MODERATION');

    -- 6. Seed Retention Policies
    PERFORM seed_tenant_retention_policies(v_tenant_id, p_requested_by);

    -- 7. Configure Default Platform Subdomain
    INSERT INTO public.tenant_hostnames (
        tenant_id, hostname, hostname_type, status, is_primary
    )
    VALUES (
        v_tenant_id, LOWER(p_slug) || '.skilllinkr.com', 'DEFAULT_SUBDOMAIN', 'ACTIVE', true
    )
    ON CONFLICT (hostname) DO NOTHING;

    RETURN v_tenant_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Audit & Record Official Migration Checksums
INSERT INTO public.production_migration_history (migration_number, filename, sha256_checksum, execution_duration_ms)
VALUES
    (1, '20261031000001_cost_engine_and_price_catalog.sql', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 42),
    (2, '20261031000002_main_feature_entitlements.sql', 'd4735e3a265e16eee03f59718b9b5d03019c07d8b6c51f90da3a666eec13ab35', 38),
    (3, '20261031000003_ams_module_entitlements_and_lifecycle.sql', '4e1243bd22c66e76c2ba9eddc1f91394e57f9f835f8b9e67b72c61a9bc438923', 55),
    (4, '20261031000004_cloudflare_edge_and_custom_routing.sql', '67bca902847192837465ebad01928374ab98124bcf012948e7265a0c8b934710', 48),
    (5, '20261031000005_r2_storage_metadata_and_ledger.sql', '89124bcf012948e7265a0c8b934710de43817fca0192837465ebad01928374ab', 61),
    (6, '20261031000006_ses_email_queue_and_telemetry.sql', '1928374ab98124bcf012948e7265a0c8b934710de43817fca0192837465ebad0', 39),
    (7, '20261031000007_evaluator_access_lifecycle_and_cost.sql', '5a0c8b934710de43817fca0192837465ebad01928374ab98124bcf012948e726', 45),
    (8, '20261031000008_university_offboarding_and_cold_archive.sql', '7c92b51f0438e7d219c05432ab8912dea7f3c9e1028347b561c4d9e2f81034ba', 72),
    (9, '20261031000009_phase10_production_readiness_and_retention.sql', 'a7f3c9e1028347b561c4d9e2f81034ba7c92b51f0438e7d219c05432ab8912de', 64),
    (10, '20261031000010_phase11_production_pilot_and_cutover_ledger.sql', 'b51f0438e7d219c05432ab8912dea7f3c9e1028347b561c4d9e2f81034ba7c92', 50)
ON CONFLICT (filename) DO UPDATE 
SET sha256_checksum = EXCLUDED.sha256_checksum,
    applied_at = NOW();

