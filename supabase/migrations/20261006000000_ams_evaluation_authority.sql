-- 1. DROP EXISTING STUB TABLES
-- We drop the initial simplistic schema to replace it with the robust canonical one.
DROP TABLE IF EXISTS academic_evaluation_releases CASCADE;
DROP TABLE IF EXISTS academic_evaluation_versions CASCADE;
DROP TABLE IF EXISTS academic_evaluations CASCADE;
DROP TABLE IF EXISTS academic_scheme_components CASCADE;
DROP TABLE IF EXISTS academic_evaluation_schemes CASCADE;

-- 2. SCHEMES & CRITERIA
CREATE TABLE academic_evaluation_schemes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    total_marks NUMERIC(6,2) NOT NULL CHECK (total_marks > 0),
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    created_by_admin_id UUID NOT NULL REFERENCES external_users(id),
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(cycle_id) -- One scheme per cycle (simplifying assumption for Batch 1)
);
ALTER TABLE academic_evaluation_schemes ENABLE ROW LEVEL SECURITY;

CREATE TABLE academic_evaluation_criteria (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scheme_id UUID NOT NULL REFERENCES academic_evaluation_schemes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    max_marks NUMERIC(5,2) NOT NULL CHECK (max_marks > 0),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(scheme_id, name)
);
ALTER TABLE academic_evaluation_criteria ENABLE ROW LEVEL SECURITY;


-- 3. EVALUATION INSTANCES & SCORES
CREATE TABLE academic_project_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    allocation_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE CASCADE,
    scheme_id UUID NOT NULL REFERENCES academic_evaluation_schemes(id),
    roster_id UUID NOT NULL REFERENCES academic_project_rosters(id),
    roster_version INTEGER NOT NULL DEFAULT 1,
    faculty_id UUID NOT NULL REFERENCES external_users(id),
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
    submitted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(allocation_id)
);
ALTER TABLE academic_project_evaluations ENABLE ROW LEVEL SECURITY;

CREATE TABLE academic_student_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_evaluation_id UUID NOT NULL REFERENCES academic_project_evaluations(id) ON DELETE CASCADE,
    roster_member_id UUID NOT NULL REFERENCES academic_project_roster_members(id),
    student_id UUID NOT NULL REFERENCES external_users(id),
    total_score NUMERIC(6,2) DEFAULT 0,
    feedback TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(project_evaluation_id, student_id)
);
ALTER TABLE academic_student_evaluations ENABLE ROW LEVEL SECURITY;

CREATE TABLE academic_student_evaluation_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_evaluation_id UUID NOT NULL REFERENCES academic_student_evaluations(id) ON DELETE CASCADE,
    criterion_id UUID NOT NULL REFERENCES academic_evaluation_criteria(id),
    score NUMERIC(5,2) NOT NULL CHECK (score >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_evaluation_id, criterion_id)
);
ALTER TABLE academic_student_evaluation_scores ENABLE ROW LEVEL SECURITY;


-- 4. TRIGGERS & CONSTRAINTS

-- A. Validate Score Bounds
CREATE OR REPLACE FUNCTION trg_val_eval_score_bounds()
RETURNS TRIGGER AS $$
DECLARE
    v_max NUMERIC;
BEGIN
    SELECT max_marks INTO v_max FROM academic_evaluation_criteria WHERE id = NEW.criterion_id;
    IF NEW.score > v_max THEN
        RAISE EXCEPTION 'EVAL_SCORE_EXCEEDS_MAX: %', v_max;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_eval_score_bounds
BEFORE INSERT OR UPDATE ON academic_student_evaluation_scores
FOR EACH ROW EXECUTE FUNCTION trg_val_eval_score_bounds();

-- B. Auto-compute Total Score
CREATE OR REPLACE FUNCTION trg_compute_eval_total_score()
RETURNS TRIGGER AS $$
DECLARE
    v_eval_id UUID;
    v_total NUMERIC;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_eval_id := OLD.student_evaluation_id;
    ELSE
        v_eval_id := NEW.student_evaluation_id;
    END IF;
    
    SELECT COALESCE(SUM(score), 0) INTO v_total 
    FROM academic_student_evaluation_scores 
    WHERE student_evaluation_id = v_eval_id;

    UPDATE academic_student_evaluations SET total_score = v_total WHERE id = v_eval_id;
    
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER compute_eval_total
AFTER INSERT OR UPDATE OR DELETE ON academic_student_evaluation_scores
FOR EACH ROW EXECUTE FUNCTION trg_compute_eval_total_score();

-- C. Immutability
CREATE OR REPLACE FUNCTION trg_enforce_eval_immutability()
RETURNS TRIGGER AS $$
DECLARE
    v_status TEXT;
    v_eval_id UUID;
    v_student_eval_id UUID;
BEGIN
    IF TG_TABLE_NAME = 'academic_project_evaluations' THEN
        IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.status = 'submitted' THEN
            RAISE EXCEPTION 'EVALUATION_IMMUTABLE';
        END IF;
    ELSIF TG_TABLE_NAME = 'academic_student_evaluations' THEN
        v_eval_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.project_evaluation_id ELSE OLD.project_evaluation_id END;
        SELECT status INTO v_status FROM academic_project_evaluations WHERE id = v_eval_id;
        IF v_status = 'submitted' THEN
            RAISE EXCEPTION 'EVALUATION_IMMUTABLE';
        END IF;
    ELSIF TG_TABLE_NAME = 'academic_student_evaluation_scores' THEN
        v_student_eval_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.student_evaluation_id ELSE OLD.student_evaluation_id END;
        SELECT pe.status INTO v_status
        FROM academic_student_evaluations se
        JOIN academic_project_evaluations pe ON pe.id = se.project_evaluation_id
        WHERE se.id = v_student_eval_id;
        IF v_status = 'submitted' THEN
            RAISE EXCEPTION 'EVALUATION_IMMUTABLE';
        END IF;
    END IF;

    -- BEFORE DELETE must return OLD, otherwise the delete is silently cancelled
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER immut_project_eval
BEFORE UPDATE OR DELETE ON academic_project_evaluations
FOR EACH ROW EXECUTE FUNCTION trg_enforce_eval_immutability();

CREATE TRIGGER immut_student_eval
BEFORE INSERT OR UPDATE OR DELETE ON academic_student_evaluations
FOR EACH ROW EXECUTE FUNCTION trg_enforce_eval_immutability();

CREATE TRIGGER immut_student_eval_scores
BEFORE INSERT OR UPDATE OR DELETE ON academic_student_evaluation_scores
FOR EACH ROW EXECUTE FUNCTION trg_enforce_eval_immutability();

-- D. Scheme Publish Verification
CREATE OR REPLACE FUNCTION trg_verify_scheme_publish()
RETURNS TRIGGER AS $$
DECLARE
    v_sum NUMERIC;
BEGIN
    IF NEW.status = 'published' AND OLD.status != 'published' THEN
        SELECT COALESCE(SUM(max_marks), 0) INTO v_sum FROM academic_evaluation_criteria WHERE scheme_id = NEW.id;
        IF v_sum != NEW.total_marks THEN
            RAISE EXCEPTION 'SCHEME_TOTAL_MISMATCH';
        END IF;
        NEW.published_at = NOW();
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER verify_scheme_publish
BEFORE UPDATE ON academic_evaluation_schemes
FOR EACH ROW EXECUTE FUNCTION trg_verify_scheme_publish();

-- E. Scheme Immutability
CREATE OR REPLACE FUNCTION trg_enforce_scheme_immutability()
RETURNS TRIGGER AS $$
DECLARE
    v_status TEXT;
BEGIN
    SELECT status INTO v_status FROM academic_evaluation_schemes WHERE id = OLD.scheme_id;
    IF v_status = 'published' THEN
        RAISE EXCEPTION 'SCHEME_IMMUTABLE';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER immut_scheme_crit
BEFORE UPDATE OR DELETE ON academic_evaluation_criteria
FOR EACH ROW EXECUTE FUNCTION trg_enforce_scheme_immutability();


-- 5. SECURE RPC
CREATE OR REPLACE FUNCTION create_ams_evaluation_scheme(
    p_institution_id UUID,
    p_cycle_id UUID,
    p_name TEXT,
    p_total_marks NUMERIC,
    p_admin_id UUID
) RETURNS UUID
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_scheme_id UUID;
BEGIN
    INSERT INTO academic_evaluation_schemes (institution_id, cycle_id, name, total_marks, created_by_admin_id)
    VALUES (p_institution_id, p_cycle_id, p_name, p_total_marks, p_admin_id)
    RETURNING id INTO v_scheme_id;
    RETURN v_scheme_id;
END;
$$ LANGUAGE plpgsql;

REVOKE ALL ON FUNCTION create_ams_evaluation_scheme(UUID, UUID, TEXT, NUMERIC, UUID) FROM PUBLIC;

DROP FUNCTION IF EXISTS save_ams_evaluation(UUID, UUID, BOOLEAN, JSONB);
DROP FUNCTION IF EXISTS save_ams_evaluation(UUID, UUID, BOOLEAN, JSONB, BOOLEAN);

CREATE OR REPLACE FUNCTION save_ams_evaluation(
    p_allocation_id UUID,
    p_faculty_main_auth_id UUID,
    p_is_submit BOOLEAN,
    p_student_scores JSONB, -- Array of { student_id, feedback, scores: [ { criterion_id, score } ] }
    p_rebuild_roster BOOLEAN DEFAULT FALSE
) RETURNS JSONB
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_faculty_id UUID;
    v_alloc RECORD;
    v_roster RECORD;
    v_scheme_id UUID;
    v_eval_id UUID;
    v_eval_roster_id UUID;
    v_eval_roster_version INT;
    v_status TEXT;
    v_student JSONB;
    v_student_eval_id UUID;
    v_roster_member_id UUID;
    v_score JSONB;
    v_score_val NUMERIC;
    v_crit_id UUID;
    v_stud_id UUID;
    v_criteria_count INT;
    v_missing INT;
BEGIN
    IF p_student_scores IS NULL OR jsonb_typeof(p_student_scores) <> 'array' THEN
        RAISE EXCEPTION 'INVALID_SCORE: student_scores must be an array';
    END IF;

    -- 1. Resolve faculty (Main auth UUID -> AMS external user)
    SELECT id INTO v_faculty_id FROM external_users
    WHERE main_auth_user_id = p_faculty_main_auth_id AND user_type = 'faculty';
    IF v_faculty_id IS NULL THEN RAISE EXCEPTION 'FACULTY_NOT_FOUND'; END IF;

    -- 2. Validate allocation & supervisor (row lock serialises concurrent saves for one project)
    SELECT * INTO v_alloc FROM academic_project_allocations
    WHERE id = p_allocation_id AND status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ALLOCATION_NOT_FOUND'; END IF;
    IF v_alloc.faculty_id <> v_faculty_id THEN RAISE EXCEPTION 'NOT_PROJECT_SUPERVISOR'; END IF;

    -- 3. Published scheme for the cycle
    SELECT id INTO v_scheme_id FROM academic_evaluation_schemes
    WHERE cycle_id = v_alloc.cycle_id AND status = 'published';
    IF NOT FOUND THEN RAISE EXCEPTION 'SCHEME_NOT_PUBLISHED'; END IF;
    SELECT COUNT(*) INTO v_criteria_count FROM academic_evaluation_criteria WHERE scheme_id = v_scheme_id;

    -- 4. Latest official roster
    SELECT * INTO v_roster FROM academic_project_rosters
    WHERE allocation_id = p_allocation_id ORDER BY created_at DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'ROSTER_NOT_FOUND'; END IF;

    -- 5. Get or create the project evaluation (draft captures roster_id and roster_version)
    SELECT id, status, roster_id, roster_version INTO v_eval_id, v_status, v_eval_roster_id, v_eval_roster_version
    FROM academic_project_evaluations WHERE allocation_id = p_allocation_id;

    IF FOUND THEN
        IF v_status = 'submitted' THEN RAISE EXCEPTION 'EVALUATION_ALREADY_SUBMITTED'; END IF;

        -- If official roster changed since draft creation:
        -- On final submission, REJECT with 409 ROSTER_CHANGED_SINCE_EVALUATION_DRAFT.
        -- DO NOT silently rebase the draft!
        IF v_eval_roster_id IS DISTINCT FROM v_roster.id THEN
            IF p_is_submit THEN
                RAISE EXCEPTION 'ROSTER_CHANGED_SINCE_EVALUATION_DRAFT';
            END IF;

            -- If faculty explicitly requested to rebuild the draft against the new official roster:
            IF p_rebuild_roster THEN
                UPDATE academic_project_evaluations
                SET roster_id = v_roster.id, roster_version = v_roster.version, scheme_id = v_scheme_id, updated_at = NOW()
                WHERE id = v_eval_id;
                v_eval_roster_id := v_roster.id;
            END IF;
            -- Otherwise, draft remains bound to its original v_eval_roster_id historically!
        ELSE
            UPDATE academic_project_evaluations
            SET scheme_id = v_scheme_id, updated_at = NOW()
            WHERE id = v_eval_id;
        END IF;
    ELSE
        INSERT INTO academic_project_evaluations (allocation_id, scheme_id, roster_id, roster_version, faculty_id, status)
        VALUES (p_allocation_id, v_scheme_id, v_roster.id, v_roster.version, v_faculty_id, 'draft')
        RETURNING id INTO v_eval_id;
        v_eval_roster_id := v_roster.id;
        v_eval_roster_version := v_roster.version;
    END IF;

    -- 6. Upsert student scores against the bound roster (v_eval_roster_id)
    FOR v_student IN SELECT * FROM jsonb_array_elements(p_student_scores)
    LOOP
        BEGIN
            v_stud_id := (v_student->>'student_id')::UUID;
        EXCEPTION WHEN others THEN
            RAISE EXCEPTION 'STUDENT_NOT_IN_ROSTER: %', v_student->>'student_id';
        END;

        SELECT id INTO v_roster_member_id FROM academic_project_roster_members
        WHERE roster_id = v_eval_roster_id AND student_id = v_stud_id;
        IF v_roster_member_id IS NULL THEN
            RAISE EXCEPTION 'STUDENT_NOT_IN_ROSTER: %', v_stud_id;
        END IF;

        INSERT INTO academic_student_evaluations (project_evaluation_id, roster_member_id, student_id, feedback)
        VALUES (v_eval_id, v_roster_member_id, v_stud_id, NULLIF(v_student->>'feedback', ''))
        ON CONFLICT (project_evaluation_id, student_id)
        DO UPDATE SET feedback = EXCLUDED.feedback, roster_member_id = EXCLUDED.roster_member_id, updated_at = NOW()
        RETURNING id INTO v_student_eval_id;

        -- Payload is authoritative for this student's draft scores
        DELETE FROM academic_student_evaluation_scores WHERE student_evaluation_id = v_student_eval_id;

        IF jsonb_typeof(v_student->'scores') = 'array' THEN
            FOR v_score IN SELECT * FROM jsonb_array_elements(v_student->'scores')
            LOOP
                -- Blank score = not yet scored (allowed in draft, caught by completeness on submit)
                CONTINUE WHEN v_score->'score' IS NULL OR jsonb_typeof(v_score->'score') = 'null'
                    OR btrim(v_score->>'score') = '';

                BEGIN
                    v_crit_id := (v_score->>'criterion_id')::UUID;
                EXCEPTION WHEN others THEN
                    RAISE EXCEPTION 'CRITERION_NOT_IN_SCHEME: %', v_score->>'criterion_id';
                END;
                IF NOT EXISTS (SELECT 1 FROM academic_evaluation_criteria WHERE id = v_crit_id AND scheme_id = v_scheme_id) THEN
                    RAISE EXCEPTION 'CRITERION_NOT_IN_SCHEME: %', v_crit_id;
                END IF;

                BEGIN
                    v_score_val := (v_score->>'score')::NUMERIC;
                EXCEPTION WHEN others THEN
                    RAISE EXCEPTION 'INVALID_SCORE: %', v_score->>'score';
                END;
                IF v_score_val IS NULL OR v_score_val < 0 OR v_score_val = 'NaN'::NUMERIC THEN
                    RAISE EXCEPTION 'INVALID_SCORE: %', v_score->>'score';
                END IF;

                INSERT INTO academic_student_evaluation_scores (student_evaluation_id, criterion_id, score)
                VALUES (v_student_eval_id, v_crit_id, v_score_val)
                ON CONFLICT (student_evaluation_id, criterion_id) DO UPDATE SET score = EXCLUDED.score, updated_at = NOW();
            END LOOP;
        END IF;
    END LOOP;

    -- 7. Final submission: roster currency and completeness check, then lock
    IF p_is_submit THEN
        -- Roster currency check
        IF v_eval_roster_id IS DISTINCT FROM v_roster.id THEN
            RAISE EXCEPTION 'ROSTER_CHANGED_SINCE_EVALUATION_DRAFT';
        END IF;

        IF v_criteria_count = 0 THEN
            RAISE EXCEPTION 'EVALUATION_INCOMPLETE: scheme has no criteria';
        END IF;

        SELECT COUNT(*) INTO v_missing
        FROM academic_project_roster_members rm
        WHERE rm.roster_id = v_roster.id
          AND (
            SELECT COUNT(*)
            FROM academic_student_evaluations se
            JOIN academic_student_evaluation_scores sc ON sc.student_evaluation_id = se.id
            JOIN academic_evaluation_criteria c ON c.id = sc.criterion_id AND c.scheme_id = v_scheme_id
            WHERE se.project_evaluation_id = v_eval_id AND se.student_id = rm.student_id
          ) <> v_criteria_count;

        IF v_missing > 0 THEN
            RAISE EXCEPTION 'EVALUATION_INCOMPLETE: % roster student(s) missing one or more criterion scores', v_missing;
        END IF;

        UPDATE academic_project_evaluations
        SET status = 'submitted', submitted_at = NOW(), updated_at = NOW()
        WHERE id = v_eval_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'evaluation_id', v_eval_id,
        'status', CASE WHEN p_is_submit THEN 'submitted' ELSE 'draft' END,
        'roster_id', v_eval_roster_id
    );
END;
$$ LANGUAGE plpgsql;

REVOKE ALL ON FUNCTION save_ams_evaluation(UUID, UUID, BOOLEAN, JSONB, BOOLEAN) FROM PUBLIC;
