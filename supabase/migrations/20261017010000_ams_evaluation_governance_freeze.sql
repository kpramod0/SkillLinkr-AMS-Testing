-- ==============================================================================
-- AMS PHASE E1.1 — EVALUATION GOVERNANCE FREEZE AUDIT & HARDENING
-- Migration: 20261017010000_ams_evaluation_governance_freeze.sql
-- ==============================================================================

-- 1. Component Immutability under Locked or Archived Policy Versions
CREATE OR REPLACE FUNCTION check_policy_component_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_version_id UUID;
  v_status TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_version_id := OLD.policy_version_id;
  ELSE
    v_version_id := NEW.policy_version_id;
  END IF;

  SELECT status INTO v_status
  FROM evaluation_policy_versions
  WHERE id = v_version_id;

  IF v_status IN ('LOCKED', 'ARCHIVED') THEN
    RAISE EXCEPTION 'POLICY_VERSION_LOCKED: Cannot insert, update, or delete components of a locked or archived policy version'
      USING ERRCODE = 'P0002';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.policy_version_id IS DISTINCT FROM NEW.policy_version_id THEN
    SELECT status INTO v_status
    FROM evaluation_policy_versions
    WHERE id = OLD.policy_version_id;

    IF v_status IN ('LOCKED', 'ARCHIVED') THEN
      RAISE EXCEPTION 'POLICY_VERSION_LOCKED: Cannot move components out of a locked or archived policy version'
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_policy_component_lock ON evaluation_policy_components;
CREATE TRIGGER trg_check_policy_component_lock
BEFORE INSERT OR UPDATE OR DELETE ON evaluation_policy_components
FOR EACH ROW
EXECUTE FUNCTION check_policy_component_lock();

-- 2. Rubric Scheme Lock on Use (Evaluations, Assignments, and Locked Policies)
CREATE OR REPLACE FUNCTION public.trg_lock_scheme_on_use()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_in_use BOOLEAN;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM academic_project_evaluations WHERE scheme_id = OLD.id
        UNION ALL
        SELECT 1 FROM evaluator_assignments WHERE rubric_version_id = OLD.id
        UNION ALL
        SELECT 1 FROM evaluation_policy_components c
        JOIN evaluation_policy_versions pv ON pv.id = c.policy_version_id
        WHERE c.rubric_version_id = OLD.id AND pv.status IN ('ACTIVE', 'LOCKED', 'ARCHIVED')
    ) INTO v_in_use;
    
    IF v_in_use THEN
        RAISE EXCEPTION 'SCHEME_LOCKED_IN_USE: Cannot modify or delete an evaluation rubric scheme that is bound to active assignments or locked policies'
          USING ERRCODE = 'P0004';
    END IF;
    
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$function$;

-- 3. Criteria Lock on Use (Evaluations, Assignments, and Locked Policies)
CREATE OR REPLACE FUNCTION public.trg_lock_criteria_on_use()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_scheme_id UUID;
    v_in_use BOOLEAN;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_scheme_id := OLD.scheme_id;
    ELSE
        v_scheme_id := NEW.scheme_id;
    END IF;

    SELECT EXISTS(
        SELECT 1 FROM academic_project_evaluations WHERE scheme_id = v_scheme_id
        UNION ALL
        SELECT 1 FROM evaluator_assignments WHERE rubric_version_id = v_scheme_id
        UNION ALL
        SELECT 1 FROM evaluation_policy_components c
        JOIN evaluation_policy_versions pv ON pv.id = c.policy_version_id
        WHERE c.rubric_version_id = v_scheme_id AND pv.status IN ('ACTIVE', 'LOCKED', 'ARCHIVED')
    ) INTO v_in_use;

    IF v_in_use THEN
        RAISE EXCEPTION 'SCHEME_LOCKED_IN_USE: Cannot modify criteria for an evaluation rubric scheme that is bound to active assignments or locked policies'
          USING ERRCODE = 'P0004';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS lock_criteria_update ON academic_evaluation_criteria;
CREATE TRIGGER lock_criteria_update
BEFORE INSERT OR UPDATE OR DELETE ON academic_evaluation_criteria
FOR EACH ROW
EXECUTE FUNCTION public.trg_lock_criteria_on_use();

-- 4. Enforce Published Scheme Criteria Immutability (INSERT, UPDATE, DELETE)
CREATE OR REPLACE FUNCTION public.trg_enforce_scheme_immutability()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_scheme_id UUID;
    v_status TEXT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_scheme_id := OLD.scheme_id;
    ELSE
        v_scheme_id := NEW.scheme_id;
    END IF;

    SELECT status INTO v_status FROM academic_evaluation_schemes WHERE id = v_scheme_id;
    IF v_status = 'published' THEN
        RAISE EXCEPTION 'SCHEME_IMMUTABLE: Cannot insert, update, or delete criteria for a published evaluation rubric scheme'
          USING ERRCODE = 'P0005';
    END IF;

    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS immut_scheme_crit ON academic_evaluation_criteria;
CREATE TRIGGER immut_scheme_crit
BEFORE INSERT OR UPDATE OR DELETE ON academic_evaluation_criteria
FOR EACH ROW
EXECUTE FUNCTION public.trg_enforce_scheme_immutability();
