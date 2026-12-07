-- 20261012120000_roster_hardening.sql
-- Comprehensive hardening for AMS Roster Change Request system

-- 1. Schema Alterations
ALTER TABLE academic_roster_change_requests DROP CONSTRAINT IF EXISTS academic_roster_change_requests_reviewed_by_admin_id_fkey;
ALTER TABLE academic_roster_change_requests 
  ADD COLUMN IF NOT EXISTS student_consent_status TEXT DEFAULT 'pending' 
  CHECK (student_consent_status IN ('pending', 'accepted', 'declined', 'rejected', 'not_applicable'));

ALTER TABLE academic_roster_change_requests 
  ADD COLUMN IF NOT EXISTS main_sync_status TEXT DEFAULT 'pending' 
  CHECK (main_sync_status IN ('pending', 'synced', 'failed'));

ALTER TABLE academic_roster_change_requests 
  ADD COLUMN IF NOT EXISTS main_sync_error TEXT;

ALTER TABLE academic_roster_change_requests 
  ADD COLUMN IF NOT EXISTS main_synced_at TIMESTAMPTZ;

-- Backfill existing rows
UPDATE academic_roster_change_requests 
SET student_consent_status = 'not_applicable' 
WHERE change_type = 'remove' AND (student_consent_status IS NULL OR student_consent_status = 'pending');

UPDATE academic_roster_change_requests 
SET student_consent_status = 'accepted', main_sync_status = 'synced' 
WHERE status = 'approved' AND (student_consent_status IS NULL OR student_consent_status = 'pending');

-- 2. Fully Hardened RPC
CREATE OR REPLACE FUNCTION approve_roster_change_request(
    p_request_id UUID,
    p_admin_id TEXT,
    p_status TEXT,
    p_feedback TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_req RECORD;
    v_alloc RECORD;
    v_admin_user_id UUID;
    v_admin RECORD;
    v_fac_elig RECORD;
    v_current_roster RECORD;
    v_new_roster_id UUID;
    v_member RECORD;
    v_member_count INTEGER;
    v_new_member_count INTEGER;
    v_allocated_students INTEGER;
    v_incoming_id UUID;
    v_incoming RECORD;
    v_student_elig RECORD;
    v_target_email TEXT;
    v_replacement_email TEXT;
    v_requester_email TEXT;
BEGIN
    IF p_status NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'INVALID_STATUS: Status must be approved or rejected';
    END IF;

    -- 1. Lock the request
    SELECT * INTO v_req FROM academic_roster_change_requests WHERE id = p_request_id FOR UPDATE;
    IF v_req.id IS NULL THEN
        RAISE EXCEPTION 'ROSTER_REQUEST_NOT_FOUND';
    END IF;

    -- 2. Idempotency handling
    IF v_req.status = p_status THEN
        -- Safely return already decided state without re-mutating
        SELECT * INTO v_alloc FROM academic_project_allocations WHERE id = v_req.allocation_id;
        SELECT * INTO v_current_roster FROM academic_project_rosters WHERE allocation_id = v_alloc.id ORDER BY version DESC LIMIT 1;
        
        SELECT verified_email INTO v_target_email FROM external_users WHERE id = v_req.target_student_id;
        SELECT verified_email INTO v_replacement_email FROM external_users WHERE id = v_req.replacement_student_id;
        SELECT verified_email INTO v_requester_email FROM external_users WHERE id = v_req.requested_by_external_user_id;

        RETURN jsonb_build_object(
            'success', true,
            'idempotent', true,
            'status', v_req.status,
            'new_version', COALESCE(v_current_roster.version, v_req.base_roster_version),
            'allocation_id', v_alloc.id,
            'main_team_id', v_alloc.main_team_id,
            'main_request_id', v_req.main_request_id,
            'change_type', v_req.change_type,
            'target_student_id', v_req.target_student_id,
            'target_student_email', v_target_email,
            'replacement_student_id', v_req.replacement_student_id,
            'replacement_student_email', v_replacement_email,
            'requested_by_email', v_requester_email,
            'review_note', v_req.review_note
        );
    END IF;

    IF v_req.status <> 'pending' THEN
        RAISE EXCEPTION 'ROSTER_REQUEST_ALREADY_PROCESSED';
    END IF;

    -- 3. Lock allocation & verify
    SELECT * INTO v_alloc FROM academic_project_allocations WHERE id = v_req.allocation_id FOR UPDATE;
    IF v_alloc.id IS NULL THEN
        RAISE EXCEPTION 'ALLOCATION_NOT_FOUND';
    END IF;

    -- 4. Resolve & Verify Admin Authorization (Institution isolation)
    IF p_admin_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_admin_user_id := p_admin_id::UUID;
    ELSE
        SELECT auth_user_id INTO v_admin_user_id FROM academic_admin_assignments WHERE LOWER(email) = LOWER(p_admin_id) LIMIT 1;
        IF v_admin_user_id IS NULL THEN
            SELECT auth_user_id INTO v_admin_user_id FROM academic_super_admin_profiles WHERE LOWER(email) = LOWER(p_admin_id) LIMIT 1;
        END IF;
    END IF;

    -- Check institutional authorization
    SELECT * INTO v_admin FROM academic_admin_assignments 
    WHERE (auth_user_id = v_admin_user_id OR LOWER(email) = LOWER(p_admin_id)) 
      AND institution_id = v_alloc.institution_id 
      AND status = 'active';

    IF v_admin.id IS NULL AND NOT EXISTS (
        SELECT 1 FROM academic_super_admin_profiles 
        WHERE (auth_user_id = v_admin_user_id OR LOWER(email) = LOWER(p_admin_id)) AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'FORBIDDEN_INSTITUTION';
    END IF;

    -- Resolve user emails for audit and sync
    SELECT verified_email INTO v_target_email FROM external_users WHERE id = v_req.target_student_id;
    SELECT verified_email INTO v_replacement_email FROM external_users WHERE id = v_req.replacement_student_id;
    SELECT verified_email INTO v_requester_email FROM external_users WHERE id = v_req.requested_by_external_user_id;

    -- 5. REJECTION PATH
    IF p_status = 'rejected' THEN
        UPDATE academic_roster_change_requests 
        SET status = 'rejected', 
            reviewed_at = NOW(), 
            reviewed_by_admin_id = v_admin_user_id, 
            review_note = p_feedback, 
            updated_at = NOW()
        WHERE id = p_request_id;

        RETURN jsonb_build_object(
            'success', true, 
            'idempotent', false,
            'status', 'rejected', 
            'allocation_id', v_alloc.id,
            'main_team_id', v_alloc.main_team_id,
            'main_request_id', v_req.main_request_id,
            'change_type', v_req.change_type,
            'target_student_id', v_req.target_student_id,
            'target_student_email', v_target_email,
            'replacement_student_id', v_req.replacement_student_id,
            'replacement_student_email', v_replacement_email,
            'review_note', p_feedback
        );
    END IF;

    -- 6. APPROVAL REVALIDATION PATH
    -- Check 6A: Stale Roster Detection
    SELECT * INTO v_current_roster FROM academic_project_rosters 
    WHERE allocation_id = v_alloc.id ORDER BY version DESC LIMIT 1 FOR UPDATE;

    IF v_current_roster.id IS NULL THEN
        INSERT INTO academic_project_rosters (allocation_id, version) 
        VALUES (v_alloc.id, 1) RETURNING * INTO v_current_roster;
    END IF;

    IF v_current_roster.version <> v_req.base_roster_version THEN
        RAISE EXCEPTION 'ROSTER_VERSION_CONFLICT';
    END IF;

    -- Check 6B: Server-enforced Peer Consent
    IF v_req.change_type IN ('add', 'replace') THEN
        IF v_req.student_consent_status = 'pending' THEN
            RAISE EXCEPTION 'PEER_CONSENT_REQUIRED';
        ELSIF v_req.student_consent_status IN ('declined', 'rejected') THEN
            RAISE EXCEPTION 'PEER_CONSENT_DECLINED';
        ELSIF v_req.student_consent_status <> 'accepted' THEN
            RAISE EXCEPTION 'PEER_CONSENT_REQUIRED';
        END IF;
    END IF;

    -- Check 6C: Team Lead Removal Protection
    IF v_req.change_type IN ('remove', 'replace') THEN
        IF EXISTS (
            SELECT 1 FROM academic_project_roster_members 
            WHERE roster_id = v_current_roster.id 
              AND student_id = v_req.target_student_id 
              AND (role ILIKE 'lead%' OR role = 'admin' OR role = 'creator')
        ) THEN
            RAISE EXCEPTION 'TEAM_LEAD_CHANGE_REQUIRES_SEPARATE_TRANSFER';
        END IF;
    END IF;

    -- Fetch faculty eligibility for domain & capacity rules
    SELECT * INTO v_fac_elig FROM faculty_eligibility 
    WHERE cycle_id = v_alloc.cycle_id AND faculty_id = v_alloc.faculty_id FOR UPDATE;

    -- Check 6D: Incoming Student Validation (for ADD and REPLACE)
    IF v_req.change_type = 'add' THEN
        v_incoming_id := v_req.target_student_id;
    ELSIF v_req.change_type = 'replace' THEN
        v_incoming_id := v_req.replacement_student_id;
    END IF;

    IF v_req.change_type IN ('add', 'replace') THEN
        IF v_incoming_id IS NULL THEN
            RAISE EXCEPTION 'INCOMING_STUDENT_REQUIRED';
        END IF;

        SELECT * INTO v_incoming FROM external_users WHERE id = v_incoming_id;
        IF v_incoming.id IS NULL THEN
            RAISE EXCEPTION 'STUDENT_NOT_FOUND';
        END IF;

        IF v_incoming.user_type <> 'student' THEN
            RAISE EXCEPTION 'USER_TYPE_MISMATCH';
        END IF;

        IF v_incoming.institution_id <> v_alloc.institution_id THEN
            RAISE EXCEPTION 'FORBIDDEN_INSTITUTION';
        END IF;

        IF EXISTS (
            SELECT 1 FROM academic_project_roster_members 
            WHERE roster_id = v_current_roster.id AND student_id = v_incoming_id
        ) THEN
            RAISE EXCEPTION 'STUDENT_ALREADY_IN_ROSTER';
        END IF;

        SELECT * INTO v_student_elig FROM academic_student_eligibility 
        WHERE cycle_id = v_alloc.cycle_id AND student_id = v_incoming_id;
        
        IF v_student_elig.id IS NULL OR v_student_elig.status = 'cycle_ineligible' THEN
            RAISE EXCEPTION 'STUDENT_NOT_ELIGIBLE_FOR_CYCLE';
        END IF;

        IF v_student_elig.status = 'domain_ineligible' THEN
            RAISE EXCEPTION 'STUDENT_NOT_ELIGIBLE_FOR_DOMAIN';
        END IF;

        IF v_fac_elig.id IS NOT NULL AND v_fac_elig.is_all_domains IS NOT TRUE AND v_fac_elig.allowed_domains IS NOT NULL THEN
            IF v_student_elig.is_all_domains IS NOT TRUE AND (v_student_elig.allowed_domains IS NULL OR NOT (v_student_elig.allowed_domains && v_fac_elig.allowed_domains)) THEN
                RAISE EXCEPTION 'STUDENT_NOT_ELIGIBLE_FOR_DOMAIN';
            END IF;
        END IF;

        IF v_student_elig.status <> 'eligible' THEN
            RAISE EXCEPTION 'STUDENT_NOT_ELIGIBLE_FOR_CYCLE';
        END IF;

        IF EXISTS (
            SELECT 1 FROM academic_active_student_allocations 
            WHERE cycle_id = v_alloc.cycle_id AND student_id = v_incoming_id AND status = 'active'
        ) THEN
            RAISE EXCEPTION 'STUDENT_ALREADY_ALLOCATED';
        END IF;
    END IF;

    -- Check 6E: Target Student in Roster (for REMOVE and REPLACE)
    IF v_req.change_type IN ('remove', 'replace') THEN
        IF NOT EXISTS (
            SELECT 1 FROM academic_project_roster_members 
            WHERE roster_id = v_current_roster.id AND student_id = v_req.target_student_id
        ) THEN
            RAISE EXCEPTION 'STUDENT_NOT_IN_ROSTER';
        END IF;
    END IF;

    -- Check 6F: Group Size & Capacity Constraints
    SELECT COUNT(*) INTO v_member_count FROM academic_project_roster_members WHERE roster_id = v_current_roster.id;
    v_new_member_count := v_member_count + CASE 
        WHEN v_req.change_type = 'add' THEN 1 
        WHEN v_req.change_type = 'remove' THEN -1 
        ELSE 0 
    END;

    IF v_fac_elig.id IS NOT NULL THEN
        IF v_fac_elig.capacity_mode = 'INDIVIDUAL' AND v_req.change_type = 'add' THEN
            RAISE EXCEPTION 'ALLOCATION_MODE_CHANGE_NOT_ALLOWED';
        END IF;

        IF v_fac_elig.min_students_per_group IS NOT NULL AND v_new_member_count < v_fac_elig.min_students_per_group THEN
            RAISE EXCEPTION 'MIN_GROUP_SIZE_VIOLATION';
        END IF;

        IF v_fac_elig.max_students_per_group IS NOT NULL AND v_new_member_count > v_fac_elig.max_students_per_group THEN
            RAISE EXCEPTION 'GROUP_SIZE_LIMIT_EXCEEDED';
        END IF;

        IF v_req.change_type = 'add' THEN
            SELECT COUNT(*) INTO v_allocated_students 
            FROM academic_active_student_allocations asa
            JOIN academic_project_allocations apa ON asa.allocation_id = apa.id
            WHERE apa.faculty_id = v_alloc.faculty_id AND asa.cycle_id = v_alloc.cycle_id AND asa.status = 'active';

            IF COALESCE(v_fac_elig.max_total_students, v_fac_elig.max_capacity) > 0 
               AND (v_allocated_students + 1) > COALESCE(v_fac_elig.max_total_students, v_fac_elig.max_capacity) THEN
                RAISE EXCEPTION 'FACULTY_STUDENT_CAPACITY_EXCEEDED';
            END IF;
        END IF;
    END IF;

    -- 7. ATOMIC MUTATION: Next Roster Version N+1
    INSERT INTO academic_project_rosters (allocation_id, version) 
    VALUES (v_alloc.id, v_current_roster.version + 1) 
    RETURNING id INTO v_new_roster_id;

    -- Clone members and apply delta
    FOR v_member IN SELECT * FROM academic_project_roster_members WHERE roster_id = v_current_roster.id LOOP
        IF v_req.change_type = 'remove' AND v_member.student_id = v_req.target_student_id THEN
            CONTINUE;
        ELSIF v_req.change_type = 'replace' AND v_member.student_id = v_req.target_student_id THEN
            INSERT INTO academic_project_roster_members (roster_id, student_id, role) 
            VALUES (v_new_roster_id, v_req.replacement_student_id, v_member.role);
            CONTINUE;
        END IF;
        INSERT INTO academic_project_roster_members (roster_id, student_id, role) 
        VALUES (v_new_roster_id, v_member.student_id, v_member.role);
    END LOOP;

    IF v_req.change_type = 'add' THEN
        INSERT INTO academic_project_roster_members (roster_id, student_id, role) 
        VALUES (v_new_roster_id, v_req.target_student_id, 'member');
    END IF;

    -- Update active student capacity tracking
    IF v_req.change_type = 'add' THEN
        INSERT INTO academic_active_student_allocations (
            allocation_id, student_id, cycle_id, status
        ) VALUES (
            v_alloc.id, v_req.target_student_id, v_alloc.cycle_id, 'active'
        ) ON CONFLICT (student_id, cycle_id) WHERE (status = 'active') DO NOTHING;
    ELSIF v_req.change_type = 'remove' THEN
        UPDATE academic_active_student_allocations 
        SET status = 'released', updated_at = NOW() 
        WHERE allocation_id = v_alloc.id AND student_id = v_req.target_student_id AND status = 'active';
    ELSIF v_req.change_type = 'replace' THEN
        UPDATE academic_active_student_allocations 
        SET status = 'released', updated_at = NOW() 
        WHERE allocation_id = v_alloc.id AND student_id = v_req.target_student_id AND status = 'active';
        
        INSERT INTO academic_active_student_allocations (
            allocation_id, student_id, cycle_id, status
        ) VALUES (
            v_alloc.id, v_req.replacement_student_id, v_alloc.cycle_id, 'active'
        ) ON CONFLICT (student_id, cycle_id) WHERE (status = 'active') DO NOTHING;
    END IF;

    -- Update request status
    UPDATE academic_roster_change_requests 
    SET status = 'approved', 
        reviewed_at = NOW(), 
        reviewed_by_admin_id = v_admin_user_id, 
        review_note = p_feedback, 
        updated_at = NOW()
    WHERE id = p_request_id;

    RETURN jsonb_build_object(
        'success', true, 
        'idempotent', false,
        'status', 'approved', 
        'new_roster_id', v_new_roster_id, 
        'new_version', v_current_roster.version + 1,
        'allocation_id', v_alloc.id,
        'main_team_id', v_alloc.main_team_id,
        'main_request_id', v_req.main_request_id,
        'change_type', v_req.change_type,
        'target_student_id', v_req.target_student_id,
        'target_student_email', v_target_email,
        'replacement_student_id', v_req.replacement_student_id,
        'replacement_student_email', v_replacement_email,
        'requested_by_email', v_requester_email,
        'review_note', p_feedback
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION approve_roster_change_request TO service_role, authenticated, anon;
