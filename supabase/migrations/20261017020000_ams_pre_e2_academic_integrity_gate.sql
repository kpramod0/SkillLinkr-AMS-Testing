-- ==============================================================================
-- AMS PRE-E2 ?" ACADEMIC INTEGRITY GATE HARDENING
-- Migration: 20261017020000_ams_pre_e2_academic_integrity_gate.sql
-- ==============================================================================

-- 1. Evaluator Assignment Role Controlled Vocabulary
ALTER TABLE evaluator_assignments
DROP CONSTRAINT IF EXISTS chk_evaluator_assignment_role;

ALTER TABLE evaluator_assignments
ADD CONSTRAINT chk_evaluator_assignment_role CHECK (
  assignment_role IN (
    'INTERNAL_EXAMINER',
    'EXTERNAL_EXAMINER',
    'EXTERNAL_ACADEMIC',
    'INDUSTRY_EXPERT',
    'PANEL_MEMBER',
    'MODERATOR'
  )
);

-- 2. Enhanced Policy Version Immutability (Prevent field mutation, deletion, or unlocking)
CREATE OR REPLACE FUNCTION check_policy_version_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('LOCKED', 'ARCHIVED') THEN
      RAISE EXCEPTION 'POLICY_VERSION_LOCKED: Cannot delete a locked or archived policy version'
        USING ERRCODE = 'P0002';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'ARCHIVED' THEN
    RAISE EXCEPTION 'POLICY_VERSION_LOCKED: Cannot modify an archived policy version'
      USING ERRCODE = 'P0002';
  END IF;

  IF OLD.status = 'LOCKED' THEN
    IF NEW.status NOT IN ('LOCKED', 'ARCHIVED') THEN
      RAISE EXCEPTION 'POLICY_VERSION_LOCKED: Cannot unlock a locked policy version'
        USING ERRCODE = 'P0002';
    END IF;

    IF NEW.maximum_marks IS DISTINCT FROM OLD.maximum_marks
       OR NEW.policy_id IS DISTINCT FROM OLD.policy_id
       OR NEW.version_number IS DISTINCT FROM OLD.version_number
       OR NEW.institution_id IS DISTINCT FROM OLD.institution_id
       OR NEW.cycle_id IS DISTINCT FROM OLD.cycle_id
       OR NEW.display_decimal_places IS DISTINCT FROM OLD.display_decimal_places
       OR NEW.component_rounding_mode IS DISTINCT FROM OLD.component_rounding_mode
       OR NEW.final_rounding_mode IS DISTINCT FROM OLD.final_rounding_mode
    THEN
      RAISE EXCEPTION 'POLICY_VERSION_LOCKED: Cannot modify fields of a locked or archived policy version'
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_policy_version_lock ON evaluation_policy_versions;
CREATE TRIGGER trg_check_policy_version_lock
BEFORE UPDATE OR DELETE ON evaluation_policy_versions
FOR EACH ROW
EXECUTE FUNCTION check_policy_version_lock();

-- 3. Assignment Integrity & Policy Consumption Trigger
CREATE OR REPLACE FUNCTION check_assignment_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_policy_status TEXT;
  v_component_type TEXT;
  v_comp_policy_version_id UUID;
BEGIN
  -- A. Invariant: policy_version_id immutability once created (POLLOCK05)
  IF TG_OP = 'UPDATE' AND OLD.policy_version_id IS DISTINCT FROM NEW.policy_version_id THEN
    RAISE EXCEPTION 'POLICY_BINDING_IMMUTABLE: Evaluator assignment policy_version_id cannot be changed once assigned'
      USING ERRCODE = 'P0006';
  END IF;

  -- B. Validate policy version status & atomic lock on use (POLLOCK01, POLLOCK02, POLLOCK03, POLLOCK04)
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND OLD.policy_version_id IS DISTINCT FROM NEW.policy_version_id) THEN
    SELECT status INTO v_policy_status
    FROM evaluation_policy_versions
    WHERE id = NEW.policy_version_id;

    IF v_policy_status IS NULL THEN
      RAISE EXCEPTION 'POLICY_VERSION_NOT_FOUND: Referenced policy version does not exist'
        USING ERRCODE = 'P0011';
    END IF;

    IF v_policy_status = 'DRAFT' THEN
      RAISE EXCEPTION 'POLICY_VERSION_DRAFT: Cannot assign evaluators to a draft policy version. Policy must be active or locked.'
        USING ERRCODE = 'P0007';
    ELSIF v_policy_status = 'ARCHIVED' THEN
      RAISE EXCEPTION 'POLICY_VERSION_ARCHIVED: Cannot create new assignments for an archived policy version'
        USING ERRCODE = 'P0008';
    ELSIF v_policy_status = 'ACTIVE' THEN
      -- Design A: First assignment atomically locks policy version forever
      UPDATE evaluation_policy_versions
      SET status = 'LOCKED', updated_at = NOW()
      WHERE id = NEW.policy_version_id AND status = 'ACTIVE';
    END IF;
  END IF;

  -- C. Component / Role Compatibility (ROLEINT01 - ROLEINT06)
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND (OLD.component_id IS DISTINCT FROM NEW.component_id OR OLD.assignment_role IS DISTINCT FROM NEW.assignment_role)) THEN
    SELECT component_type, policy_version_id INTO v_component_type, v_comp_policy_version_id
    FROM evaluation_policy_components
    WHERE id = NEW.component_id;

    IF v_component_type IS NULL THEN
      RAISE EXCEPTION 'COMPONENT_NOT_FOUND: Referenced evaluation component does not exist'
        USING ERRCODE = 'P0012';
    END IF;

    IF v_comp_policy_version_id IS DISTINCT FROM NEW.policy_version_id THEN
      RAISE EXCEPTION 'COMPONENT_POLICY_MISMATCH: Component does not belong to the assigned policy version'
        USING ERRCODE = 'P0013';
    END IF;

    -- Block supervisor component through evaluator portal
    IF v_component_type = 'SUPERVISOR' THEN
      RAISE EXCEPTION 'SUPERVISOR_COMPONENT_ISOLATED: Supervisor component evaluation is handled exclusively via Main SkillLinkr and cannot be assigned through evaluator assignments'
        USING ERRCODE = 'P0009';
    END IF;

    -- Block CUSTOM component until explicit policy extension
    IF v_component_type = 'CUSTOM' THEN
      RAISE EXCEPTION 'CUSTOM_COMPONENT_NOT_SUPPORTED: Custom component assignment is not supported in the current policy version'
        USING ERRCODE = 'P0010';
    END IF;

    -- Enforce component-role compatibility
    IF v_component_type = 'INTERNAL_EXAMINER' AND NEW.assignment_role != 'INTERNAL_EXAMINER' THEN
      RAISE EXCEPTION 'ROLE_COMPONENT_INCOMPATIBLE: Component INTERNAL_EXAMINER requires role INTERNAL_EXAMINER, got %', NEW.assignment_role
        USING ERRCODE = 'P0014';
    ELSIF v_component_type = 'EXTERNAL_EXAMINER' AND NEW.assignment_role NOT IN ('EXTERNAL_EXAMINER', 'EXTERNAL_ACADEMIC', 'MODERATOR') THEN
      RAISE EXCEPTION 'ROLE_COMPONENT_INCOMPATIBLE: Component EXTERNAL_EXAMINER requires external evaluator role, got %', NEW.assignment_role
        USING ERRCODE = 'P0014';
    ELSIF v_component_type = 'INDUSTRY' AND NEW.assignment_role != 'INDUSTRY_EXPERT' THEN
      RAISE EXCEPTION 'ROLE_COMPONENT_INCOMPATIBLE: Component INDUSTRY requires role INDUSTRY_EXPERT, got %', NEW.assignment_role
        USING ERRCODE = 'P0014';
    ELSIF v_component_type = 'PANEL' AND NEW.assignment_role != 'PANEL_MEMBER' THEN
      RAISE EXCEPTION 'ROLE_COMPONENT_INCOMPATIBLE: Component PANEL requires role PANEL_MEMBER, got %', NEW.assignment_role
        USING ERRCODE = 'P0014';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_assignment_integrity ON evaluator_assignments;
CREATE TRIGGER trg_check_assignment_integrity
BEFORE INSERT OR UPDATE OF policy_version_id, component_id, assignment_role
ON evaluator_assignments
FOR EACH ROW
EXECUTE FUNCTION check_assignment_integrity();

-- 4. Align consumed policies to LOCKED
UPDATE evaluation_policy_versions
SET status = 'LOCKED', updated_at = NOW()
WHERE status = 'ACTIVE'
  AND id IN (SELECT DISTINCT policy_version_id FROM evaluator_assignments);
