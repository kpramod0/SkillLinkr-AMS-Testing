-- ====================================================================
-- PHASE E2: UNIVERSITY-READY EVALUATOR MARK ENTRY & SCORING ENGINE
-- ====================================================================

-- 1. HYBRID SCORING MAPPING (Section 14)
CREATE TABLE IF NOT EXISTS evaluation_component_criterion_scopes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component_id UUID NOT NULL REFERENCES evaluation_policy_components(id) ON DELETE CASCADE,
  criterion_id UUID NOT NULL REFERENCES academic_evaluation_criteria(id) ON DELETE RESTRICT,
  criterion_scoring_scope TEXT NOT NULL CHECK (criterion_scoring_scope IN ('GROUP', 'INDIVIDUAL')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_component_criterion_scope UNIQUE (component_id, criterion_id)
);

CREATE OR REPLACE FUNCTION trg_check_criterion_scope_policy_lock()
RETURNS TRIGGER AS $$
DECLARE
  v_version_status TEXT;
BEGIN
  SELECT v.status INTO v_version_status
  FROM evaluation_policy_components c
  JOIN evaluation_policy_versions v ON c.policy_version_id = v.id
  WHERE c.id = COALESCE(NEW.component_id, OLD.component_id);

  IF v_version_status IN ('LOCKED', 'ARCHIVED') THEN
    RAISE EXCEPTION 'POLICY_LOCKED: Cannot mutate criterion scopes of a locked or archived policy';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_criterion_scope_policy_lock ON evaluation_component_criterion_scopes;
CREATE TRIGGER trg_enforce_criterion_scope_policy_lock
BEFORE INSERT OR UPDATE OR DELETE ON evaluation_component_criterion_scopes
FOR EACH ROW EXECUTE FUNCTION trg_check_criterion_scope_policy_lock();

-- 2. EVALUATION SUBMISSIONS TABLE (Sections 15, 16, 17, 48)
CREATE TABLE IF NOT EXISTS evaluation_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES evaluator_assignments(id) ON DELETE RESTRICT,
  revision_number INTEGER NOT NULL DEFAULT 1,
  policy_version_id UUID NOT NULL REFERENCES evaluation_policy_versions(id) ON DELETE RESTRICT,
  component_id UUID NOT NULL REFERENCES evaluation_policy_components(id) ON DELETE RESTRICT,
  rubric_version_id UUID NOT NULL REFERENCES academic_evaluation_schemes(id) ON DELETE RESTRICT,
  roster_version_id UUID NOT NULL REFERENCES academic_project_rosters(id) ON DELETE RESTRICT,
  project_code_snapshot TEXT,
  project_title_snapshot TEXT,
  evaluator_name_snapshot TEXT,
  evaluator_email_snapshot TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED')),
  general_comments TEXT,
  raw_score NUMERIC(10,4),
  rubric_maximum NUMERIC(10,4),
  normalized_component_contribution NUMERIC(10,4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  CONSTRAINT uq_eval_submissions_assignment_revision UNIQUE (assignment_id, revision_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_submissions_single_active_draft 
ON evaluation_submissions (assignment_id) 
WHERE (status = 'DRAFT');

-- 3. STUDENT PARTICIPATION TABLE (Sections 18, 19, 20)
CREATE TABLE IF NOT EXISTS evaluation_submission_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES evaluation_submissions(id) ON DELETE CASCADE,
  roster_member_id UUID NOT NULL REFERENCES academic_project_roster_members(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL,
  student_email TEXT,
  student_name TEXT,
  attendance_status TEXT NOT NULL CHECK (attendance_status IN ('PRESENT', 'ABSENT', 'WITHHELD')),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_eval_submission_roster_member UNIQUE (submission_id, roster_member_id),
  CONSTRAINT chk_withheld_remarks CHECK (
    attendance_status != 'WITHHELD' OR (remarks IS NOT NULL AND length(trim(remarks)) > 0)
  )
);

CREATE OR REPLACE FUNCTION trg_check_submission_student_roster()
RETURNS TRIGGER AS $$
DECLARE
  v_roster_id UUID;
  v_member_roster_id UUID;
BEGIN
  SELECT roster_version_id INTO v_roster_id
  FROM evaluation_submissions WHERE id = NEW.submission_id;

  SELECT roster_id INTO v_member_roster_id
  FROM academic_project_roster_members WHERE id = NEW.roster_member_id;

  IF v_roster_id IS NULL OR v_member_roster_id IS NULL OR v_roster_id != v_member_roster_id THEN
    RAISE EXCEPTION 'INVALID_ROSTER_MEMBER: Roster member does not belong to the frozen roster version of this evaluation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_submission_student_roster ON evaluation_submission_students;
CREATE TRIGGER trg_validate_submission_student_roster
BEFORE INSERT OR UPDATE ON evaluation_submission_students
FOR EACH ROW EXECUTE FUNCTION trg_check_submission_student_roster();

-- 4. EVALUATION SCORES TABLE (Sections 21, 22, 23, 25, 26, 27)
CREATE TABLE IF NOT EXISTS evaluation_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES evaluation_submissions(id) ON DELETE CASCADE,
  criterion_id UUID NOT NULL REFERENCES academic_evaluation_criteria(id) ON DELETE RESTRICT,
  roster_member_id UUID REFERENCES academic_project_roster_members(id) ON DELETE RESTRICT,
  score NUMERIC(10,4) NOT NULL CHECK (score >= 0),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_eval_scores_unique_scope UNIQUE NULLS NOT DISTINCT (submission_id, criterion_id, roster_member_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_scores_group_criterion 
ON evaluation_scores (submission_id, criterion_id) 
WHERE (roster_member_id IS NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_scores_individual_criterion 
ON evaluation_scores (submission_id, criterion_id, roster_member_id) 
WHERE (roster_member_id IS NOT NULL);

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

DROP TRIGGER IF EXISTS trg_validate_evaluator_score_limits ON evaluation_scores;
CREATE TRIGGER trg_validate_evaluator_score_limits
BEFORE INSERT OR UPDATE ON evaluation_scores
FOR EACH ROW EXECUTE FUNCTION trg_validate_evaluator_score();

-- 5. IMMUTABILITY ENFORCEMENT (Sections 40, 41)
CREATE OR REPLACE FUNCTION trg_check_submission_immutability()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT;
  v_sub_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'evaluation_submissions' THEN
    IF OLD.status = 'SUBMITTED' THEN
      RAISE EXCEPTION 'SUBMISSION_IMMUTABLE: Submitted evaluation cannot be modified or deleted';
    END IF;
    RETURN COALESCE(NEW, OLD);
  ELSE
    v_sub_id := COALESCE(NEW.submission_id, OLD.submission_id);
    SELECT status INTO v_status FROM evaluation_submissions WHERE id = v_sub_id;
    IF v_status = 'SUBMITTED' THEN
      RAISE EXCEPTION 'SUBMISSION_IMMUTABLE: Submitted evaluation records cannot be modified or deleted';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eval_submissions_immutability ON evaluation_submissions;
CREATE TRIGGER trg_eval_submissions_immutability
BEFORE UPDATE OR DELETE ON evaluation_submissions
FOR EACH ROW EXECUTE FUNCTION trg_check_submission_immutability();

DROP TRIGGER IF EXISTS trg_eval_students_immutability ON evaluation_submission_students;
CREATE TRIGGER trg_eval_students_immutability
BEFORE INSERT OR UPDATE OR DELETE ON evaluation_submission_students
FOR EACH ROW EXECUTE FUNCTION trg_check_submission_immutability();

DROP TRIGGER IF EXISTS trg_eval_scores_immutability ON evaluation_scores;
CREATE TRIGGER trg_eval_scores_immutability
BEFORE INSERT OR UPDATE OR DELETE ON evaluation_scores
FOR EACH ROW EXECUTE FUNCTION trg_check_submission_immutability();

-- 6. SYNCHRONIZE ASSIGNMENT EVALUATION STATUS (Section 37, 38)
CREATE OR REPLACE FUNCTION trg_sync_assignment_evaluation_status()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'SUBMITTED' AND (OLD IS NULL OR OLD.status != 'SUBMITTED') THEN
    UPDATE evaluator_assignments
    SET evaluation_status = 'SUBMITTED', updated_at = now()
    WHERE id = NEW.assignment_id;
  ELSIF NEW.status = 'DRAFT' AND (OLD IS NULL) THEN
    UPDATE evaluator_assignments
    SET evaluation_status = 'DRAFT', updated_at = now()
    WHERE id = NEW.assignment_id AND evaluation_status = 'NOT_STARTED';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_assignment_eval_status ON evaluation_submissions;
CREATE TRIGGER trg_sync_assignment_eval_status
AFTER INSERT OR UPDATE ON evaluation_submissions
FOR EACH ROW EXECUTE FUNCTION trg_sync_assignment_evaluation_status();

-- 7. ENABLE RLS
ALTER TABLE evaluation_component_criterion_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_submission_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scopes_all_read" ON evaluation_component_criterion_scopes;
CREATE POLICY "scopes_all_read" ON evaluation_component_criterion_scopes FOR SELECT TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "submissions_all_read" ON evaluation_submissions;
CREATE POLICY "submissions_all_read" ON evaluation_submissions FOR SELECT TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "students_all_read" ON evaluation_submission_students;
CREATE POLICY "students_all_read" ON evaluation_submission_students FOR SELECT TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "scores_all_read" ON evaluation_scores;
CREATE POLICY "scores_all_read" ON evaluation_scores FOR SELECT TO authenticated, anon USING (true);
