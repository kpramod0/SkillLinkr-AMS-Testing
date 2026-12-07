-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 2: INTERNAL COST ENGINE & PROVIDER PRICE CATALOG
-- Migration: 20261031000001_cost_engine_and_price_catalog.sql
-- Security: GLOBAL SUPER_ADMIN EXCLUSIVE
-- ====================================================================

-- 1. Global Provider Price Catalog (Admin Managed)
CREATE TABLE IF NOT EXISTS public.provider_cost_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL CHECK (provider IN ('SUPABASE', 'CLOUDFLARE', 'AWS', 'ORACLE', 'BREVO', 'UPSTASH', 'VERCEL', 'OTHER')),
    service TEXT NOT NULL,
    tier_name TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'ap-south-1',
    unit TEXT NOT NULL,
    unit_cost NUMERIC(14,6) NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source TEXT DEFAULT 'MANUAL_ENTRY',
    last_updated TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_provider_cost_catalog UNIQUE (provider, service, tier_name, region, currency, effective_from)
);

CREATE INDEX IF NOT EXISTS idx_provider_cost_catalog_lookup 
ON public.provider_cost_catalog (provider, service, tier_name);

-- 2. Platform FX Rates
CREATE TABLE IF NOT EXISTS public.platform_fx_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_currency TEXT NOT NULL DEFAULT 'USD',
    target_currency TEXT NOT NULL DEFAULT 'INR',
    exchange_rate NUMERIC(10,4) NOT NULL DEFAULT 84.0000,
    effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source TEXT NOT NULL DEFAULT 'SYSTEM_DEFAULT',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed Baseline Reconciled Prices
INSERT INTO public.platform_fx_rates (base_currency, target_currency, exchange_rate, source)
VALUES ('USD', 'INR', 84.0000, 'SYSTEM_DEFAULT')
ON CONFLICT DO NOTHING;

INSERT INTO public.provider_cost_catalog (provider, service, tier_name, region, unit, unit_cost, currency, source)
VALUES
  ('SUPABASE', 'PRO_BASE', 'ORG_BASE', 'ap-south-1', 'MONTH', 25.000000, 'USD', 'RECONCILED_CATALOG'),
  ('SUPABASE', 'DATABASE_COMPUTE', 'COMPUTE_SMALL', 'ap-south-1', 'MONTH', 10.000000, 'USD', 'RECONCILED_CATALOG'),
  ('SUPABASE', 'DATABASE_COMPUTE', 'COMPUTE_MEDIUM', 'ap-south-1', 'MONTH', 50.000000, 'USD', 'RECONCILED_CATALOG'),
  ('SUPABASE', 'DATABASE_COMPUTE', 'COMPUTE_LARGE', 'ap-south-1', 'MONTH', 110.000000, 'USD', 'RECONCILED_CATALOG'),
  ('SUPABASE', 'DATABASE_DISK', 'EXTRA_DISK', 'ap-south-1', 'GB_MONTH', 0.125000, 'USD', 'RECONCILED_CATALOG'),
  ('SUPABASE', 'STORAGE', 'EXTRA_STORAGE', 'ap-south-1', 'GB_MONTH', 0.021000, 'USD', 'RECONCILED_CATALOG'),
  ('SUPABASE', 'STORAGE_EGRESS', 'EXTRA_EGRESS', 'ap-south-1', 'GB_EGRESS', 0.090000, 'USD', 'RECONCILED_CATALOG'),
  ('SUPABASE', 'BACKUP_PITR', '7_DAY_PITR', 'ap-south-1', 'MONTH', 100.000000, 'USD', 'RECONCILED_CATALOG'),
  ('CLOUDFLARE', 'R2_STORAGE', 'STANDARD', 'global', 'GB_MONTH', 0.015000, 'USD', 'RECONCILED_CATALOG'),
  ('CLOUDFLARE', 'R2_CLASS_A_OPS', 'MUTATIONS', 'global', 'MILLION_OPS', 4.500000, 'USD', 'RECONCILED_CATALOG'),
  ('CLOUDFLARE', 'R2_CLASS_B_OPS', 'READS', 'global', 'MILLION_OPS', 0.360000, 'USD', 'RECONCILED_CATALOG'),
  ('CLOUDFLARE', 'R2_EGRESS', 'ZERO_EGRESS', 'global', 'GB_EGRESS', 0.000000, 'USD', 'RECONCILED_CATALOG'),
  ('CLOUDFLARE', 'CUSTOM_HOSTNAME', 'SAAS_EXTRA', 'global', 'HOSTNAME_MONTH', 0.100000, 'USD', 'RECONCILED_CATALOG'),
  ('AWS', 'SES_EMAIL', 'TRANSACTIONAL', 'ap-south-1', 'THOUSAND_EMAILS', 0.100000, 'USD', 'RECONCILED_CATALOG'),
  ('ORACLE', 'AMPERE_A1_OCPU', 'COMPUTE_CORE', 'ap-hyderabad-1', 'OCPU_HOUR', 0.010000, 'USD', 'RECONCILED_CATALOG'),
  ('ORACLE', 'AMPERE_A1_RAM', 'COMPUTE_RAM', 'ap-hyderabad-1', 'GB_HOUR', 0.001500, 'USD', 'RECONCILED_CATALOG')
ON CONFLICT DO NOTHING;

-- 3. Shared Supabase Pool Registry
CREATE TABLE IF NOT EXISTS public.shared_pool_registry (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pool_key TEXT UNIQUE NOT NULL,
    provider TEXT NOT NULL DEFAULT 'SUPABASE',
    project_ref TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'ap-south-1',
    status TEXT NOT NULL DEFAULT 'ACTIVE' 
        CHECK (status IN ('ACTIVE', 'WARNING', 'CLOSED_TO_NEW_TENANTS', 'DRAINING', 'DECOMMISSIONED')),
    max_tenants INTEGER NOT NULL DEFAULT 15,
    max_students INTEGER NOT NULL DEFAULT 5000,
    max_concurrency INTEGER NOT NULL DEFAULT 500,
    active_tenants INTEGER NOT NULL DEFAULT 0,
    active_students INTEGER NOT NULL DEFAULT 0,
    db_size_bytes BIGINT NOT NULL DEFAULT 0,
    peak_connections INTEGER NOT NULL DEFAULT 0,
    cpu_utilization_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
    memory_utilization_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed Primary Shared Pool
INSERT INTO public.shared_pool_registry (pool_key, provider, project_ref, status, max_tenants, max_students)
VALUES ('AMS-SHARED-01', 'SUPABASE', 'ams-primary', 'ACTIVE', 15, 5000)
ON CONFLICT (pool_key) DO NOTHING;

-- 4. Tenant Usage Telemetry
CREATE TABLE IF NOT EXISTS public.tenant_usage_telemetry (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    period_start TIMESTAMPTZ NOT NULL,
    period_end TIMESTAMPTZ NOT NULL,
    active_students INTEGER NOT NULL DEFAULT 0,
    peak_concurrency INTEGER NOT NULL DEFAULT 0,
    api_request_count BIGINT NOT NULL DEFAULT 0,
    db_query_count BIGINT NOT NULL DEFAULT 0,
    db_cpu_seconds NUMERIC(10,2) NOT NULL DEFAULT 0,
    db_storage_bytes BIGINT NOT NULL DEFAULT 0,
    object_storage_bytes BIGINT NOT NULL DEFAULT 0,
    storage_egress_bytes BIGINT NOT NULL DEFAULT 0,
    storage_read_ops BIGINT NOT NULL DEFAULT 0,
    storage_write_ops BIGINT NOT NULL DEFAULT 0,
    transactional_emails_sent INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_usage_telemetry_tenant_period 
ON public.tenant_usage_telemetry (tenant_id, period_start, period_end);

-- 5. Tenant Monthly Cost Ledger
CREATE TABLE IF NOT EXISTS public.tenant_monthly_cost_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    billing_month DATE NOT NULL,
    deployment_mode TEXT NOT NULL,
    database_cost_inr NUMERIC(10,2) NOT NULL DEFAULT 0,
    storage_cost_inr NUMERIC(10,2) NOT NULL DEFAULT 0,
    compute_cost_inr NUMERIC(10,2) NOT NULL DEFAULT 0,
    email_cost_inr NUMERIC(10,2) NOT NULL DEFAULT 0,
    shared_allocation_inr NUMERIC(10,2) NOT NULL DEFAULT 0,
    total_internal_cost_inr NUMERIC(10,2) NOT NULL DEFAULT 0,
    total_internal_cost_usd NUMERIC(10,2) NOT NULL DEFAULT 0,
    effective_per_student_month_inr NUMERIC(8,2) NOT NULL DEFAULT 0,
    is_projected BOOLEAN NOT NULL DEFAULT false,
    cost_source TEXT NOT NULL DEFAULT 'CALCULATED' 
        CHECK (cost_source IN ('CALCULATED', 'PROVIDER_API', 'MANUAL', 'INVOICE_IMPORT')),
    calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tenant_monthly_cost_ledger UNIQUE (tenant_id, billing_month, is_projected)
);

CREATE INDEX IF NOT EXISTS idx_tenant_cost_ledger_month 
ON public.tenant_monthly_cost_ledger (billing_month);

-- 6. Tenant Cost Optimization Recommendations
CREATE TABLE IF NOT EXISTS public.tenant_cost_recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    current_tier TEXT NOT NULL,
    recommended_tier TEXT NOT NULL,
    trigger_reason TEXT NOT NULL,
    monthly_saving_inr NUMERIC(10,2) NOT NULL DEFAULT 0,
    implementation_complexity TEXT NOT NULL CHECK (implementation_complexity IN ('LOW', 'MEDIUM', 'HIGH')),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DISMISSED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

