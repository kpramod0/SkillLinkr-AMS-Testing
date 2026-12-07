-- ====================================================================
-- SKILLLINKR AMS — PHASE E5 MIGRATION
-- UNIVERSITY-READY MODERATION, CORRECTION GOVERNANCE,
-- RESULT FINALIZATION & CONTROLLED INSTITUTIONAL PUBLICATION
-- ====================================================================

-- 1. Evaluator Assignments Additive Columns for Correction Window
ALTER TABLE evaluator_assignments 
  ADD COLUMN IF NOT EXISTS correction_start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS correction_end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS correction_reason TEXT,
  ADD COLUMN IF NOT EXISTS correction_requested_by UUID,
  ADD COLUMN IF NOT EXISTS correction_requested_at TIMESTAMPTZ;

-- 2. Evaluation Submissions Additive Columns for Correction Lineage
ALTER TABLE evaluation_submissions 
  ADD COLUMN IF NOT EXISTS previous_submission_id UUID REFERENCES evaluation_submissions(id),
  ADD COLUMN IF NOT EXISTS correction_reason TEXT;

-- 3. Evaluation Correction History (Audit Trail)
CREATE TABLE IF NOT EXISTS evaluation_correction_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES evaluator_assignments(id) ON DELETE RESTRICT,
  original_submission_id UUID NOT NULL REFERENCES evaluation_submissions(id) ON DELETE RESTRICT,
  correction_submission_id UUID REFERENCES evaluation_submissions(id) ON DELETE RESTRICT,
  requested_by UUID NOT NULL,
  reason TEXT NOT NULL,
  correction_start_at TIMESTAMPTZ NOT NULL,
  correction_end_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- 4. Moderation Configurations (Versioned)
CREATE TABLE IF NOT EXISTS evaluation_moderation_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  policy_version_id UUID NOT NULL REFERENCES evaluation_policy_versions(id) ON DELETE RESTRICT,
  version_number INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'LOCKED', 'ARCHIVED')),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_eval_mod_config_version UNIQUE (institution_id, cycle_id, policy_version_id, version_number)
);

-- 5. Moderation Rules
CREATE TABLE IF NOT EXISTS evaluation_moderation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moderation_config_id UUID NOT NULL REFERENCES evaluation_moderation_configs(id) ON DELETE RESTRICT,
  rule_type TEXT NOT NULL CHECK (rule_type IN ('COMPONENT_DIFFERENCE', 'PANEL_MEMBER_SPREAD')),
  threshold NUMERIC(6, 2) NOT NULL CHECK (threshold > 0),
  severity TEXT NOT NULL DEFAULT 'REVIEW_REQUIRED' CHECK (severity IN ('WARNING', 'REVIEW_REQUIRED')),
  action TEXT NOT NULL DEFAULT 'REVIEW_REQUIRED',
  scope TEXT NOT NULL DEFAULT 'PROJECT' CHECK (scope IN ('PROJECT', 'STUDENT')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- 6. Moderation Cases
CREATE TABLE IF NOT EXISTS evaluation_moderation_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE RESTRICT,
  result_version_id UUID NOT NULL REFERENCES evaluation_result_versions(id) ON DELETE RESTRICT,
  moderation_config_id UUID NOT NULL REFERENCES evaluation_moderation_configs(id) ON DELETE RESTRICT,
  rule_id UUID REFERENCES evaluation_moderation_rules(id) ON DELETE RESTRICT,
  case_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'REVIEW_REQUIRED',
  detected_value NUMERIC(6, 2) NOT NULL,
  threshold_snapshot NUMERIC(6, 2) NOT NULL,
  student_id UUID,
  roster_member_id UUID,
  component_id UUID,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'CANCELLED')),
  resolution_type TEXT CHECK (resolution_type IN ('ACCEPT_AS_IS', 'RETURN_SOURCE_FOR_CORRECTION', 'WITHHOLD_RESULT')),
  resolution_reason TEXT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  opened_by UUID,
  resolved_at TIMESTAMPTZ,
  resolved_by UUID,
  case_fingerprint TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_eval_mod_case_fingerprint UNIQUE (result_version_id, rule_id, case_fingerprint)
);

-- 7. Evaluation Result Finalizations
CREATE TABLE IF NOT EXISTS evaluation_result_finalizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE RESTRICT,
  result_version_id UUID NOT NULL REFERENCES evaluation_result_versions(id) ON DELETE RESTRICT,
  finalization_version INT NOT NULL DEFAULT 1,
  decision_status TEXT NOT NULL DEFAULT 'FINALIZED' CHECK (decision_status IN ('FINALIZED', 'WITHHELD', 'REJECTED')),
  finalized_by UUID NOT NULL,
  finalized_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  finalization_reason TEXT,
  authority_snapshot TEXT NOT NULL DEFAULT 'ACADEMIC_ADMIN',
  is_current BOOLEAN NOT NULL DEFAULT true,
  superseded_by_id UUID REFERENCES evaluation_result_finalizations(id),
  superseded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_eval_finalization_project_version UNIQUE (project_id, finalization_version),
  CONSTRAINT uq_eval_finalization_result_version UNIQUE (result_version_id)
);

-- 8. Evaluation Result Finalization Students (Per-Student Official Status)
CREATE TABLE IF NOT EXISTS evaluation_result_finalization_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  finalization_id UUID NOT NULL REFERENCES evaluation_result_finalizations(id) ON DELETE RESTRICT,
  result_student_id UUID NOT NULL REFERENCES evaluation_result_students(id) ON DELETE RESTRICT,
  roster_member_id UUID NOT NULL,
  student_id UUID NOT NULL,
  official_status TEXT NOT NULL CHECK (official_status IN ('FINALIZED', 'ABSENT', 'WITHHELD', 'INCOMPLETE')),
  official_total NUMERIC(6, 2),
  official_percentage NUMERIC(6, 2),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_eval_fin_student_member UNIQUE (finalization_id, roster_member_id)
);

-- 9. Evaluation Result Publications (Controlled Institutional Publication INSIDE AMS)
CREATE TABLE IF NOT EXISTS evaluation_result_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE RESTRICT,
  finalization_id UUID NOT NULL REFERENCES evaluation_result_finalizations(id) ON DELETE RESTRICT,
  publication_version INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED', 'WITHDRAWN', 'SUPERSEDED')),
  published_by UUID NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  publication_note TEXT,
  withdrawal_reason TEXT,
  withdrawn_by UUID,
  withdrawn_at TIMESTAMPTZ,
  is_current BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_eval_publication_project_version UNIQUE (project_id, publication_version),
  CONSTRAINT uq_eval_publication_finalization UNIQUE (finalization_id)
);

-- ====================================================================
-- IMMUTABILITY TRIGGERS
-- ====================================================================

-- Immutability for Moderation Rules when Config is Locked
CREATE OR REPLACE FUNCTION trg_check_moderation_rule_immutability()
RETURNS trigger AS $$
DECLARE
  v_status TEXT;
BEGIN
  SELECT status INTO v_status FROM evaluation_moderation_configs 
  WHERE id = COALESCE(OLD.moderation_config_id, NEW.moderation_config_id);
  
  IF v_status = 'LOCKED' OR v_status = 'ARCHIVED' THEN
    RAISE EXCEPTION 'MODERATION_RULE_LOCKED: Cannot insert, modify or delete rules for locked moderation configuration';
  END IF;
  
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eval_moderation_rules_immutability ON evaluation_moderation_rules;
CREATE TRIGGER trg_eval_moderation_rules_immutability
BEFORE INSERT OR UPDATE OR DELETE ON evaluation_moderation_rules
FOR EACH ROW EXECUTE FUNCTION trg_check_moderation_rule_immutability();

-- Immutability for Finalizations (Prevent Mutation, Allow only Supersession columns)
CREATE OR REPLACE FUNCTION trg_prevent_finalization_mutation()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'FINALIZATION_IMMUTABLE: Official result finalization records cannot be deleted';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Only allow supersession pointer updates (is_current, superseded_by_id, superseded_at)
    IF OLD.result_version_id != NEW.result_version_id OR
       OLD.decision_status != NEW.decision_status OR
       OLD.finalized_by != NEW.finalized_by OR
       OLD.finalized_at != NEW.finalized_at OR
       OLD.finalization_version != NEW.finalization_version OR
       OLD.project_id != NEW.project_id THEN
      RAISE EXCEPTION 'FINALIZATION_IMMUTABLE: Core finalization attributes are strictly immutable';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eval_finalization_immutability ON evaluation_result_finalizations;
CREATE TRIGGER trg_eval_finalization_immutability
BEFORE UPDATE OR DELETE ON evaluation_result_finalizations
FOR EACH ROW EXECUTE FUNCTION trg_prevent_finalization_mutation();

-- Strict Immutability for Finalization Student Records
CREATE OR REPLACE FUNCTION trg_prevent_finalization_students_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'FINALIZATION_STUDENT_IMMUTABLE: Student finalization records are strictly immutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eval_fin_students_immutability ON evaluation_result_finalization_students;
CREATE TRIGGER trg_eval_fin_students_immutability
BEFORE UPDATE OR DELETE ON evaluation_result_finalization_students
FOR EACH ROW EXECUTE FUNCTION trg_prevent_finalization_students_mutation();

-- Immutability for Publications (Prevent Mutation, Allow only Withdrawal/Supersession fields)
CREATE OR REPLACE FUNCTION trg_prevent_publication_mutation()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'PUBLICATION_IMMUTABLE: Official publication records cannot be deleted';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Only allow status transition (PUBLISHED -> WITHDRAWN / SUPERSEDED) and withdrawal metadata
    IF OLD.finalization_id != NEW.finalization_id OR
       OLD.publication_version != NEW.publication_version OR
       OLD.published_by != NEW.published_by OR
       OLD.published_at != NEW.published_at OR
       OLD.project_id != NEW.project_id THEN
      RAISE EXCEPTION 'PUBLICATION_IMMUTABLE: Core publication attributes are strictly immutable';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eval_publication_immutability ON evaluation_result_publications;
CREATE TRIGGER trg_eval_publication_immutability
BEFORE UPDATE OR DELETE ON evaluation_result_publications
FOR EACH ROW EXECUTE FUNCTION trg_prevent_publication_mutation();
