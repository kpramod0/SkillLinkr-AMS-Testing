-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 14: TENANT MIGRATION + BACKUP + RESTORE + CUTOVER SAFETY
-- ====================================================================

-- 1. Extend tenant_infrastructure status check to support quiesce and post-cutover source retention
ALTER TABLE public.tenant_infrastructure DROP CONSTRAINT IF EXISTS tenant_infrastructure_status_check;
ALTER TABLE public.tenant_infrastructure
  ADD CONSTRAINT tenant_infrastructure_status_check
  CHECK (status IN (
    'ACTIVE',
    'MIGRATING',
    'MIGRATION_READ_ONLY',
    'MIGRATED_SOURCE_READ_ONLY',
    'DEGRADED',
    'DISABLED'
  ));

-- 2. Create tenant_migration_jobs table (Durable migration orchestrator state)
CREATE TABLE IF NOT EXISTS public.tenant_migration_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  source_deployment_mode TEXT NOT NULL CHECK (source_deployment_mode IN ('SHARED_DB', 'DEDICATED_DB', 'BYOC')),
  target_deployment_mode TEXT NOT NULL CHECK (target_deployment_mode IN ('SHARED_DB', 'DEDICATED_DB', 'BYOC')),
  source_infrastructure_ref TEXT NOT NULL,
  target_infrastructure_ref TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'PENDING',
    'PRECHECK',
    'BACKUP_SOURCE',
    'PREPARE_TARGET',
    'COPY_REFERENCE_PROJECTIONS',
    'COPY_DATA',
    'COPY_STORAGE',
    'VERIFY_TARGET',
    'QUIESCE_SOURCE',
    'FINAL_SYNC',
    'CUTOVER',
    'POST_CUTOVER_VERIFY',
    'COMPLETED',
    'FAILED',
    'ROLLBACK_PENDING',
    'ROLLBACK_IN_PROGRESS',
    'ROLLED_BACK'
  )),
  current_step TEXT NOT NULL DEFAULT 'PENDING',
  attempt_count INT NOT NULL DEFAULT 1,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cutover_started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  rollback_started_at TIMESTAMPTZ,
  rollback_completed_at TIMESTAMPTZ,
  last_error_code TEXT,
  last_error_safe TEXT,
  baseline_manifest_ref JSONB,
  verification_manifest_ref JSONB,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenant_migration_jobs_tenant ON public.tenant_migration_jobs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_migration_jobs_status ON public.tenant_migration_jobs(status);

-- 3. Create tenant_migration_steps table (Durable step tracking)
CREATE TABLE IF NOT EXISTS public.tenant_migration_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.tenant_migration_jobs(id) ON DELETE CASCADE,
  step_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'SKIPPED')),
  attempt INT NOT NULL DEFAULT 1,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  row_count INT,
  checksum TEXT,
  safe_error TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_tenant_migration_steps_job ON public.tenant_migration_steps(job_id, step_name);

-- 4. Create tenant_migration_audit_events table
CREATE TABLE IF NOT EXISTS public.tenant_migration_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  job_id UUID REFERENCES public.tenant_migration_jobs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_id UUID,
  actor_role TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenant_migration_audit_events_tenant ON public.tenant_migration_audit_events(tenant_id, created_at DESC);

-- 5. Ensure evaluation_results exists on shared database
CREATE TABLE IF NOT EXISTS public.evaluation_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.academic_teams(id) ON DELETE CASCADE,
  final_score NUMERIC(5,2) NOT NULL,
  grade TEXT NULL,
  status TEXT NOT NULL DEFAULT 'PUBLISHED',
  finalized_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_evaluation_results_inst ON public.evaluation_results(institution_id);
CREATE INDEX IF NOT EXISTS idx_evaluation_results_team ON public.evaluation_results(team_id);

-- 6. Add dedicated DB compatible columns to evaluation_scores if not present
ALTER TABLE public.evaluation_scores
  ADD COLUMN IF NOT EXISTS institution_id UUID,
  ADD COLUMN IF NOT EXISTS panel_id UUID,
  ADD COLUMN IF NOT EXISTS team_id UUID,
  ADD COLUMN IF NOT EXISTS evaluator_id UUID,
  ADD COLUMN IF NOT EXISTS feedback TEXT;

ALTER TABLE public.evaluation_scores ALTER COLUMN submission_id DROP NOT NULL;
ALTER TABLE public.evaluation_scores ALTER COLUMN criterion_id DROP NOT NULL;

-- Allow multiple panel evaluation scores with null rubric submission fields
ALTER TABLE public.evaluation_scores DROP CONSTRAINT IF EXISTS uq_eval_scores_unique_scope;
ALTER TABLE public.evaluation_scores ADD CONSTRAINT uq_eval_scores_unique_scope UNIQUE (submission_id, criterion_id, roster_member_id);

CREATE INDEX IF NOT EXISTS idx_evaluation_scores_inst ON public.evaluation_scores(institution_id);

-- 7. Update trg_validate_evaluator_score to support panel-based scores
CREATE OR REPLACE FUNCTION trg_validate_evaluator_score()
RETURNS TRIGGER AS $$
DECLARE
  v_rubric_id UUID;
  v_crit_scheme_id UUID;
  v_max_marks NUMERIC(10,4);
  v_scope TEXT;
  v_comp_id UUID;
  v_crit_scope TEXT;
  v_att_status TEXT;
BEGIN
  -- If this is panel-based evaluation score (Phase 12-14 multi-tenant architecture), skip legacy submission rubric check
  IF NEW.panel_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT rubric_version_id, component_id INTO v_rubric_id, v_comp_id
  FROM evaluation_submissions WHERE id = NEW.submission_id;

  SELECT scheme_id, max_marks INTO v_crit_scheme_id, v_max_marks
  FROM academic_evaluation_criteria WHERE id = NEW.criterion_id;

  IF v_crit_scheme_id IS NULL OR v_crit_scheme_id != v_rubric_id THEN
    RAISE EXCEPTION 'INVALID_CRITERION: Criterion does not belong to the assigned rubric';
  END IF;

  IF NEW.score < 0 THEN
    RAISE EXCEPTION 'SCORE_OUT_OF_RANGE: Score cannot be negative';
  END IF;

  IF NEW.score > v_max_marks THEN
    RAISE EXCEPTION 'SCORE_OUT_OF_RANGE: Score % exceeds criterion maximum %', NEW.score, v_max_marks;
  END IF;

  -- Scope validation
  SELECT scoring_scope INTO v_scope
  FROM evaluation_policy_components WHERE id = v_comp_id;

  IF v_scope = 'GROUP' THEN
    IF NEW.roster_member_id IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_SCORE_SCOPE: Group component criterion cannot have a student reference';
    END IF;
  ELSIF v_scope = 'INDIVIDUAL' THEN
    IF NEW.roster_member_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_SCORE_SCOPE: Individual component criterion requires a student reference';
    END IF;
  ELSIF v_scope = 'HYBRID' THEN
    SELECT criterion_scoring_scope INTO v_crit_scope
    FROM evaluation_component_criterion_scopes
    WHERE component_id = v_comp_id AND criterion_id = NEW.criterion_id;

    IF v_crit_scope IS NULL THEN
      RAISE EXCEPTION 'UNMAPPED_HYBRID_CRITERION: Hybrid criterion scope must be configured';
    END IF;

    IF v_crit_scope = 'GROUP' AND NEW.roster_member_id IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_SCORE_SCOPE: Hybrid GROUP criterion cannot have a student reference';
    END IF;

    IF v_crit_scope = 'INDIVIDUAL' AND NEW.roster_member_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_SCORE_SCOPE: Hybrid INDIVIDUAL criterion requires a student reference';
    END IF;
  END IF;

  -- Attendance validation: ABSENT or WITHHELD cannot receive individual score (IND07)
  IF NEW.roster_member_id IS NOT NULL THEN
    SELECT attendance_status INTO v_att_status
    FROM evaluation_submission_students
    WHERE submission_id = NEW.submission_id AND roster_member_id = NEW.roster_member_id;

    IF v_att_status IN ('ABSENT', 'WITHHELD') THEN
      RAISE EXCEPTION 'SCORE_DISALLOWED_FOR_ABSENT: Student is marked % and cannot receive individual criterion marks', v_att_status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
