-- ====================================================================
-- PHASE 2.1: GLOBAL SUPER ADMIN ACADEMIC MUTATION BOUNDARY
-- ====================================================================

-- 1. Redefine can_mutate_cycle to deny Global Super Admin operational cycle mutation
-- Global Super Admin (SUPER_ADMIN) has platform control-plane authority, but must NOT
-- mutate normal university academic cycles (UPDATE, DELETE, schemes, eligibility, rosters).
CREATE OR REPLACE FUNCTION public.can_mutate_cycle(
  p_cycle_id UUID,
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_cycle RECORD;
  v_ira RECORD;
BEGIN
  IF p_cycle_id IS NULL OR p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_cycle FROM public.academic_cycles WHERE id = p_cycle_id;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  -- Verify active role assignments in the cycle's institution
  FOR v_ira IN 
    SELECT * FROM public.institution_role_assignments 
    WHERE user_id = p_user_id 
      AND institution_id = v_cycle.institution_id 
      AND status = 'ACTIVE'
  LOOP
    -- Note: SUPER_ADMIN and INSTITUTION_ADMIN are explicitly NOT granted mutation rights here.
    -- Control-plane authority and university oversight are read-only for subordinate cycles.

    -- Rightful Cycle Owner only
    IF v_cycle.owner_admin_id IS NOT NULL AND v_cycle.owner_admin_id = v_ira.id THEN
      RETURN TRUE;
    END IF;

    -- Legacy fallback where owner_admin_id is null
    IF v_cycle.owner_admin_id IS NULL AND v_cycle.created_by_admin_id = p_user_id THEN
      RETURN TRUE;
    END IF;
  END LOOP;

  RETURN FALSE;
END;
$$;

-- 2. Ensure transfer_cycle_ownership is restricted to university-level administrators
-- (INSTITUTION_ADMIN and legacy SUPER_ACADEMIC_ADMIN for that institution).
-- Global SUPER_ADMIN cannot directly transfer operational cycle ownership without university role.
CREATE OR REPLACE FUNCTION public.transfer_cycle_ownership(
  p_cycle_id UUID,
  p_new_owner_assignment_id UUID,
  p_reason TEXT,
  p_actor_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_cycle RECORD;
  v_actor_ira RECORD;
  v_new_owner RECORD;
  v_transfer_id UUID;
BEGIN
  -- 1. Validate reason
  IF p_reason IS NULL OR trim(p_reason) = '' THEN
    RAISE EXCEPTION 'Transfer reason is required';
  END IF;

  -- 2. Validate cycle existence
  SELECT * INTO v_cycle FROM public.academic_cycles WHERE id = p_cycle_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Academic cycle % not found', p_cycle_id;
  END IF;

  -- 3. Validate actor assignment: must have ACTIVE INSTITUTION_ADMIN or SUPER_ACADEMIC_ADMIN for this institution
  SELECT * INTO v_actor_ira 
  FROM public.institution_role_assignments 
  WHERE user_id = p_actor_user_id 
    AND institution_id = v_cycle.institution_id 
    AND status = 'ACTIVE'
    AND role IN ('INSTITUTION_ADMIN', 'SUPER_ACADEMIC_ADMIN')
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Actor % is not authorized to transfer cycle ownership in institution %', p_actor_user_id, v_cycle.institution_id;
  END IF;

  -- 4. Validate new owner assignment: must belong to SAME institution, be ACTIVE, and valid admin role
  SELECT * INTO v_new_owner 
  FROM public.institution_role_assignments 
  WHERE id = p_new_owner_assignment_id 
    AND institution_id = v_cycle.institution_id 
    AND status = 'ACTIVE';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'New owner assignment % is invalid, inactive, or belongs to a different institution', p_new_owner_assignment_id;
  END IF;

  IF v_new_owner.role NOT IN ('ACADEMIC_ADMIN', 'BRANCH_ADMIN', 'SUPER_ACADEMIC_ADMIN', 'INSTITUTION_ADMIN') THEN
    RAISE EXCEPTION 'Role % is not eligible for cycle ownership', v_new_owner.role;
  END IF;

  -- 5. Set session variable for trigger bypass
  PERFORM set_config('ams.cycle_transfer_in_progress', 'true', true);

  -- 6. Update academic_cycles
  UPDATE public.academic_cycles
  SET owner_admin_id = p_new_owner_assignment_id
  WHERE id = p_cycle_id;

  -- 7. Reset session variable
  PERFORM set_config('ams.cycle_transfer_in_progress', 'false', true);

  -- 8. Record in audit transfer table
  INSERT INTO public.academic_cycle_ownership_transfers (
    cycle_id,
    previous_owner_id,
    new_owner_id,
    transferred_by,
    transfer_reason,
    transferred_at
  )
  VALUES (
    p_cycle_id,
    v_cycle.owner_admin_id,
    p_new_owner_assignment_id,
    p_actor_user_id,
    trim(p_reason),
    now()
  )
  RETURNING id INTO v_transfer_id;

  -- 9. Emit to academic_audit_events if present
  BEGIN
    INSERT INTO public.academic_audit_events (
      institution_id,
      actor_id,
      action,
      entity_type,
      entity_id,
      details,
      created_at
    ) VALUES (
      v_cycle.institution_id,
      p_actor_user_id,
      'CYCLE_OWNERSHIP_TRANSFERRED',
      'academic_cycle',
      p_cycle_id,
      jsonb_build_object(
        'previous_owner_id', v_cycle.owner_admin_id,
        'new_owner_id', p_new_owner_assignment_id,
        'reason', trim(p_reason),
        'transfer_id', v_transfer_id
      ),
      now()
    );
  EXCEPTION WHEN OTHERS THEN
    -- Continue safely if audit events schema differs
  END;

  RETURN jsonb_build_object(
    'success', true,
    'transfer_id', v_transfer_id,
    'cycle_id', p_cycle_id,
    'previous_owner_id', v_cycle.owner_admin_id,
    'new_owner_id', p_new_owner_assignment_id
  );
END;
$$;
