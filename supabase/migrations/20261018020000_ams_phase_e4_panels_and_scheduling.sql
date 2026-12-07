-- ====================================================================
-- SKILLLINKR AMS — PHASE E4: PANELS, MULTI-EXAMINER AGGREGATION & SCHEDULING
-- MIGRATION: 20261018020000_ams_phase_e4_panels_and_scheduling.sql
-- ADDITIVE ONLY — STRICTLY ZERO MAIN SKILLLINKR MUTATIONS
-- ====================================================================

-- 1. EVALUATION PANELS (Directory of reusable or cycle-specific panels)
CREATE TABLE IF NOT EXISTS evaluation_panels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'COMPLETED', 'ARCHIVED')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_evaluation_panels_institution ON evaluation_panels(institution_id, cycle_id);

-- 2. EVALUATION PANEL MEMBERS (Directory membership & weights)
CREATE TABLE IF NOT EXISTS evaluation_panel_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  panel_id UUID NOT NULL REFERENCES evaluation_panels(id) ON DELETE CASCADE,
  institution_evaluator_id UUID NOT NULL REFERENCES institution_evaluators(id) ON DELETE RESTRICT,
  evaluator_id UUID NOT NULL REFERENCES evaluators(id) ON DELETE RESTRICT,
  member_role TEXT NOT NULL CHECK (member_role IN ('CHAIR', 'MEMBER')),
  weight NUMERIC CHECK (weight IS NULL OR weight > 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REMOVED')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_panel_evaluator_active
  ON evaluation_panel_members (panel_id, evaluator_id)
  WHERE status = 'ACTIVE';

-- 3. EVALUATION PANEL ASSIGNMENTS (Formal binding of a Panel to a Project Component)
CREATE TABLE IF NOT EXISTS evaluation_panel_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  panel_id UUID NOT NULL REFERENCES evaluation_panels(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE RESTRICT,
  policy_version_id UUID NOT NULL REFERENCES evaluation_policy_versions(id) ON DELETE RESTRICT,
  component_id UUID NOT NULL REFERENCES evaluation_policy_components(id) ON DELETE RESTRICT,
  rubric_version_id UUID REFERENCES academic_evaluation_schemes(id) ON DELETE RESTRICT,
  roster_version_id UUID REFERENCES academic_project_rosters(id) ON DELETE RESTRICT,
  aggregation_method_snapshot TEXT NOT NULL DEFAULT 'AVERAGE',
  status TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('DRAFT', 'ASSIGNED', 'READY', 'AGGREGATED', 'CANCELLED')),
  assigned_by UUID,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_panel_assignment UNIQUE (project_id, component_id, policy_version_id)
);

CREATE INDEX IF NOT EXISTS idx_panel_assignments_project ON evaluation_panel_assignments(project_id, component_id);

-- 4. EVALUATION PANEL ASSIGNMENT MEMBERS (Immutable membership & weight snapshot per project assignment)
CREATE TABLE IF NOT EXISTS evaluation_panel_assignment_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  panel_assignment_id UUID NOT NULL REFERENCES evaluation_panel_assignments(id) ON DELETE CASCADE,
  institution_evaluator_id UUID NOT NULL REFERENCES institution_evaluators(id) ON DELETE RESTRICT,
  evaluator_id UUID NOT NULL REFERENCES evaluators(id) ON DELETE RESTRICT,
  evaluator_assignment_id UUID REFERENCES evaluator_assignments(id) ON DELETE RESTRICT,
  member_role TEXT NOT NULL CHECK (member_role IN ('CHAIR', 'MEMBER')),
  weight NUMERIC CHECK (weight IS NULL OR weight > 0),
  evaluator_name_snapshot TEXT NOT NULL,
  institution_snapshot TEXT NOT NULL,
  department_snapshot TEXT,
  designation_snapshot TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DECLINED', 'REPLACED', 'REMOVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_panel_assign_members ON evaluation_panel_assignment_members(panel_assignment_id);

-- 5. ALTER EVALUATOR_ASSIGNMENTS FOR PANEL LINKING & DECLINE REASON
ALTER TABLE evaluator_assignments
  ADD COLUMN IF NOT EXISTS panel_assignment_id UUID REFERENCES evaluation_panel_assignments(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS decline_reason TEXT;

-- 6. EVALUATION SESSIONS (Formal exam/viva sessions)
CREATE TABLE IF NOT EXISTS evaluation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('OFFLINE', 'ONLINE', 'HYBRID')),
  venue TEXT,
  online_url TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'COMPLETED', 'CANCELLED')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_session_times CHECK (starts_at < ends_at)
);

CREATE INDEX IF NOT EXISTS idx_eval_sessions_institution ON evaluation_sessions(institution_id, cycle_id);

-- 7. EVALUATION SCHEDULE SLOTS (Project-level presentation / viva slots)
CREATE TABLE IF NOT EXISTS evaluation_schedule_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES evaluation_sessions(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE RESTRICT,
  panel_assignment_id UUID REFERENCES evaluation_panel_assignments(id) ON DELETE SET NULL,
  component_id UUID NOT NULL REFERENCES evaluation_policy_components(id) ON DELETE RESTRICT,
  slot_start_at TIMESTAMPTZ NOT NULL,
  slot_end_at TIMESTAMPTZ NOT NULL,
  venue_override TEXT,
  online_url_override TEXT,
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_slot_times CHECK (slot_start_at < slot_end_at)
);

CREATE INDEX IF NOT EXISTS idx_eval_slots_session ON evaluation_schedule_slots(session_id);
CREATE INDEX IF NOT EXISTS idx_eval_slots_project ON evaluation_schedule_slots(project_id, component_id);

-- 8. EVALUATION SCHEDULE HISTORY (Rescheduling and cancellation audit log)
CREATE TABLE IF NOT EXISTS evaluation_schedule_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id UUID NOT NULL REFERENCES evaluation_schedule_slots(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  old_start_at TIMESTAMPTZ,
  old_end_at TIMESTAMPTZ,
  new_start_at TIMESTAMPTZ,
  new_end_at TIMESTAMPTZ,
  reason TEXT,
  actor_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. EVALUATION PANEL RESULTS (Immutable panel component aggregates)
CREATE TABLE IF NOT EXISTS evaluation_panel_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  panel_assignment_id UUID NOT NULL REFERENCES evaluation_panel_assignments(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE RESTRICT,
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL DEFAULT 1,
  policy_version_id UUID NOT NULL REFERENCES evaluation_policy_versions(id) ON DELETE RESTRICT,
  component_id UUID NOT NULL REFERENCES evaluation_policy_components(id) ON DELETE RESTRICT,
  rubric_version_id UUID NOT NULL REFERENCES academic_evaluation_schemes(id) ON DELETE RESTRICT,
  roster_version_id UUID NOT NULL REFERENCES academic_project_rosters(id) ON DELETE RESTRICT,
  aggregation_method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'AGGREGATED' CHECK (status IN ('AGGREGATED', 'BLOCKED')),
  raw_score NUMERIC(8,2),
  rubric_maximum NUMERIC(8,2) NOT NULL,
  maximum_contribution NUMERIC(8,2) NOT NULL,
  normalized_component_contribution NUMERIC(8,2),
  source_fingerprint TEXT NOT NULL,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  calculated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_panel_result_version UNIQUE (panel_assignment_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_panel_results_project ON evaluation_panel_results(project_id, component_id);

-- 10. EVALUATION PANEL RESULT SCORES (Criterion-level aggregates: GROUP or INDIVIDUAL)
CREATE TABLE IF NOT EXISTS evaluation_panel_result_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  panel_result_id UUID NOT NULL REFERENCES evaluation_panel_results(id) ON DELETE RESTRICT,
  criterion_id UUID NOT NULL REFERENCES academic_evaluation_criteria(id) ON DELETE RESTRICT,
  roster_member_id UUID REFERENCES academic_project_roster_members(id) ON DELETE RESTRICT,
  aggregated_score NUMERIC(8,2) NOT NULL,
  criterion_maximum NUMERIC(8,2) NOT NULL,
  aggregation_method TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_panel_result_scores ON evaluation_panel_result_scores(panel_result_id);

-- 11. EVALUATION PANEL RESULT STUDENTS (Per-student panel results & attendance)
CREATE TABLE IF NOT EXISTS evaluation_panel_result_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  panel_result_id UUID NOT NULL REFERENCES evaluation_panel_results(id) ON DELETE RESTRICT,
  roster_member_id UUID NOT NULL REFERENCES academic_project_roster_members(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL,
  attendance_status TEXT NOT NULL CHECK (attendance_status IN ('PRESENT', 'ABSENT', 'WITHHELD')),
  raw_score NUMERIC(8,2),
  normalized_component_contribution NUMERIC(8,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_panel_result_students ON evaluation_panel_result_students(panel_result_id);

-- 12. EVALUATION PANEL RESULT SOURCES (Exact immutable member submissions used)
CREATE TABLE IF NOT EXISTS evaluation_panel_result_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  panel_result_id UUID NOT NULL REFERENCES evaluation_panel_results(id) ON DELETE RESTRICT,
  evaluator_assignment_id UUID NOT NULL REFERENCES evaluator_assignments(id) ON DELETE RESTRICT,
  evaluation_submission_id UUID NOT NULL REFERENCES evaluation_submissions(id) ON DELETE RESTRICT,
  evaluator_id UUID NOT NULL REFERENCES evaluators(id) ON DELETE RESTRICT,
  member_role_snapshot TEXT NOT NULL,
  member_weight_snapshot NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_panel_result_sources ON evaluation_panel_result_sources(panel_result_id);

-- 13. IMMUTABILITY TRIGGER FOR PANEL RESULTS
CREATE OR REPLACE FUNCTION trg_prevent_panel_result_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'PANEL_RESULT_IMMUTABLE: Panel result records are immutable'
    USING ERRCODE = 'P0001';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_panel_results_immutable ON evaluation_panel_results;
CREATE TRIGGER trg_panel_results_immutable
  BEFORE UPDATE OR DELETE ON evaluation_panel_results
  FOR EACH ROW EXECUTE FUNCTION trg_prevent_panel_result_mutation();

DROP TRIGGER IF EXISTS trg_panel_result_scores_immutable ON evaluation_panel_result_scores;
CREATE TRIGGER trg_panel_result_scores_immutable
  BEFORE UPDATE OR DELETE ON evaluation_panel_result_scores
  FOR EACH ROW EXECUTE FUNCTION trg_prevent_panel_result_mutation();

DROP TRIGGER IF EXISTS trg_panel_result_students_immutable ON evaluation_panel_result_students;
CREATE TRIGGER trg_panel_result_students_immutable
  BEFORE UPDATE OR DELETE ON evaluation_panel_result_students
  FOR EACH ROW EXECUTE FUNCTION trg_prevent_panel_result_mutation();

DROP TRIGGER IF EXISTS trg_panel_result_sources_immutable ON evaluation_panel_result_sources;
CREATE TRIGGER trg_panel_result_sources_immutable
  BEFORE UPDATE OR DELETE ON evaluation_panel_result_sources
  FOR EACH ROW EXECUTE FUNCTION trg_prevent_panel_result_mutation();
