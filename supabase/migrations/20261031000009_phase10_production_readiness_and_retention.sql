-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 10: PRODUCTION READINESS, CONFIGURABLE RETENTION & ARCHIVE LIFECYCLE
-- Migration: 20261031000009_phase10_production_readiness_and_retention.sql
-- ====================================================================

-- 1. Extend provider_cost_catalog with Infrequent Access and Storage Policy Attributes
ALTER TABLE public.provider_cost_catalog
    ADD COLUMN IF NOT EXISTS retrieval_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0.000000,
    ADD COLUMN IF NOT EXISTS min_storage_days INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS operation_class TEXT NULL;

-- Seed Cloudflare R2 Infrequent Access & Update Catalog
INSERT INTO public.provider_cost_catalog (
    provider, service, tier_name, region, unit, unit_cost, currency, source, retrieval_cost_usd, min_storage_days
)
VALUES
    ('CLOUDFLARE', 'R2_STORAGE', 'INFREQUENT_ACCESS', 'global', 'GB_MONTH', 0.010000, 'USD', 'CLOUDFLARE_OFFICIAL_CATALOG', 0.010000, 30),
    ('CLOUDFLARE', 'R2_CLASS_A_OPS', 'INFREQUENT_ACCESS', 'global', 'MILLION_OPS', 9.000000, 'USD', 'CLOUDFLARE_OFFICIAL_CATALOG', 0.000000, 0),
    ('CLOUDFLARE', 'R2_CLASS_B_OPS', 'INFREQUENT_ACCESS', 'global', 'MILLION_OPS', 0.900000, 'USD', 'CLOUDFLARE_OFFICIAL_CATALOG', 0.000000, 0)
ON CONFLICT (provider, service, tier_name, region) DO UPDATE 
SET unit_cost = EXCLUDED.unit_cost,
    retrieval_cost_usd = EXCLUDED.retrieval_cost_usd,
    min_storage_days = EXCLUDED.min_storage_days,
    updated_at = NOW();

-- 2. Create tenant_retention_policies Table
-- Formalizes contractual, institutional, accreditation, and regulatory data retention
CREATE TABLE IF NOT EXISTS public.tenant_retention_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    record_category TEXT NOT NULL CHECK (record_category IN (
        'ACADEMIC_RESULTS',
        'EVALUATIONS',
        'RUBRIC_HISTORY',
        'STUDENT_ROSTER',
        'SUBMISSIONS',
        'AUDIT_EVENTS',
        'IDENTITY_RECORDS',
        'EXPORT_PACKAGES',
        'FINANCIAL_RECORDS',
        'SYSTEM_LOGS'
    )),
    retention_duration_days INT NOT NULL,
    retention_basis TEXT NOT NULL CHECK (retention_basis IN (
        'CONTRACT',
        'INSTITUTION_POLICY',
        'REGULATORY',
        'ACCREDITATION',
        'LEGAL_HOLD',
        'SKILLLINKR_POLICY'
    )),
    policy_source TEXT NOT NULL, -- e.g. 'Master SaaS Agreement Cl. 14.2', 'NAAC Criterion 2.6.2', 'Senate Order'
    legal_hold BOOLEAN NOT NULL DEFAULT false,
    effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    effective_until TIMESTAMPTZ NULL,
    configured_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tenant_retention UNIQUE (tenant_id, record_category)
);

CREATE INDEX IF NOT EXISTS idx_tenant_retention_lookup 
ON public.tenant_retention_policies(tenant_id, record_category, legal_hold);

-- 3. Enhance cold_archive_manifests Table
ALTER TABLE public.cold_archive_manifests
    ADD COLUMN IF NOT EXISTS institution_id UUID NULL,
    ADD COLUMN IF NOT EXISTS schema_version TEXT NOT NULL DEFAULT '1.0.0',
    ADD COLUMN IF NOT EXISTS application_version TEXT NOT NULL DEFAULT '2.4.0',
    ADD COLUMN IF NOT EXISTS database_backup_reference TEXT NOT NULL DEFAULT 'archive://r2/database_dump.sql',
    ADD COLUMN IF NOT EXISTS object_count INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_object_bytes BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS database_checksum TEXT NOT NULL DEFAULT '0000000000000000000000000000000000000000000000000000000000000000',
    ADD COLUMN IF NOT EXISTS object_manifest_checksum TEXT NOT NULL DEFAULT '0000000000000000000000000000000000000000000000000000000000000000',
    ADD COLUMN IF NOT EXISTS encryption_metadata JSONB NOT NULL DEFAULT '{"cipher": "AES-256-GCM", "key_mode": "ENVELOPE_KMS"}'::jsonb,
    ADD COLUMN IF NOT EXISTS retention_policy_id UUID NULL REFERENCES public.tenant_retention_policies(id),
    ADD COLUMN IF NOT EXISTS legal_hold BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS archive_provider TEXT NOT NULL DEFAULT 'CLOUDFLARE_R2',
    ADD COLUMN IF NOT EXISTS archive_storage_class TEXT NOT NULL DEFAULT 'R2_INFREQUENT_ACCESS'
        CHECK (archive_storage_class IN ('R2_STANDARD', 'R2_INFREQUENT_ACCESS', 'S3_GLACIER', 'OCI_ARCHIVE')),
    ADD COLUMN IF NOT EXISTS archive_lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE_RETENTION'
        CHECK (archive_lifecycle_status IN (
            'NONE',
            'PREPARING',
            'VERIFYING',
            'ACTIVE_RETENTION',
            'LEGAL_HOLD',
            'EXPIRING',
            'PURGE_SCHEDULED',
            'PURGED',
            'FAILED'
        ));

CREATE INDEX IF NOT EXISTS idx_cold_archive_lifecycle 
ON public.cold_archive_manifests(archive_lifecycle_status, retention_expires_at, legal_hold);

-- 4. Enhance tenant_offboarding_lifecycle Table with Split Cost & Security Audit Fields
ALTER TABLE public.tenant_offboarding_lifecycle
    ADD COLUMN IF NOT EXISTS live_infrastructure_cost_usd NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
    ADD COLUMN IF NOT EXISTS archive_storage_cost_usd NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
    ADD COLUMN IF NOT EXISTS total_cost_current_usd NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
    ADD COLUMN IF NOT EXISTS live_infra_decommissioned BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS live_infra_decommissioned_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS is_purged BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS archive_lifecycle_status TEXT NOT NULL DEFAULT 'NONE'
        CHECK (archive_lifecycle_status IN (
            'NONE', 'PREPARING', 'VERIFYING', 'ACTIVE_RETENTION', 'LEGAL_HOLD', 'EXPIRING', 'PURGE_SCHEDULED', 'PURGED', 'FAILED'
        )),
    ADD COLUMN IF NOT EXISTS handover_download_count INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS handover_first_downloaded_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS handover_revoked_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS two_person_requested_by UUID NULL,
    ADD COLUMN IF NOT EXISTS two_person_approved_by UUID NULL,
    ADD COLUMN IF NOT EXISTS two_person_approved_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_offboarding_idempotency_key 
ON public.tenant_offboarding_lifecycle(idempotency_key) 
WHERE idempotency_key IS NOT NULL;

-- 5. Helper Function: Seed Standard Retention Policy for Tenant
CREATE OR REPLACE FUNCTION seed_tenant_retention_policies(target_tenant_id UUID, actor_id UUID DEFAULT NULL)
RETURNS VOID AS $$
BEGIN
    INSERT INTO public.tenant_retention_policies (
        tenant_id, record_category, retention_duration_days, retention_basis, policy_source, configured_by
    )
    VALUES
        (target_tenant_id, 'ACADEMIC_RESULTS', 2555, 'CONTRACT', 'Master SaaS Agreement Cl. 14.2 (7-Year Academic Audit)', actor_id),
        (target_tenant_id, 'EVALUATIONS', 2555, 'CONTRACT', 'Master SaaS Agreement Cl. 14.2 (7-Year Evaluation History)', actor_id),
        (target_tenant_id, 'RUBRIC_HISTORY', 2555, 'ACCREDITATION', 'NAAC / ABET Continuous Improvement Criterion', actor_id),
        (target_tenant_id, 'STUDENT_ROSTER', 1825, 'INSTITUTION_POLICY', 'University Data Retention Ordinance (5-Year Roster)', actor_id),
        (target_tenant_id, 'SUBMISSIONS', 1095, 'INSTITUTION_POLICY', 'Institutional Capstone Archive Policy (3-Year Submissions)', actor_id),
        (target_tenant_id, 'AUDIT_EVENTS', 2555, 'SKILLLINKR_POLICY', 'SkillLinkr Platform Tamper-Evident Audit Policy', actor_id),
        (target_tenant_id, 'IDENTITY_RECORDS', 1825, 'REGULATORY', 'Digital Personal Data Protection (DPDP) Act Compliance', actor_id),
        (target_tenant_id, 'EXPORT_PACKAGES', 365, 'CONTRACT', 'Contractual Data Handover Archive Window (1-Year)', actor_id),
        (target_tenant_id, 'FINANCIAL_RECORDS', 2920, 'REGULATORY', 'Statutory Financial Audit Requirements (8-Year)', actor_id),
        (target_tenant_id, 'SYSTEM_LOGS', 365, 'SKILLLINKR_POLICY', 'Operational Security & Debug Telemetry Policy', actor_id)
    ON CONFLICT (tenant_id, record_category) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

