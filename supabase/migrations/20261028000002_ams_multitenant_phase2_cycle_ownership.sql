-- ====================================================================
-- PHASE 2: CYCLE OWNERSHIP + INSTITUTION ADMIN OVERSIGHT + PEER ISOLATION
-- ====================================================================

-- 1. Add owner_admin_id foreign key referencing institution_role_assignments(id)
ALTER TABLE public.academic_cycles
  ADD COLUMN IF NOT EXISTS owner_admin_id UUID
  REFERENCES public.institution_role_assignments(id)
  ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_academic_cycles_owner_admin_id
  ON public.academic_cycles(owner_admin_id);

-- 2. Backfill existing KIIT cycles deterministically to active admin assignment
UPDATE public.academic_cycles c
SET owner_admin_id = ira.id
FROM public.institution_role_assignments ira
WHERE c.institution_id = '11111111-1111-1111-1111-111111111111'
  AND c.created_by_admin_id = ira.user_id
  AND ira.institution_id = c.institution_id
  AND ira.status = 'ACTIVE'
  AND c.owner_admin_id IS NULL;

-- 3. Create table for audited cycle ownership transfers
CREATE TABLE IF NOT EXISTS public.academic_cycle_ownership_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE RESTRICT,
  previous_owner_id UUID NOT NULL REFERENCES public.institution_role_assignments(id) ON DELETE RESTRICT,
  new_owner_id UUID NOT NULL REFERENCES public.institution_role_assignments(id) ON DELETE RESTRICT,
  transferred_by UUID NOT NULL,
  transfer_reason TEXT NOT NULL CHECK (char_length(trim(transfer_reason)) > 0),
  transferred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_acot_cycle_id ON public.academic_cycle_ownership_transfers(cycle_id);
CREATE INDEX IF NOT EXISTS idx_acot_new_owner_id ON public.academic_cycle_ownership_transfers(new_owner_id);
CREATE INDEX IF NOT EXISTS idx_acot_transferred_at ON public.academic_cycle_ownership_transfers(transferred_at);

-- 4. DB trigger to block direct updates to owner_admin_id
CREATE OR REPLACE FUNCTION public.fn_guard_academic_cycle_owner_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF OLD.owner_admin_id IS NOT NULL AND OLD.owner_admin_id IS DISTINCT FROM NEW.owner_admin_id THEN
    IF current_setting('ams.cycle_transfer_in_progress', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Direct update of academic_cycles.owner_admin_id is prohibited. Ownership must be transferred through audited transfer_cycle_ownership operation.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_academic_cycle_owner_immutability ON public.academic_cycles;

CREATE TRIGGER trg_guard_academic_cycle_owner_immutability
BEFORE UPDATE ON public.academic_cycles
FOR EACH ROW
EXECUTE FUNCTION public.fn_guard_academic_cycle_owner_immutability();

-- 5. Canonical Authorization Functions
CREATE OR REPLACE FUNCTION public.can_read_cycle(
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

  FOR v_ira IN 
    SELECT * FROM public.institution_role_assignments 
    WHERE user_id = p_user_id 
      AND institution_id = v_cycle.institution_id 
      AND status = 'ACTIVE'
  LOOP
    -- Super Admin
    IF v_ira.role = 'SUPER_ADMIN' THEN
      RETURN TRUE;
    END IF;

    -- Institution Admin / Super Academic Admin oversight
    IF v_ira.role IN ('INSTITUTION_ADMIN', 'SUPER_ACADEMIC_ADMIN') THEN
      RETURN TRUE;
    END IF;

    -- Cycle Owner
    IF v_cycle.owner_admin_id IS NOT NULL AND v_cycle.owner_admin_id = v_ira.id THEN
      RETURN TRUE;
    END IF;

    -- Legacy fallback
    IF v_cycle.owner_admin_id IS NULL AND v_cycle.created_by_admin_id = p_user_id THEN
      RETURN TRUE;
    END IF;
  END LOOP;

  RETURN FALSE;
END;
$$;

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

  FOR v_ira IN 
    SELECT * FROM public.institution_role_assignments 
    WHERE user_id = p_user_id 
      AND institution_id = v_cycle.institution_id 
      AND status = 'ACTIVE'
  LOOP
    -- Super Admin
    IF v_ira.role = 'SUPER_ADMIN' THEN
      RETURN TRUE;
    END IF;

    -- Cycle Owner only
    IF v_cycle.owner_admin_id IS NOT NULL AND v_cycle.owner_admin_id = v_ira.id THEN
      RETURN TRUE;
    END IF;

    -- Legacy fallback
    IF v_cycle.owner_admin_id IS NULL AND v_cycle.created_by_admin_id = p_user_id THEN
      RETURN TRUE;
    END IF;
  END LOOP;

  RETURN FALSE;
END;
$$;

-- 6. RPC transfer_cycle_ownership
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

  -- 9. Optionally emit to academic_audit_events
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
    -- Table or columns differ; continue safely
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

-- 7. RLS on academic_cycles
ALTER TABLE public.academic_cycles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super Admins full access" ON public.academic_cycles;
DROP POLICY IF EXISTS "Academic Admins manage own cycles" ON public.academic_cycles;
DROP POLICY IF EXISTS "academic_cycles_select_policy" ON public.academic_cycles;
DROP POLICY IF EXISTS "academic_cycles_insert_policy" ON public.academic_cycles;
DROP POLICY IF EXISTS "academic_cycles_update_policy" ON public.academic_cycles;
DROP POLICY IF EXISTS "academic_cycles_delete_policy" ON public.academic_cycles;

-- SELECT policy: Owner, Institution Admin oversight, or Super Admin
CREATE POLICY "academic_cycles_select_policy" ON public.academic_cycles
FOR SELECT TO authenticated
USING (
  can_read_cycle(id, auth.uid())
);

-- INSERT policy: Active admin creating a cycle in their institution
CREATE POLICY "academic_cycles_insert_policy" ON public.academic_cycles
FOR INSERT TO authenticated
WITH CHECK (
  institution_id IN (
    SELECT institution_id FROM public.institution_role_assignments
    WHERE user_id = auth.uid() AND status = 'ACTIVE'
  )
);

-- UPDATE policy: Only Cycle Owner or Super Admin (Institution Admin is denied direct update)
CREATE POLICY "academic_cycles_update_policy" ON public.academic_cycles
FOR UPDATE TO authenticated
USING (
  can_mutate_cycle(id, auth.uid())
)
WITH CHECK (
  can_mutate_cycle(id, auth.uid())
);

-- DELETE policy: Only Cycle Owner or Super Admin
CREATE POLICY "academic_cycles_delete_policy" ON public.academic_cycles
FOR DELETE TO authenticated
USING (
  can_mutate_cycle(id, auth.uid())
);
