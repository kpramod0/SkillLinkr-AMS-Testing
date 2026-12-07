-- Multi-Tenant Architecture Phase 13: University-Owned Cloud / BYOC Support
-- Updates constraints and schemas for BYOC deployment mode, infrastructure ownership, and audit trail

-- 1. Allow 'BYOC' in tenants deployment mode
ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_deployment_mode_check;
ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_deployment_mode_check
  CHECK (deployment_mode IN ('SHARED_DB', 'DEDICATED_DB', 'SELF_HOSTED', 'BYOC'));

-- 2. Allow 'BYOC' in provisioning jobs deployment mode
ALTER TABLE public.tenant_provisioning_jobs DROP CONSTRAINT IF EXISTS chk_provisioning_deployment_mode;
ALTER TABLE public.tenant_provisioning_jobs
  ADD CONSTRAINT chk_provisioning_deployment_mode
  CHECK (deployment_mode IN ('SHARED_DB', 'DEDICATED_DB', 'BYOC'));

-- 3. Allow 'AWAITING_INFRASTRUCTURE_CONFIGURATION' in provisioning jobs status
ALTER TABLE public.tenant_provisioning_jobs DROP CONSTRAINT IF EXISTS chk_provisioning_job_status;
ALTER TABLE public.tenant_provisioning_jobs
  ADD CONSTRAINT chk_provisioning_job_status
  CHECK (status IN (
    'PENDING',
    'CREATING_TENANT',
    'CREATING_DATABASE',
    'APPLYING_SCHEMA',
    'CONFIGURING_DOMAIN',
    'CONFIGURING_ADMIN',
    'VERIFYING',
    'ACTIVE',
    'FAILED',
    'AWAITING_INFRASTRUCTURE_CONFIGURATION'
  ));

-- 4. Extend tenant_infrastructure with safe BYOC metadata columns
ALTER TABLE public.tenant_infrastructure
  ADD COLUMN IF NOT EXISTS infrastructure_owner TEXT NOT NULL DEFAULT 'SKILLLINKR';

ALTER TABLE public.tenant_infrastructure DROP CONSTRAINT IF EXISTS chk_infrastructure_owner;
ALTER TABLE public.tenant_infrastructure
  ADD CONSTRAINT chk_infrastructure_owner
  CHECK (infrastructure_owner IN ('SKILLLINKR', 'UNIVERSITY'));

ALTER TABLE public.tenant_infrastructure
  ADD COLUMN IF NOT EXISTS tls_mode TEXT NOT NULL DEFAULT 'DISABLED_LOCAL_ONLY';

ALTER TABLE public.tenant_infrastructure DROP CONSTRAINT IF EXISTS chk_tls_mode;
ALTER TABLE public.tenant_infrastructure
  ADD CONSTRAINT chk_tls_mode
  CHECK (tls_mode IN ('REQUIRED', 'VERIFY_CA', 'VERIFY_FULL', 'DISABLED_LOCAL_ONLY'));

ALTER TABLE public.tenant_infrastructure
  ADD COLUMN IF NOT EXISTS storage_credential_ref TEXT;

ALTER TABLE public.tenant_infrastructure
  ADD COLUMN IF NOT EXISTS endpoint_ref TEXT;

ALTER TABLE public.tenant_infrastructure
  ADD COLUMN IF NOT EXISTS deployment_mode TEXT NOT NULL DEFAULT 'SHARED_DB';

ALTER TABLE public.tenant_infrastructure DROP CONSTRAINT IF EXISTS chk_infra_deployment_mode;
ALTER TABLE public.tenant_infrastructure
  ADD CONSTRAINT chk_infra_deployment_mode
  CHECK (deployment_mode IN ('SHARED_DB', 'DEDICATED_DB', 'BYOC'));

-- 5. Create tenant_infrastructure_audit_events table
CREATE TABLE IF NOT EXISTS public.tenant_infrastructure_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_id UUID,
  actor_role TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_infra_audit_tenant_time
  ON public.tenant_infrastructure_audit_events (tenant_id, occurred_at DESC);
