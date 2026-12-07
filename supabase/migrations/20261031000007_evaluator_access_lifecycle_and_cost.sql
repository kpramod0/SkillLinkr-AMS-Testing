-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 7: TEMPORARY EXTERNAL EVALUATOR ACCESS LIFECYCLE & COST METERING
-- Migration: 20261031000007_evaluator_access_lifecycle_and_cost.sql
-- ====================================================================

-- 1. Extend evaluator_assignments with canonical access lifecycle states
ALTER TABLE public.evaluator_assignments
    ADD COLUMN IF NOT EXISTS access_lifecycle_status TEXT NOT NULL DEFAULT 'SCHEDULED'
        CHECK (access_lifecycle_status IN (
            'INVITED',
            'SCHEDULED',
            'ACTIVE',
            'IN_PROGRESS',
            'COMPLETED',
            'EXPIRED',
            'REVOKED'
        )),
    ADD COLUMN IF NOT EXISTS auto_revoke_on_completion BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS access_revoked_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS access_revocation_reason TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_eval_assignments_lifecycle 
ON public.evaluator_assignments(evaluator_id, access_lifecycle_status, view_from, evaluation_end_at);

-- 2. Extend tenant_usage_telemetry with evaluator surge metrics
ALTER TABLE public.tenant_usage_telemetry
    ADD COLUMN IF NOT EXISTS evaluator_session_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS evaluator_storage_reads BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS evaluator_api_calls BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS evaluator_surge_cost_inr NUMERIC(10,2) NOT NULL DEFAULT 0;

-- 3. Automatic Revocation Evaluation Trigger
CREATE OR REPLACE FUNCTION check_evaluator_assignment_expiry()
RETURNS TRIGGER AS $$
BEGIN
    -- Check if assignment has passed its valid window
    IF NEW.access_lifecycle_status IN ('SCHEDULED', 'ACTIVE', 'IN_PROGRESS') THEN
        IF NOW() > NEW.evaluation_end_at THEN
            NEW.access_lifecycle_status := 'EXPIRED';
            NEW.access_revoked_at := NOW();
            NEW.access_revocation_reason := 'EVALUATION_WINDOW_ELAPSED';
        ELSIF NOW() >= NEW.view_from AND NEW.access_lifecycle_status = 'SCHEDULED' THEN
            NEW.access_lifecycle_status := 'ACTIVE';
        END IF;
    END IF;

    -- Check if evaluation is finalized and policy demands immediate revocation
    IF NEW.evaluation_status = 'FINALIZED' AND NEW.auto_revoke_on_completion = true THEN
        IF NEW.access_lifecycle_status <> 'REVOKED' THEN
            NEW.access_lifecycle_status := 'COMPLETED';
            NEW.access_revoked_at := NOW();
            NEW.access_revocation_reason := 'ALL_EVALUATIONS_FINALIZED';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_evaluator_assignment_expiry ON public.evaluator_assignments;
CREATE TRIGGER trg_check_evaluator_assignment_expiry
BEFORE INSERT OR UPDATE ON public.evaluator_assignments
FOR EACH ROW EXECUTE FUNCTION check_evaluator_assignment_expiry();

-- 4. Audit Preservation View (Evaluator History Remains Forever)
CREATE OR REPLACE VIEW public.view_evaluator_audit_history AS
SELECT 
    ea.id AS assignment_id,
    ea.institution_id,
    ea.cycle_id,
    ea.project_id,
    ea.evaluator_id,
    e.normalized_email,
    ie.display_name,
    ie.evaluator_category,
    ea.assignment_role,
    ea.view_from,
    ea.evaluation_start_at,
    ea.evaluation_end_at,
    ea.access_lifecycle_status,
    ea.evaluation_status,
    ea.access_revoked_at,
    ea.access_revocation_reason,
    ea.created_at AS assigned_at
FROM public.evaluator_assignments ea
JOIN public.evaluators e ON e.id = ea.evaluator_id
JOIN public.institution_evaluators ie ON ie.id = ea.institution_evaluator_id;

