-- 20261005190001_ams_roster_authority.sql

DROP TABLE IF EXISTS roster_consent_records CASCADE;
DROP TABLE IF EXISTS academic_roster_change_requests CASCADE;

CREATE TABLE academic_roster_change_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    main_request_id UUID UNIQUE NOT NULL,
    allocation_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE CASCADE,
    base_roster_version INTEGER NOT NULL,
    change_type TEXT NOT NULL CHECK (change_type IN ('add', 'remove', 'replace')),
    target_student_id UUID REFERENCES external_users(id),
    replacement_student_id UUID REFERENCES external_users(id),
    reason TEXT NOT NULL,
    requested_by_external_user_id UUID NOT NULL REFERENCES external_users(id),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    reviewed_by_admin_id UUID REFERENCES external_users(id),
    reviewed_at TIMESTAMPTZ,
    review_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE academic_roster_change_requests ADD CONSTRAINT academic_roster_change_requests_target_check 
    CHECK (
        (change_type = 'add' AND target_student_id IS NOT NULL AND replacement_student_id IS NULL) OR
        (change_type = 'remove' AND target_student_id IS NOT NULL AND replacement_student_id IS NULL) OR
        (change_type = 'replace' AND target_student_id IS NOT NULL AND replacement_student_id IS NOT NULL)
    );

CREATE INDEX idx_academic_roster_change_requests_allocation ON academic_roster_change_requests(allocation_id);
CREATE INDEX idx_academic_roster_change_requests_status ON academic_roster_change_requests(status);

ALTER TABLE academic_roster_change_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service Role Full Access" ON academic_roster_change_requests FOR ALL USING (true);


CREATE OR REPLACE FUNCTION approve_ams_roster_change(
    p_request_id UUID,
    p_admin_external_user_id UUID,
    p_note TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
    v_req RECORD;
    v_alloc RECORD;
    v_admin RECORD;
    v_fac_elig RECORD;
    v_current_roster RECORD;
    v_member RECORD;
    v_member_count INTEGER;
    v_new_roster_id UUID;
    v_is_target_in_roster BOOLEAN;
    v_allocated_students INTEGER;
    v_is_replacement_already_allocated BOOLEAN;
    v_is_target_already_allocated BOOLEAN;
    v_is_student_eligible BOOLEAN;
BEGIN
    SELECT * INTO v_req FROM academic_roster_change_requests WHERE id = p_request_id FOR UPDATE;
    IF v_req IS NULL THEN
        RAISE EXCEPTION 'ROSTER_REQUEST_NOT_FOUND';
    END IF;

    IF v_req.status <> 'pending' THEN
        RAISE EXCEPTION 'ROSTER_REQUEST_ALREADY_PROCESSED';
    END IF;

    SELECT * INTO v_alloc FROM academic_project_allocations WHERE id = v_req.allocation_id FOR UPDATE;
    IF v_alloc IS NULL THEN
        RAISE EXCEPTION 'ALLOCATION_NOT_FOUND';
    END IF;

    SELECT * INTO v_admin FROM academic_admin_assignments 
    WHERE auth_user_id = p_admin_external_user_id AND institution_id = v_alloc.institution_id AND status = 'active';

    IF v_admin IS NULL THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    SELECT * INTO v_current_roster FROM academic_project_rosters 
    WHERE allocation_id = v_alloc.id ORDER BY version DESC LIMIT 1 FOR UPDATE;

    IF v_current_roster IS NULL THEN
        RAISE EXCEPTION 'NO_ROSTER_FOUND';
    END IF;

    IF v_current_roster.version <> v_req.base_roster_version THEN
        RAISE EXCEPTION 'STALE_ROSTER_CHANGE_REQUEST';
    END IF;

    SELECT * INTO v_fac_elig FROM faculty_eligibility 
    WHERE cycle_id = v_alloc.cycle_id AND faculty_id = v_alloc.faculty_id FOR UPDATE;

    SELECT COUNT(*) INTO v_member_count FROM academic_project_roster_members WHERE roster_id = v_current_roster.id;
    
    SELECT EXISTS (
        SELECT 1 FROM academic_project_roster_members WHERE roster_id = v_current_roster.id AND student_id = v_req.target_student_id
    ) INTO v_is_target_in_roster;

    IF v_req.change_type = 'add' THEN
        IF v_is_target_in_roster THEN
            RAISE EXCEPTION 'STUDENT_ALREADY_IN_ROSTER';
        END IF;
        
        IF v_fac_elig.max_students_per_group IS NOT NULL AND (v_member_count + 1) > v_fac_elig.max_students_per_group THEN
            RAISE EXCEPTION 'GROUP_SIZE_LIMIT_EXCEEDED';
        END IF;

        SELECT COUNT(*) INTO v_allocated_students 
        FROM academic_active_student_allocations asa
        JOIN academic_project_allocations apa ON asa.allocation_id = apa.id
        WHERE apa.faculty_id = v_alloc.faculty_id AND asa.cycle_id = v_alloc.cycle_id AND asa.status = 'active';

        IF COALESCE(v_fac_elig.max_total_students, v_fac_elig.max_capacity) > 0 AND (v_allocated_students + 1) > COALESCE(v_fac_elig.max_total_students, v_fac_elig.max_capacity) THEN
            RAISE EXCEPTION 'FACULTY_STUDENT_CAPACITY_EXCEEDED';
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM academic_student_eligibility WHERE cycle_id = v_alloc.cycle_id AND student_id = v_req.target_student_id AND status = 'eligible'
        ) INTO v_is_student_eligible;
        IF NOT v_is_student_eligible THEN
            RAISE EXCEPTION 'STUDENT_NOT_ELIGIBLE';
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM academic_active_student_allocations WHERE cycle_id = v_alloc.cycle_id AND student_id = v_req.target_student_id AND status = 'active'
        ) INTO v_is_target_already_allocated;
        IF v_is_target_already_allocated THEN
            RAISE EXCEPTION 'STUDENT_ALREADY_ALLOCATED';
        END IF;

    ELSIF v_req.change_type = 'remove' THEN
        IF NOT v_is_target_in_roster THEN
            RAISE EXCEPTION 'STUDENT_NOT_IN_ROSTER';
        END IF;

        IF EXISTS (SELECT 1 FROM academic_project_roster_members WHERE roster_id = v_current_roster.id AND student_id = v_req.target_student_id AND role ILIKE 'lead%') THEN
            RAISE EXCEPTION 'TEAM_LEAD_CHANGE_REQUIRES_SEPARATE_TRANSFER';
        END IF;

        IF v_fac_elig.min_students_per_group IS NOT NULL AND (v_member_count - 1) < v_fac_elig.min_students_per_group THEN
            RAISE EXCEPTION 'GROUP_TOO_SMALL';
        END IF;
        
    ELSIF v_req.change_type = 'replace' THEN
        IF NOT v_is_target_in_roster THEN
            RAISE EXCEPTION 'STUDENT_NOT_IN_ROSTER';
        END IF;

        IF EXISTS (SELECT 1 FROM academic_project_roster_members WHERE roster_id = v_current_roster.id AND student_id = v_req.target_student_id AND role ILIKE 'lead%') THEN
            RAISE EXCEPTION 'TEAM_LEAD_CHANGE_REQUIRES_SEPARATE_TRANSFER';
        END IF;
        
        SELECT EXISTS (
            SELECT 1 FROM academic_project_roster_members WHERE roster_id = v_current_roster.id AND student_id = v_req.replacement_student_id
        ) INTO v_is_target_already_allocated;
        IF v_is_target_already_allocated THEN
            RAISE EXCEPTION 'STUDENT_ALREADY_IN_ROSTER';
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM academic_student_eligibility WHERE cycle_id = v_alloc.cycle_id AND student_id = v_req.replacement_student_id AND status = 'eligible'
        ) INTO v_is_student_eligible;
        IF NOT v_is_student_eligible THEN
            RAISE EXCEPTION 'STUDENT_NOT_ELIGIBLE';
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM academic_active_student_allocations WHERE cycle_id = v_alloc.cycle_id AND student_id = v_req.replacement_student_id AND status = 'active'
        ) INTO v_is_replacement_already_allocated;
        IF v_is_replacement_already_allocated THEN
            RAISE EXCEPTION 'STUDENT_ALREADY_ALLOCATED';
        END IF;
    END IF;

    INSERT INTO academic_project_rosters (allocation_id, version) 
    VALUES (v_alloc.id, v_current_roster.version + 1) RETURNING id INTO v_new_roster_id;

    FOR v_member IN SELECT * FROM academic_project_roster_members WHERE roster_id = v_current_roster.id LOOP
        IF v_req.change_type = 'remove' AND v_member.student_id = v_req.target_student_id THEN
            CONTINUE;
        ELSIF v_req.change_type = 'replace' AND v_member.student_id = v_req.target_student_id THEN
            INSERT INTO academic_project_roster_members (roster_id, student_id, role) VALUES (v_new_roster_id, v_req.replacement_student_id, v_member.role);
            CONTINUE;
        END IF;
        INSERT INTO academic_project_roster_members (roster_id, student_id, role) VALUES (v_new_roster_id, v_member.student_id, v_member.role);
    END LOOP;

    IF v_req.change_type = 'add' THEN
        INSERT INTO academic_project_roster_members (roster_id, student_id, role) VALUES (v_new_roster_id, v_req.target_student_id, 'member');
    END IF;

    IF v_req.change_type = 'add' THEN
        INSERT INTO academic_active_student_allocations (
            allocation_id, student_id, cycle_id, status
        ) VALUES (
            v_alloc.id, v_req.target_student_id, v_alloc.cycle_id, 'active'
        );
    ELSIF v_req.change_type = 'remove' THEN
        UPDATE academic_active_student_allocations SET status = 'released', updated_at = NOW() 
        WHERE allocation_id = v_alloc.id AND student_id = v_req.target_student_id AND status = 'active';
    ELSIF v_req.change_type = 'replace' THEN
        UPDATE academic_active_student_allocations SET status = 'released', updated_at = NOW() 
        WHERE allocation_id = v_alloc.id AND student_id = v_req.target_student_id AND status = 'active';
        
        INSERT INTO academic_active_student_allocations (
            allocation_id, student_id, cycle_id, status
        ) VALUES (
            v_alloc.id, v_req.replacement_student_id, v_alloc.cycle_id, 'active'
        );
    END IF;

    UPDATE academic_roster_change_requests 
    SET status = 'approved', reviewed_at = NOW(), reviewed_by_admin_id = p_admin_external_user_id, review_note = p_note, updated_at = NOW()
    WHERE id = p_request_id;

    RETURN jsonb_build_object('success', true, 'new_roster_id', v_new_roster_id, 'new_version', v_current_roster.version + 1);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION reject_ams_roster_change(
    p_request_id UUID,
    p_admin_external_user_id UUID,
    p_note TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
    v_req RECORD;
    v_alloc RECORD;
    v_admin RECORD;
BEGIN
    SELECT * INTO v_req FROM academic_roster_change_requests WHERE id = p_request_id FOR UPDATE;
    IF v_req IS NULL THEN
        RAISE EXCEPTION 'ROSTER_REQUEST_NOT_FOUND';
    END IF;

    IF v_req.status <> 'pending' THEN
        RAISE EXCEPTION 'ROSTER_REQUEST_ALREADY_PROCESSED';
    END IF;

    SELECT * INTO v_alloc FROM academic_project_allocations WHERE id = v_req.allocation_id;
    
    SELECT * INTO v_admin FROM academic_admin_assignments 
    WHERE auth_user_id = p_admin_external_user_id AND institution_id = v_alloc.institution_id AND status = 'active';

    IF v_admin IS NULL THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    UPDATE academic_roster_change_requests 
    SET status = 'rejected', reviewed_at = NOW(), reviewed_by_admin_id = p_admin_external_user_id, review_note = p_note, updated_at = NOW()
    WHERE id = p_request_id;

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION approve_ams_roster_change FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION reject_ams_roster_change FROM PUBLIC;
GRANT EXECUTE ON FUNCTION approve_ams_roster_change TO service_role;
GRANT EXECUTE ON FUNCTION reject_ams_roster_change TO service_role;
