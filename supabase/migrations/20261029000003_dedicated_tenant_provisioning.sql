-- Multi-Tenant Architecture Phase 12: Dedicated Database Provisioning Support
-- Updates tenant_provisioning_jobs to allow DEDICATED_DB deployment mode

ALTER TABLE public.tenant_provisioning_jobs DROP CONSTRAINT IF EXISTS chk_provisioning_deployment_mode;

ALTER TABLE public.tenant_provisioning_jobs
  ADD CONSTRAINT chk_provisioning_deployment_mode
  CHECK (deployment_mode IN ('SHARED_DB', 'DEDICATED_DB'));
