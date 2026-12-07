-- ==============================================================================
-- AMS PHASE E1 — UNIVERSITY-READY EVALUATION GOVERNANCE FOUNDATION
-- Migration: 20261017000000_ams_evaluation_governance_foundation.sql
-- ==============================================================================

-- 1. Evaluators Directory (Global Identity)
CREATE TABLE IF NOT EXISTS evaluators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  normalized_email TEXT NOT NULL UNIQUE,
  verified_email TEXT NOT NULL,
  auth_user_id UUID UNIQUE,
  global_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (global_status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  first_login_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evaluators_normalized_email ON evaluators(normalized_email);
CREATE INDEX IF NOT EXISTS idx_evaluators_auth_user_id ON evaluators(auth_user_id);

-- 2. Institution Evaluator Directory (Institutional Relationship)
CREATE TABLE IF NOT EXISTS institution_evaluators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  evaluator_id UUID NOT NULL REFERENCES evaluators(id) ON DELETE RESTRICT,
  display_name TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  department TEXT,
  designation TEXT,
  evaluator_category TEXT NOT NULL CHECK (evaluator_category IN (
    'INTERNAL_EXAMINER',
    'EXTERNAL_EXAMINER',
    'EXTERNAL_ACADEMIC',
    'INDUSTRY_EXPERT',
    'PANEL_MEMBER',
    'MODERATOR'
  )),
  expertise JSONB NOT NULL DEFAULT '[]'::jsonb,
  local_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (local_status IN ('ACTIVE', 'INACTIVE')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_institution_evaluators UNIQUE (institution_id, evaluator_id)
);

CREATE INDEX IF NOT EXISTS idx_inst_evaluators_inst ON institution_evaluators(institution_id);
CREATE INDEX IF NOT EXISTS idx_inst_evaluators_eval ON institution_evaluators(evaluator_id);

-- 3. Evaluation Policies
CREATE TABLE IF NOT EXISTS evaluation_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eval_policies_inst ON evaluation_policies(institution_id);
CREATE INDEX IF NOT EXISTS idx_eval_policies_cycle ON evaluation_policies(cycle_id);

-- 4. Evaluation Policy Versions
CREATE TABLE IF NOT EXISTS evaluation_policy_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES evaluation_policies(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL DEFAULT 1,
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  maximum_marks NUMERIC(10,4) NOT NULL CHECK (maximum_marks > 0),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'LOCKED', 'ARCHIVED')),
  display_decimal_places INTEGER NOT NULL DEFAULT 2,
  component_rounding_mode TEXT NOT NULL DEFAULT 'HALF_UP' CHECK (component_rounding_mode IN ('NONE', 'HALF_UP', 'CEIL', 'FLOOR')),
  final_rounding_mode TEXT NOT NULL DEFAULT 'HALF_UP' CHECK (final_rounding_mode IN ('NONE', 'HALF_UP', 'CEIL', 'FLOOR')),
  effective_from TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_policy_version UNIQUE (policy_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_policy_versions_policy ON evaluation_policy_versions(policy_id);
CREATE INDEX IF NOT EXISTS idx_policy_versions_inst ON evaluation_policy_versions(institution_id);

-- 5. Evaluation Policy Components
CREATE TABLE IF NOT EXISTS evaluation_policy_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_version_id UUID NOT NULL REFERENCES evaluation_policy_versions(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  component_type TEXT NOT NULL CHECK (component_type IN (
    'SUPERVISOR',
    'INTERNAL_EXAMINER',
    'EXTERNAL_EXAMINER',
    'PANEL',
    'INDUSTRY',
    'CUSTOM'
  )),
  maximum_contribution NUMERIC(10,4) NOT NULL CHECK (maximum_contribution > 0),
  rubric_version_id UUID REFERENCES academic_evaluation_schemes(id) ON DELETE RESTRICT,
  scoring_scope TEXT NOT NULL DEFAULT 'GROUP' CHECK (scoring_scope IN ('GROUP', 'INDIVIDUAL', 'HYBRID')),
  aggregation_method TEXT NOT NULL DEFAULT 'WEIGHTED_SUM',
  required BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 1,
  minimum_required NUMERIC(10,4),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_policy_components_pv ON evaluation_policy_components(policy_version_id);

-- 6. Evaluator Assignments
CREATE TABLE IF NOT EXISTS evaluator_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE RESTRICT,
  institution_evaluator_id UUID NOT NULL REFERENCES institution_evaluators(id) ON DELETE RESTRICT,
  evaluator_id UUID NOT NULL REFERENCES evaluators(id) ON DELETE RESTRICT,
  policy_version_id UUID NOT NULL REFERENCES evaluation_policy_versions(id) ON DELETE RESTRICT,
  component_id UUID NOT NULL REFERENCES evaluation_policy_components(id) ON DELETE RESTRICT,
  roster_version_id UUID NOT NULL REFERENCES academic_project_rosters(id) ON DELETE RESTRICT,
  rubric_version_id UUID REFERENCES academic_evaluation_schemes(id) ON DELETE RESTRICT,
  assignment_role TEXT NOT NULL,
  maximum_contribution_snapshot NUMERIC(10,4) NOT NULL,
  
  -- Historical affiliation snapshot (Section 10)
  evaluator_name_snapshot TEXT NOT NULL,
  institution_snapshot TEXT NOT NULL,
  department_snapshot TEXT,
  designation_snapshot TEXT,

  -- Dual time windows (Section 20 & 21)
  view_from TIMESTAMPTZ NOT NULL,
  evaluation_start_at TIMESTAMPTZ NOT NULL,
  evaluation_end_at TIMESTAMPTZ NOT NULL,

  -- Granular material permissions (Section 22)
  can_view_project_summary BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_final_report BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_repository BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_milestones BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_progress BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_previous_reviews BOOLEAN NOT NULL DEFAULT FALSE,

  -- Appointment vs Evaluation status (Section 19)
  appointment_status TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK (appointment_status IN ('ASSIGNED', 'ACCEPTED', 'DECLINED', 'REVOKED')),
  evaluation_status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (evaluation_status IN ('NOT_STARTED', 'DRAFT', 'SUBMITTED', 'RETURNED', 'RESUBMITTED', 'FINALIZED')),

  assigned_by UUID,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  declined_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID,
  revoked_reason TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Validation: Time windows (Section 21)
  CONSTRAINT chk_eval_assignment_time_windows CHECK (view_from <= evaluation_start_at AND evaluation_start_at < evaluation_end_at),
  -- Uniqueness: multiple components on same project supported, but not identical component twice (Section 24 & 25)
  CONSTRAINT uq_eval_assignment_component UNIQUE (project_id, evaluator_id, component_id, policy_version_id)
);

CREATE INDEX IF NOT EXISTS idx_eval_assignments_inst ON evaluator_assignments(institution_id);
CREATE INDEX IF NOT EXISTS idx_eval_assignments_proj ON evaluator_assignments(project_id);
CREATE INDEX IF NOT EXISTS idx_eval_assignments_eval ON evaluator_assignments(evaluator_id);
CREATE INDEX IF NOT EXISTS idx_eval_assignments_comp ON evaluator_assignments(component_id);
CREATE INDEX IF NOT EXISTS idx_eval_assignments_roster ON evaluator_assignments(roster_version_id);

-- 7. Conflict of Interest Trigger (Section 23 & 39)
CREATE OR REPLACE FUNCTION check_evaluator_supervisor_conflict()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_supervisor_id UUID;
  v_supervisor_email TEXT;
  v_evaluator_email TEXT;
  v_comp_type TEXT;
BEGIN
  -- 1. Get supervisor external_user_id for this project
  SELECT faculty_id INTO v_supervisor_id
  FROM academic_project_allocations
  WHERE id = NEW.project_id;

  IF v_supervisor_id IS NOT NULL THEN
    -- Look up supervisor verified email
    SELECT LOWER(TRIM(verified_email)) INTO v_supervisor_email
    FROM external_users
    WHERE id = v_supervisor_id;

    -- Look up evaluator normalized email
    SELECT LOWER(TRIM(normalized_email)) INTO v_evaluator_email
    FROM evaluators
    WHERE id = NEW.evaluator_id;

    -- Look up component type
    SELECT component_type INTO v_comp_type
    FROM evaluation_policy_components
    WHERE id = NEW.component_id;

    -- If emails match and component is NOT SUPERVISOR, or role is non-supervisor, reject!
    IF v_supervisor_email IS NOT NULL AND v_evaluator_email IS NOT NULL AND v_supervisor_email = v_evaluator_email THEN
      IF v_comp_type != 'SUPERVISOR' OR NEW.assignment_role NOT IN ('SUPERVISOR') THEN
        RAISE EXCEPTION 'SUPERVISOR_EVALUATOR_CONFLICT: Project supervisor cannot be assigned as non-supervisor evaluator for the same project'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_evaluator_supervisor_conflict ON evaluator_assignments;
CREATE TRIGGER trg_check_evaluator_supervisor_conflict
BEFORE INSERT OR UPDATE OF project_id, evaluator_id, component_id, assignment_role
ON evaluator_assignments
FOR EACH ROW
EXECUTE FUNCTION check_evaluator_supervisor_conflict();

-- 8. Immutability Trigger for Locked Policy Versions (Section 12 & 46)
CREATE OR REPLACE FUNCTION check_policy_version_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status IN ('LOCKED', 'ARCHIVED') AND NEW.status = OLD.status THEN
    RAISE EXCEPTION 'POLICY_VERSION_LOCKED: Cannot modify a locked or archived policy version'
      USING ERRCODE = 'P0002';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_policy_version_lock ON evaluation_policy_versions;
CREATE TRIGGER trg_check_policy_version_lock
BEFORE UPDATE ON evaluation_policy_versions
FOR EACH ROW
EXECUTE FUNCTION check_policy_version_lock();

-- 9. Email Immutability Trigger for Linked Evaluators (Section 45)
CREATE OR REPLACE FUNCTION check_evaluator_email_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.auth_user_id IS NOT NULL AND (OLD.normalized_email != NEW.normalized_email OR OLD.verified_email != NEW.verified_email) THEN
    RAISE EXCEPTION 'EVALUATOR_EMAIL_LOCKED: Verified login email cannot be changed once auth identity is linked'
      USING ERRCODE = 'P0003';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_evaluator_email_immutability ON evaluators;
CREATE TRIGGER trg_check_evaluator_email_immutability
BEFORE UPDATE OF normalized_email, verified_email ON evaluators
FOR EACH ROW
EXECUTE FUNCTION check_evaluator_email_immutability();

-- 10. RLS & Security Helpers
ALTER TABLE evaluators ENABLE ROW LEVEL SECURITY;
ALTER TABLE institution_evaluators ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_policy_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluator_assignments ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.get_evaluator_id() RETURNS UUID
LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  SELECT id FROM evaluators
  WHERE auth_user_id = auth.uid() AND global_status = 'ACTIVE'
  LIMIT 1;
$$;

-- Super Admin Policies
DROP POLICY IF EXISTS "Super Admins evaluators" ON evaluators;
CREATE POLICY "Super Admins evaluators" ON evaluators FOR ALL USING (public.is_super_admin());

DROP POLICY IF EXISTS "Super Admins inst evaluators" ON institution_evaluators;
CREATE POLICY "Super Admins inst evaluators" ON institution_evaluators FOR ALL USING (public.is_super_admin());

DROP POLICY IF EXISTS "Super Admins policies" ON evaluation_policies;
CREATE POLICY "Super Admins policies" ON evaluation_policies FOR ALL USING (public.is_super_admin());

DROP POLICY IF EXISTS "Super Admins policy versions" ON evaluation_policy_versions;
CREATE POLICY "Super Admins policy versions" ON evaluation_policy_versions FOR ALL USING (public.is_super_admin());

DROP POLICY IF EXISTS "Super Admins policy components" ON evaluation_policy_components;
CREATE POLICY "Super Admins policy components" ON evaluation_policy_components FOR ALL USING (public.is_super_admin());

DROP POLICY IF EXISTS "Super Admins assignments" ON evaluator_assignments;
CREATE POLICY "Super Admins assignments" ON evaluator_assignments FOR ALL USING (public.is_super_admin());

-- Academic Admin Policies (Scoped to institution)
DROP POLICY IF EXISTS "Academic Admin inst evaluators" ON institution_evaluators;
CREATE POLICY "Academic Admin inst evaluators" ON institution_evaluators FOR ALL
USING (institution_id = public.get_admin_institution_id());

DROP POLICY IF EXISTS "Academic Admin policies" ON evaluation_policies;
CREATE POLICY "Academic Admin policies" ON evaluation_policies FOR ALL
USING (institution_id = public.get_admin_institution_id());

DROP POLICY IF EXISTS "Academic Admin policy versions" ON evaluation_policy_versions;
CREATE POLICY "Academic Admin policy versions" ON evaluation_policy_versions FOR ALL
USING (institution_id = public.get_admin_institution_id());

DROP POLICY IF EXISTS "Academic Admin policy components" ON evaluation_policy_components;
CREATE POLICY "Academic Admin policy components" ON evaluation_policy_components FOR ALL
USING (EXISTS (
  SELECT 1 FROM evaluation_policy_versions pv
  WHERE pv.id = evaluation_policy_components.policy_version_id
  AND pv.institution_id = public.get_admin_institution_id()
));

DROP POLICY IF EXISTS "Academic Admin assignments" ON evaluator_assignments;
CREATE POLICY "Academic Admin assignments" ON evaluator_assignments FOR ALL
USING (institution_id = public.get_admin_institution_id());

-- Evaluator Policies (Strictly own records)
DROP POLICY IF EXISTS "Evaluator select self" ON evaluators;
CREATE POLICY "Evaluator select self" ON evaluators FOR SELECT
USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Evaluator select inst evaluator" ON institution_evaluators;
CREATE POLICY "Evaluator select inst evaluator" ON institution_evaluators FOR SELECT
USING (evaluator_id = public.get_evaluator_id());

DROP POLICY IF EXISTS "Evaluator select assignments" ON evaluator_assignments;
CREATE POLICY "Evaluator select assignments" ON evaluator_assignments FOR SELECT
USING (evaluator_id = public.get_evaluator_id());
