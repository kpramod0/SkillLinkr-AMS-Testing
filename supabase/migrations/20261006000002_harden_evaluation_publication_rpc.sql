-- ============================================================================
-- SkillLinkr AMS — Hardening Evaluation Publication RPC Privileges & Search Path
-- Migration: 20261006000002_harden_evaluation_publication_rpc.sql
-- Description:
--   1. Hardens search_path = '' and fully schema-qualifies all relations.
--   2. Enforces service_role execution context inside the SECURITY DEFINER body.
--   3. Explicitly revokes EXECUTE from PUBLIC, anon, and authenticated.
--   4. Grants EXECUTE strictly to service_role.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.publish_ams_evaluation(
    p_evaluation_id UUID,
    p_admin_auth_user_id UUID,
    p_release_note TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_eval RECORD;
    v_inst_id UUID;
    v_admin_inst_id UUID;
    v_is_super BOOLEAN := false;
    v_release RECORD;
    v_release_id UUID;
    v_published_at TIMESTAMPTZ;
    v_caller_role TEXT;
BEGIN
    -- 0. DEFENSE IN DEPTH: Role & Execution Context Verification
    v_caller_role := COALESCE(
        pg_catalog.current_setting('request.jwt.claim.role', true),
        CURRENT_USER::text
    );

    IF v_caller_role NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN_CALLER_ROLE'
            USING DETAIL = 'Direct execution by non-service roles is strictly forbidden.';
    END IF;

    -- 1. Lock evaluation row to prevent race conditions
    SELECT * INTO v_eval
    FROM public.academic_project_evaluations
    WHERE id = p_evaluation_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'EVALUATION_NOT_FOUND'
            USING DETAIL = 'Project evaluation does not exist.';
    END IF;

    -- 2. Verify status is submitted
    IF v_eval.status != 'submitted' THEN
        RAISE EXCEPTION 'EVALUATION_NOT_SUBMITTED'
            USING DETAIL = 'Evaluation must be in submitted status before publication.';
    END IF;

    -- 3. Retrieve institution from project allocation
    SELECT institution_id INTO v_inst_id
    FROM public.academic_project_allocations
    WHERE id = v_eval.allocation_id;

    IF v_inst_id IS NULL THEN
        RAISE EXCEPTION 'ALLOCATION_INSTITUTION_NOT_FOUND'
            USING DETAIL = 'Could not resolve institution for project allocation.';
    END IF;

    -- 4. Check admin authorization and institutional scope
    SELECT EXISTS (
        SELECT 1 FROM public.academic_super_admin_profiles
        WHERE auth_user_id = p_admin_auth_user_id AND status = 'active'
    ) INTO v_is_super;

    IF NOT v_is_super THEN
        SELECT institution_id INTO v_admin_inst_id
        FROM public.academic_admin_assignments
        WHERE auth_user_id = p_admin_auth_user_id AND status = 'active'
        LIMIT 1;

        IF v_admin_inst_id IS NULL OR v_admin_inst_id != v_inst_id THEN
            RAISE EXCEPTION 'FORBIDDEN_INSTITUTION'
                USING DETAIL = 'Admin does not have active assignment for this evaluation institution.';
        END IF;
    END IF;

    -- 5. Idempotent check: if already published, return existing record
    SELECT * INTO v_release
    FROM public.academic_evaluation_releases
    WHERE project_evaluation_id = p_evaluation_id;

    IF FOUND THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', true,
            'release_id', v_release.id,
            'evaluation_id', p_evaluation_id,
            'published_at', v_release.published_at,
            'status', v_release.status,
            'idempotent', true
        );
    END IF;

    -- 6. Insert publication record
    INSERT INTO public.academic_evaluation_releases (
        project_evaluation_id,
        institution_id,
        published_by_admin_id,
        published_at,
        status,
        release_note
    ) VALUES (
        p_evaluation_id,
        v_inst_id,
        p_admin_auth_user_id,
        pg_catalog.now(),
        'published',
        p_release_note
    )
    RETURNING id, published_at INTO v_release_id, v_published_at;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'release_id', v_release_id,
        'evaluation_id', p_evaluation_id,
        'published_at', v_published_at,
        'status', 'published',
        'idempotent', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Privilege Management: Revoke all execute privileges from public, anon, and authenticated
REVOKE ALL ON FUNCTION public.publish_ams_evaluation(UUID, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_ams_evaluation(UUID, UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.publish_ams_evaluation(UUID, UUID, TEXT) FROM authenticated;

-- Grant EXECUTE exclusively to service_role
GRANT EXECUTE ON FUNCTION public.publish_ams_evaluation(UUID, UUID, TEXT) TO service_role;
