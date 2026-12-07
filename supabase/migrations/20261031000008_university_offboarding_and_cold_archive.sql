-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 9: UNIVERSITY OFFBOARDING & COLD ARCHIVE LIFECYCLE ENGINE
-- Migration: 20261031000008_university_offboarding_and_cold_archive.sql
-- ====================================================================

-- 1. Create tenant_offboarding_lifecycle Table
CREATE TABLE IF NOT EXISTS public.tenant_offboarding_lifecycle (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    stage TEXT NOT NULL DEFAULT 'SUSPENDED'
        CHECK (stage IN ('SUSPENDED', 'CONTRACT_ENDED', 'ARCHIVING', 'DECOMMISSIONED')),
    initiated_by UUID NULL,
    reason TEXT NOT NULL,
    grace_period_days INT NOT NULL DEFAULT 30,
    grace_period_expires_at TIMESTAMPTZ NULL,
    write_freeze_active BOOLEAN NOT NULL DEFAULT true,
    sessions_purged BOOLEAN NOT NULL DEFAULT false,
    sessions_purged_at TIMESTAMPTZ NULL,
    export_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (export_status IN ('PENDING', 'GENERATING', 'COMPLETED', 'FAILED')),
    export_archive_url TEXT NULL,
    export_archive_sha256 TEXT NULL,
    export_size_bytes BIGINT NOT NULL DEFAULT 0,
    registrar_confirmation_received BOOLEAN NOT NULL DEFAULT false,
    registrar_confirmed_at TIMESTAMPTZ NULL,
    registrar_confirmed_by_email TEXT NULL,
    infrastructure_destroyed BOOLEAN NOT NULL DEFAULT false,
    infrastructure_destroyed_at TIMESTAMPTZ NULL,
    dns_purged BOOLEAN NOT NULL DEFAULT false,
    storage_purged BOOLEAN NOT NULL DEFAULT false,
    compute_purged BOOLEAN NOT NULL DEFAULT false,
    monthly_cost_prior_usd NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
    monthly_cost_current_usd NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
    cost_decay_percentage NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    notes TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tenant_offboarding UNIQUE (tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_offboarding_stage 
ON public.tenant_offboarding_lifecycle(stage, write_freeze_active);

-- 2. Create cold_archive_manifests Table
CREATE TABLE IF NOT EXISTS public.cold_archive_manifests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    archive_type TEXT NOT NULL 
        CHECK (archive_type IN ('DATABASE_LOGICAL', 'STORAGE_BLOBS', 'COMPREHENSIVE_EXPORT')),
    storage_bucket TEXT NOT NULL DEFAULT 'skilllinkr-archive',
    storage_path TEXT NOT NULL,
    file_format TEXT NOT NULL DEFAULT 'tar.zst' 
        CHECK (file_format IN ('tar.zst', 'tar.gz', 'zip', 'pg_dump')),
    encryption_algorithm TEXT NOT NULL DEFAULT 'AES-256-GCM',
    archive_sha256 TEXT NOT NULL,
    total_records_archived BIGINT NOT NULL DEFAULT 0,
    total_bytes BIGINT NOT NULL DEFAULT 0,
    retention_policy_years INT NOT NULL DEFAULT 7,
    retention_expires_at TIMESTAMPTZ NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cold_archive_tenant 
ON public.cold_archive_manifests(tenant_id, archive_type);

-- 3. Create decommission_audit_log Table
CREATE TABLE IF NOT EXISTS public.decommission_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN (
        'WRITE_FREEZE_ENFORCED',
        'SESSIONS_PURGED',
        'ARCHIVE_MANIFEST_CREATED',
        'REGISTRAR_HANDOVER_ISSUED',
        'REGISTRAR_CONFIRMATION_RECORDED',
        'DNS_HOSTNAME_DELETED',
        'STORAGE_PURGED',
        'COMPUTE_TEARDOWN_COMPLETED',
        'STATUS_TRANSITIONED'
    )),
    actor_id UUID NULL,
    actor_email TEXT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    cost_delta_usd NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
    ip_address TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_decommission_audit_tenant 
ON public.decommission_audit_log(tenant_id, action, created_at);

-- 4. Automatic Synchronization of Tenant & Infrastructure Status
CREATE OR REPLACE FUNCTION trg_sync_tenant_status_on_offboarding()
RETURNS TRIGGER AS $$
BEGIN
    -- Update timestamp
    NEW.updated_at := NOW();

    -- Synchronize tenants table status
    IF NEW.stage = 'SUSPENDED' THEN
        UPDATE public.tenants 
        SET status = 'SUSPENDED', updated_at = NOW()
        WHERE id = NEW.tenant_id AND status <> 'SUSPENDED';

        UPDATE public.tenant_infrastructure
        SET status = 'DISABLED', updated_at = NOW()
        WHERE tenant_id = NEW.tenant_id AND status <> 'DISABLED';

    ELSIF NEW.stage = 'CONTRACT_ENDED' THEN
        UPDATE public.tenants 
        SET status = 'CONTRACT_ENDED', updated_at = NOW()
        WHERE id = NEW.tenant_id AND status <> 'CONTRACT_ENDED';

        UPDATE public.tenant_infrastructure
        SET status = 'DISABLED', updated_at = NOW()
        WHERE tenant_id = NEW.tenant_id AND status <> 'DISABLED';

    ELSIF NEW.stage = 'ARCHIVING' THEN
        UPDATE public.tenants 
        SET status = 'ARCHIVING', updated_at = NOW()
        WHERE id = NEW.tenant_id AND status <> 'ARCHIVING';

        UPDATE public.tenant_infrastructure
        SET status = 'DISABLED', updated_at = NOW()
        WHERE tenant_id = NEW.tenant_id AND status <> 'DISABLED';

    ELSIF NEW.stage = 'DECOMMISSIONED' THEN
        UPDATE public.tenants 
        SET status = 'DECOMMISSIONED', updated_at = NOW()
        WHERE id = NEW.tenant_id AND status <> 'DECOMMISSIONED';

        UPDATE public.tenant_infrastructure
        SET status = 'DISABLED', 
            database_target_ref = 'archive://r2/final_backup.dump',
            storage_target_ref = 'purged',
            updated_at = NOW()
        WHERE tenant_id = NEW.tenant_id;
    END IF;

    -- Calculate Cost Decay Percentage
    IF NEW.monthly_cost_prior_usd > 0 THEN
        NEW.cost_decay_percentage := ROUND(
            ((NEW.monthly_cost_prior_usd - NEW.monthly_cost_current_usd) / NEW.monthly_cost_prior_usd) * 100.0,
            2
        );
    ELSE
        NEW.cost_decay_percentage := 0.00;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_offboarding_status_sync ON public.tenant_offboarding_lifecycle;
CREATE TRIGGER trg_tenant_offboarding_status_sync
BEFORE INSERT OR UPDATE ON public.tenant_offboarding_lifecycle
FOR EACH ROW EXECUTE FUNCTION trg_sync_tenant_status_on_offboarding();

-- 5. Write-Freeze Enforcement Trigger for Academic Mutations
CREATE OR REPLACE FUNCTION enforce_tenant_offboarding_write_freeze()
RETURNS TRIGGER AS $$
DECLARE
    v_is_frozen BOOLEAN := false;
    v_stage TEXT;
BEGIN
    SELECT write_freeze_active, stage INTO v_is_frozen, v_stage
    FROM public.tenant_offboarding_lifecycle
    WHERE tenant_id = NEW.tenant_id;

    IF v_is_frozen = true THEN
        RAISE EXCEPTION 'Academic mutations prohibited: Tenant % is under offboarding write-freeze (Stage: %).', 
            NEW.tenant_id, v_stage
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply Write-Freeze to Academic Cycles
DROP TRIGGER IF EXISTS trg_freeze_cycles_during_offboarding ON public.academic_cycles;
CREATE TRIGGER trg_freeze_cycles_during_offboarding
BEFORE INSERT OR UPDATE ON public.academic_cycles
FOR EACH ROW EXECUTE FUNCTION enforce_tenant_offboarding_write_freeze();

-- 6. Comprehensive Offboarding Status View
CREATE OR REPLACE VIEW public.view_tenant_offboarding_status AS
SELECT 
    t.id AS tenant_id,
    t.name AS tenant_name,
    t.code AS tenant_code,
    t.status AS tenant_status,
    ti.database_provider_type,
    ti.storage_provider_type,
    ti.status AS infrastructure_status,
    ol.id AS offboarding_id,
    ol.stage AS offboarding_stage,
    ol.reason,
    ol.write_freeze_active,
    ol.grace_period_days,
    ol.grace_period_expires_at,
    ol.export_status,
    ol.export_archive_sha256,
    ol.export_size_bytes,
    ol.registrar_confirmation_received,
    ol.registrar_confirmed_at,
    ol.registrar_confirmed_by_email,
    ol.infrastructure_destroyed,
    ol.dns_purged,
    ol.storage_purged,
    ol.compute_purged,
    ol.monthly_cost_prior_usd,
    ol.monthly_cost_current_usd,
    ol.cost_decay_percentage,
    COALESCE(SUM(cam.total_bytes), 0) AS total_archived_bytes,
    COUNT(cam.id) AS total_archive_manifests,
    ol.created_at AS offboarding_initiated_at,
    ol.updated_at AS last_stage_updated_at
FROM public.tenants t
LEFT JOIN public.tenant_infrastructure ti ON t.id = ti.tenant_id
LEFT JOIN public.tenant_offboarding_lifecycle ol ON t.id = ol.tenant_id
LEFT JOIN public.cold_archive_manifests cam ON t.id = cam.tenant_id
GROUP BY 
    t.id, t.name, t.code, t.status, 
    ti.database_provider_type, ti.storage_provider_type, ti.status,
    ol.id, ol.stage, ol.reason, ol.write_freeze_active, ol.grace_period_days,
    ol.grace_period_expires_at, ol.export_status, ol.export_archive_sha256,
    ol.export_size_bytes, ol.registrar_confirmation_received, ol.registrar_confirmed_at,
    ol.registrar_confirmed_by_email, ol.infrastructure_destroyed, ol.dns_purged,
    ol.storage_purged, ol.compute_purged, ol.monthly_cost_prior_usd,
    ol.monthly_cost_current_usd, ol.cost_decay_percentage, ol.created_at, ol.updated_at;

