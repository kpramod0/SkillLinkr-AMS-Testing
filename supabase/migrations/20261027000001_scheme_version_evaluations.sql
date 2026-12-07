-- Migration: 20261027000001_scheme_version_evaluations.sql
-- Allow per-scheme-version evaluation records on allocations

-- 1. Replace single-allocation constraint with (allocation_id, scheme_id) uniqueness
ALTER TABLE academic_project_evaluations 
    DROP CONSTRAINT IF EXISTS academic_project_evaluations_allocation_id_key;

DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'academic_project_evaluations_allocation_scheme_key'
    ) THEN
        ALTER TABLE academic_project_evaluations 
            ADD CONSTRAINT academic_project_evaluations_allocation_scheme_key UNIQUE (allocation_id, scheme_id);
    END IF;
END $$;

-- 2. Update save_ams_evaluation RPC to bind evaluation directly to the active scheme version
CREATE OR REPLACE FUNCTION save_ams_evaluation(
    p_allocation_id UUID,
    p_faculty_main_auth_id UUID,
    p_is_submit BOOLEAN,
    p_student_scores JSONB,
    p_audience TEXT DEFAULT 'private',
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

    -- 2. Validate allocation & supervisor
    SELECT * INTO v_alloc FROM academic_project_allocations
    WHERE id = p_allocation_id AND status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ALLOCATION_NOT_FOUND'; END IF;
    IF v_alloc.faculty_id <> v_faculty_id THEN RAISE EXCEPTION 'NOT_PROJECT_SUPERVISOR'; END IF;

    -- 3. Published scheme for the cycle (get highest version)
    SELECT id INTO v_scheme_id FROM academic_evaluation_schemes
    WHERE cycle_id = v_alloc.cycle_id AND status = 'published'
    ORDER BY version DESC, published_at DESC NULLS LAST, created_at DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'SCHEME_NOT_PUBLISHED'; END IF;

    -- Supervisor only scores criteria allocated to Supervisor (or both)
    SELECT COUNT(*) INTO v_criteria_count FROM academic_evaluation_criteria 
    WHERE scheme_id = v_scheme_id
      AND allow_supervisor IS NOT FALSE 
      AND (applicable_to IS NULL OR applicable_to <> 'evaluator');

    -- 4. Get official roster
    SELECT * INTO v_roster FROM academic_project_rosters
    WHERE allocation_id = p_allocation_id
    ORDER BY version DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'ROSTER_NOT_FOUND'; END IF;

    -- 5. Existing evaluation for THIS scheme version
    SELECT id, status, roster_id, roster_version INTO v_eval_id, v_status, v_eval_roster_id, v_eval_roster_version
    FROM academic_project_evaluations
    WHERE allocation_id = p_allocation_id
      AND scheme_id = v_scheme_id
    FOR UPDATE;

    IF FOUND THEN
        IF v_status = 'submitted' THEN
            -- Idempotency
            IF p_is_submit THEN
                RETURN jsonb_build_object('evaluation_id', v_eval_id, 'status', 'submitted');
            ELSE
                RAISE EXCEPTION 'EVALUATION_IMMUTABLE';
            END IF;
        END IF;

        IF v_eval_roster_id <> v_roster.id THEN
            IF p_rebuild_roster THEN
                -- Delete old draft and start fresh
                DELETE FROM academic_project_evaluations WHERE id = v_eval_id;
                v_eval_id := NULL;
            ELSE
                RAISE EXCEPTION 'ROSTER_CHANGED_SINCE_EVALUATION_DRAFT';
            END IF;
        END IF;
    END IF;

    -- 6. Insert evaluation parent for this scheme if needed
    IF v_eval_id IS NULL THEN
        INSERT INTO academic_project_evaluations (
            allocation_id, scheme_id, roster_id, roster_version, faculty_id, status, audience
        ) VALUES (
            p_allocation_id, v_scheme_id, v_roster.id, v_roster.version, v_faculty_id, 'draft', p_audience
        ) RETURNING id INTO v_eval_id;
    ELSE
        -- Update audience
        UPDATE academic_project_evaluations SET audience = p_audience WHERE id = v_eval_id;
    END IF;

    -- 7. Process students
    FOR v_student IN SELECT * FROM jsonb_array_elements(p_student_scores) LOOP
        v_stud_id := (v_student->>'student_id')::UUID;
        
        -- Resolve member ID
        SELECT id INTO v_roster_member_id FROM academic_project_roster_members
        WHERE roster_id = v_roster.id AND student_id = v_stud_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'STUDENT_NOT_IN_ROSTER: %', v_stud_id; END IF;

        -- Upsert student eval
        INSERT INTO academic_student_evaluations (project_evaluation_id, roster_member_id, student_id, feedback)
        VALUES (v_eval_id, v_roster_member_id, v_stud_id, v_student->>'feedback')
        ON CONFLICT (project_evaluation_id, student_id)
        DO UPDATE SET feedback = EXCLUDED.feedback
        RETURNING id INTO v_student_eval_id;

        -- Process criteria scores
        IF v_student ? 'scores' AND jsonb_typeof(v_student->'scores') = 'array' THEN
            FOR v_score IN SELECT * FROM jsonb_array_elements(v_student->'scores') LOOP
                v_crit_id := (v_score->>'criterion_id')::UUID;
                
                IF v_score->>'score' IS NOT NULL AND v_score->>'score' <> '' THEN
                    v_score_val := (v_score->>'score')::NUMERIC;
                    IF v_score_val < 0 THEN RAISE EXCEPTION 'INVALID_SCORE'; END IF;
                    
                    -- Check criterion belongs to scheme
                    IF NOT EXISTS (SELECT 1 FROM academic_evaluation_criteria WHERE id = v_crit_id AND scheme_id = v_scheme_id) THEN
                        RAISE EXCEPTION 'CRITERION_NOT_IN_SCHEME';
                    END IF;
                    
                    -- Insert score (trigger validates bounds and auto-computes total)
                    INSERT INTO academic_student_evaluation_scores (student_evaluation_id, criterion_id, score)
                    VALUES (v_student_eval_id, v_crit_id, v_score_val)
                    ON CONFLICT (student_evaluation_id, criterion_id)
                    DO UPDATE SET score = EXCLUDED.score;
                ELSE
                    -- Remove score if client sets to empty
                    DELETE FROM academic_student_evaluation_scores WHERE student_evaluation_id = v_student_eval_id AND criterion_id = v_crit_id;
                END IF;
            END LOOP;
        END IF;
    END LOOP;

    -- 8. Final submission checks
    IF p_is_submit THEN
        -- Check completeness
        SELECT COUNT(*) INTO v_missing
        FROM academic_project_roster_members rm
        LEFT JOIN (
            SELECT se.student_id, COUNT(ses.id) as score_count
            FROM academic_student_evaluations se
            JOIN academic_student_evaluation_scores ses ON ses.student_evaluation_id = se.id
            WHERE se.project_evaluation_id = v_eval_id
            GROUP BY se.student_id
        ) sc ON sc.student_id = rm.student_id
        WHERE rm.roster_id = v_roster.id 
          AND COALESCE(sc.score_count, 0) < v_criteria_count;
        
        IF v_missing > 0 THEN
            RAISE EXCEPTION 'EVALUATION_INCOMPLETE: Missing scores for % student(s)', v_missing;
        END IF;

        UPDATE academic_project_evaluations 
        SET status = 'submitted', submitted_at = NOW(), audience = p_audience
        WHERE id = v_eval_id;
        v_status := 'submitted';
    END IF;

    RETURN jsonb_build_object('evaluation_id', v_eval_id, 'status', v_status);
END;
$$ LANGUAGE plpgsql;
