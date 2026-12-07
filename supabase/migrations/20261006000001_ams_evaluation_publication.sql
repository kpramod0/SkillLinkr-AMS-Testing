-- ====================================================================
-- MIGRATION: 20261006000001_ams_evaluation_publication.sql
-- Module: AMS Academic Evaluation Authority - Batch 3 Result Publication
-- Description:
--   1. Creates academic_evaluation_releases table with unique FK to academic_project_evaluations
--   2. Enforces institutional isolation for Academic Admins
--   3. Implements atomic publish_ams_evaluation RPC with status checking and idempotency
--   4. Adds immutability trigger to protect published evaluation releases
--   5. Configures Row Level Security
-- ====================================================================

-- 1. Table: academic_evaluation_releases
CREATE TABLE IF NOT EXISTS academic_evaluation_releases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_evaluation_id UUID NOT NULL UNIQUE REFERENCES academic_project_evaluations(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
    published_by_admin_id UUID NOT NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'revoked')),
    release_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indices
CREATE INDEX IF NOT EXISTS idx_eval_releases_inst ON academic_evaluation_releases(institution_id);
CREATE INDEX IF NOT EXISTS idx_eval_releases_status ON academic_evaluation_releases(status);

-- 2. Row Level Security
ALTER TABLE academic_evaluation_releases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Academic Admins view own institution releases" ON academic_evaluation_releases;
CREATE POLICY "Academic Admins view own institution releases"
  ON academic_evaluation_releases FOR SELECT
  USING (
    institution_id = get_admin_institution_id() OR is_super_admin()
  );

DROP POLICY IF EXISTS "Super Admins full access to releases" ON academic_evaluation_releases;
CREATE POLICY "Super Admins full access to releases"
  ON academic_evaluation_releases FOR ALL
  USING (is_super_admin());

-- 3. Trigger for Release Immutability
CREATE OR REPLACE FUNCTION ams_enforce_release_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.status = 'published' AND NEW.status != 'published' THEN
            RAISE EXCEPTION 'RELEASE_IMMUTABLE: Published evaluation releases cannot be modified or revoked.';
        END IF;
        IF OLD.project_evaluation_id != NEW.project_evaluation_id OR OLD.institution_id != NEW.institution_id THEN
            RAISE EXCEPTION 'RELEASE_IMMUTABLE: Cannot change project evaluation or institution on release.';
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'RELEASE_IMMUTABLE: Published evaluation releases cannot be deleted.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_release_immutability ON academic_evaluation_releases;
CREATE TRIGGER trg_enforce_release_immutability
  BEFORE UPDATE OR DELETE ON academic_evaluation_releases
  FOR EACH ROW
  EXECUTE FUNCTION ams_enforce_release_immutability();

-- 4. Atomic RPC: publish_ams_evaluation
CREATE OR REPLACE FUNCTION publish_ams_evaluation(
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
BEGIN
    -- 1. Lock evaluation row to prevent race conditions
    SELECT * INTO v_eval
    FROM academic_project_evaluations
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
    FROM academic_project_allocations
    WHERE id = v_eval.allocation_id;

    IF v_inst_id IS NULL THEN
        RAISE EXCEPTION 'ALLOCATION_INSTITUTION_NOT_FOUND'
            USING DETAIL = 'Could not resolve institution for project allocation.';
    END IF;

    -- 4. Check admin authorization and institutional scope
    SELECT EXISTS (
        SELECT 1 FROM academic_super_admin_profiles
        WHERE auth_user_id = p_admin_auth_user_id AND status = 'active'
    ) INTO v_is_super;

    IF NOT v_is_super THEN
        SELECT institution_id INTO v_admin_inst_id
        FROM academic_admin_assignments
        WHERE auth_user_id = p_admin_auth_user_id AND status = 'active'
        LIMIT 1;

        IF v_admin_inst_id IS NULL OR v_admin_inst_id != v_inst_id THEN
            RAISE EXCEPTION 'FORBIDDEN_INSTITUTION'
                USING DETAIL = 'Admin does not have active assignment for this evaluation institution.';
        END IF;
    END IF;

    -- 5. Idempotent check: if already published, return existing record
    SELECT * INTO v_release
    FROM academic_evaluation_releases
    WHERE project_evaluation_id = p_evaluation_id;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'release_id', v_release.id,
            'evaluation_id', p_evaluation_id,
            'published_at', v_release.published_at,
            'status', v_release.status,
            'idempotent', true
        );
    END IF;

    -- 6. Insert publication record
    INSERT INTO academic_evaluation_releases (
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
        now(),
        'published',
        p_release_note
    )
    RETURNING id, published_at INTO v_release_id, v_published_at;

    RETURN jsonb_build_object(
        'success', true,
        'release_id', v_release_id,
        'evaluation_id', p_evaluation_id,
        'published_at', v_published_at,
        'status', 'published',
        'idempotent', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION publish_ams_evaluation FROM PUBLIC;
GRANT EXECUTE ON FUNCTION publish_ams_evaluation TO authenticated, service_role;
