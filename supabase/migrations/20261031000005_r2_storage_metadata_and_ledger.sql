-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 5: CLOUDFLARE R2 STORAGE METADATA & MIGRATION LEDGER
-- Migration: 20261031000005_r2_storage_metadata_and_ledger.sql
-- ====================================================================

-- 1. Create durable storage_objects metadata table
CREATE TABLE IF NOT EXISTS public.storage_objects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('R2', 'SUPABASE', 'S3_COMPATIBLE', 'LOCAL_S3')),
    bucket TEXT NOT NULL,
    object_key TEXT NOT NULL,
    object_type TEXT NOT NULL CHECK (object_type IN (
        'SUBMISSION',
        'BRANDING',
        'EXPORT',
        'EVALUATION',
        'REPORT',
        'ATTACHMENT',
        'OTHER'
    )),
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    checksum TEXT NULL,
    created_by UUID NULL,
    retention_policy TEXT NOT NULL DEFAULT 'ACADEMIC_ARCHIVE' 
        CHECK (retention_policy IN ('PERMANENT', 'ACADEMIC_ARCHIVE', 'EPHEMERAL_30_DAYS', 'COLD_STORAGE')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' 
        CHECK (status IN ('PENDING_UPLOAD', 'ACTIVE', 'ARCHIVED', 'DELETED', 'QUARANTINED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_storage_objects_tenant_key UNIQUE (tenant_id, object_key)
);

CREATE INDEX IF NOT EXISTS idx_storage_objects_tenant ON public.storage_objects(tenant_id);
CREATE INDEX IF NOT EXISTS idx_storage_objects_type ON public.storage_objects(tenant_id, object_type);
CREATE INDEX IF NOT EXISTS idx_storage_objects_provider ON public.storage_objects(provider, bucket);

ALTER TABLE public.storage_objects ENABLE ROW LEVEL SECURITY;

-- 2. Create storage_migration_ledger table
CREATE TABLE IF NOT EXISTS public.storage_migration_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    source_provider TEXT NOT NULL,
    source_key TEXT NOT NULL,
    target_provider TEXT NOT NULL,
    target_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' 
        CHECK (status IN ('PENDING', 'COPYING', 'COPIED', 'VERIFIED', 'FAILED', 'SKIPPED')),
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NULL,
    source_checksum TEXT NULL,
    target_checksum TEXT NULL,
    migrated_at TIMESTAMPTZ NULL,
    verified_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_storage_migration_source_target UNIQUE (tenant_id, source_provider, source_key, target_provider)
);

CREATE INDEX IF NOT EXISTS idx_storage_migration_ledger_tenant ON public.storage_migration_ledger(tenant_id);
CREATE INDEX IF NOT EXISTS idx_storage_migration_ledger_status ON public.storage_migration_ledger(status);

ALTER TABLE public.storage_migration_ledger ENABLE ROW LEVEL SECURITY;

