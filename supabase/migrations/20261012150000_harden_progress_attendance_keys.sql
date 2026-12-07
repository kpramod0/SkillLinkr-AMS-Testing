
-- Hardened submit_ams_progress_report accepting AMS UUID, Main Auth UUID, or verified_email
CREATE OR REPLACE FUNCTION public.submit_ams_progress_report(
    p_allocation_id UUID,
    p_faculty_main_auth_id UUID,
    p_status TEXT,
    p_meeting_time TIMESTAMPTZ,
    p_attendance_records JSONB,
    p_work_completed TEXT,
    p_challenges TEXT,
    p_suggestions TEXT,
    p_conclusion_action_items TEXT,
    p_next_deliverable TEXT,
    p_next_review_date TIMESTAMPTZ,
    p_qualitative_rating TEXT,
    p_attachments JSONB,
    p_share_with_academic BOOLEAN,
    p_share_with_students BOOLEAN,
    p_main_external_reference UUID
) RETURNS UUID AS $$
DECLARE
    v_alloc RECORD;
    v_faculty_ams_id UUID;
    v_current_roster_id UUID;
    v_report_number INTEGER;
    v_existing_report_id UUID;
    v_new_report_id UUID;
    v_share_with_academic BOOLEAN;
    v_share_with_students BOOLEAN;
    v_roster_member_count INTEGER;
    v_att_count INTEGER;
    v_att_key TEXT;
    v_att_val TEXT;
    v_matched_student_id UUID;
    v_member_record RECORD;
BEGIN
    -- 1. Status Validation
    IF p_status IS NULL OR p_status NOT IN ('draft', 'submitted') THEN
        RAISE EXCEPTION 'INVALID_PROGRESS_STATUS';
    END IF;

    -- 2. Privacy Defaults: Safe private defaults when absent/null
    v_share_with_academic := COALESCE(p_share_with_academic, false);
    v_share_with_students := COALESCE(p_share_with_students, false);

    -- 3. Idempotency Check
    IF p_main_external_reference IS NOT NULL THEN
        SELECT id INTO v_existing_report_id 
        FROM public.academic_progress_reports 
        WHERE main_external_reference = p_main_external_reference;

        IF v_existing_report_id IS NOT NULL THEN
            RETURN v_existing_report_id;
        END IF;
    END IF;

    -- 4. Validate Faculty Identity
    SELECT id INTO v_faculty_ams_id
    FROM public.external_users
    WHERE main_auth_user_id = p_faculty_main_auth_id AND user_type = 'faculty';

    IF v_faculty_ams_id IS NULL THEN
        RAISE EXCEPTION 'FACULTY_NOT_FOUND';
    END IF;

    -- 5. Validate Allocation and Supervisor Authorization
    SELECT * INTO v_alloc
    FROM public.academic_project_allocations
    WHERE id = p_allocation_id FOR UPDATE;

    IF v_alloc.id IS NULL THEN
        RAISE EXCEPTION 'ALLOCATION_NOT_FOUND';
    END IF;

    IF v_alloc.status != 'active' THEN
        RAISE EXCEPTION 'ALLOCATION_NOT_ACTIVE';
    END IF;

    IF v_alloc.faculty_id != v_faculty_ams_id THEN
        RAISE EXCEPTION 'NOT_PROJECT_SUPERVISOR';
    END IF;

    -- 6. Get Current Official Roster Snapshot
    SELECT id INTO v_current_roster_id
    FROM public.academic_project_rosters
    WHERE allocation_id = p_allocation_id
    ORDER BY version DESC LIMIT 1;

    IF v_current_roster_id IS NULL THEN
        RAISE EXCEPTION 'ROSTER_NOT_FOUND';
    END IF;

    -- 7. Validate Attendance Records against Official Roster Members
    IF p_attendance_records IS NULL OR pg_catalog.jsonb_typeof(p_attendance_records) != 'object' THEN
        RAISE EXCEPTION 'ATTENDANCE_INCOMPLETE';
    END IF;

    SELECT COUNT(*) INTO v_roster_member_count
    FROM public.academic_project_roster_members
    WHERE roster_id = v_current_roster_id;

    IF v_roster_member_count = 0 THEN
        RAISE EXCEPTION 'ROSTER_HAS_NO_MEMBERS';
    END IF;

    SELECT COUNT(*) INTO v_att_count
    FROM pg_catalog.jsonb_object_keys(p_attendance_records);

    IF v_att_count = 0 THEN
        RAISE EXCEPTION 'ATTENDANCE_INCOMPLETE';
    END IF;

    -- Validate each attendance entry (values must be present/absent/true/false, keys must be official roster students)
    FOR v_att_key, v_att_val IN 
        SELECT key, value FROM pg_catalog.jsonb_each_text(p_attendance_records)
    LOOP
        IF v_att_val IS NULL OR pg_catalog.lower(v_att_val) NOT IN ('present', 'absent', 'true', 'false') THEN
            RAISE EXCEPTION 'INVALID_ATTENDANCE_VALUE';
        END IF;

        SELECT rm.student_id INTO v_matched_student_id
        FROM public.academic_project_roster_members rm
        JOIN public.external_users eu ON eu.id = rm.student_id
        WHERE rm.roster_id = v_current_roster_id
          AND (
            rm.student_id::text = v_att_key 
            OR (eu.main_auth_user_id IS NOT NULL AND eu.main_auth_user_id::text = v_att_key)
            OR LOWER(eu.verified_email) = LOWER(v_att_key)
          )
          AND eu.user_type = 'student';

        IF v_matched_student_id IS NULL THEN
            RAISE EXCEPTION 'ATTENDANCE_MEMBER_NOT_IN_ROSTER';
        END IF;
    END LOOP;

    -- Verify EVERY official roster member is represented
    FOR v_member_record IN
        SELECT rm.student_id, eu.main_auth_user_id, eu.verified_email
        FROM public.academic_project_roster_members rm
        JOIN public.external_users eu ON eu.id = rm.student_id
        WHERE rm.roster_id = v_current_roster_id
    LOOP
        IF NOT (
            p_attendance_records ? v_member_record.student_id::text
            OR (v_member_record.main_auth_user_id IS NOT NULL AND p_attendance_records ? v_member_record.main_auth_user_id::text)
            OR (v_member_record.verified_email IS NOT NULL AND p_attendance_records ? v_member_record.verified_email)
            OR (v_member_record.verified_email IS NOT NULL AND p_attendance_records ? LOWER(v_member_record.verified_email))
        ) THEN
            RAISE EXCEPTION 'ATTENDANCE_INCOMPLETE';
        END IF;
    END LOOP;

    -- Ensure exact count match (no duplicate representations or extras)
    IF v_att_count != v_roster_member_count THEN
        RAISE EXCEPTION 'ATTENDANCE_MEMBER_NOT_IN_ROSTER';
    END IF;

    -- 8. Calculate Sequence Number (Concurrency Safe under allocation row lock)
    SELECT COALESCE(MAX(report_number), 0) + 1 INTO v_report_number
    FROM public.academic_progress_reports
    WHERE allocation_id = p_allocation_id;

    -- 9. Insert Report with Idempotency Conflict Handling
    BEGIN
        INSERT INTO public.academic_progress_reports (
            institution_id, allocation_id, roster_id, faculty_id, report_number,
            status, meeting_time, attendance_records, work_completed, challenges,
            suggestions, conclusion_action_items, next_deliverable, next_review_date,
            qualitative_rating, attachments, share_with_academic, share_with_students,
            main_external_reference, created_at, updated_at, submitted_at
        ) VALUES (
            v_alloc.institution_id, p_allocation_id, v_current_roster_id, v_faculty_ams_id, v_report_number,
            p_status, COALESCE(p_meeting_time, pg_catalog.now()), p_attendance_records,
            p_work_completed, p_challenges, p_suggestions, p_conclusion_action_items,
            p_next_deliverable, p_next_review_date, p_qualitative_rating,
            COALESCE(p_attachments, '[]'::jsonb), v_share_with_academic, v_share_with_students,
            p_main_external_reference, pg_catalog.now(), pg_catalog.now(),
            CASE WHEN p_status = 'submitted' THEN pg_catalog.now() ELSE NULL END
        ) RETURNING id INTO v_new_report_id;

        RETURN v_new_report_id;
    EXCEPTION WHEN unique_violation THEN
        IF p_main_external_reference IS NOT NULL THEN
            SELECT id INTO v_existing_report_id
            FROM public.academic_progress_reports
            WHERE main_external_reference = p_main_external_reference;

            IF v_existing_report_id IS NOT NULL THEN
                RETURN v_existing_report_id;
            END IF;
        END IF;
        RAISE;
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Hardened update_ams_progress_report
CREATE OR REPLACE FUNCTION public.update_ams_progress_report(
    p_report_id UUID,
    p_faculty_main_auth_id UUID,
    p_action TEXT, -- 'update' or 'submit'
    p_meeting_time TIMESTAMPTZ,
    p_attendance_records JSONB,
    p_work_completed TEXT,
    p_challenges TEXT,
    p_suggestions TEXT,
    p_conclusion_action_items TEXT,
    p_next_deliverable TEXT,
    p_next_review_date TIMESTAMPTZ,
    p_qualitative_rating TEXT,
    p_attachments JSONB,
    p_share_with_academic BOOLEAN,
    p_share_with_students BOOLEAN
) RETURNS JSONB AS $$
DECLARE
    v_report RECORD;
    v_faculty_ams_id UUID;
    v_current_roster_id UUID;
    v_member RECORD;
    v_missing_attendance TEXT;
BEGIN
    -- 1. Validate Faculty Identity
    SELECT id INTO v_faculty_ams_id
    FROM public.external_users
    WHERE main_auth_user_id = p_faculty_main_auth_id AND user_type = 'faculty';

    IF v_faculty_ams_id IS NULL THEN
        RAISE EXCEPTION 'FACULTY_NOT_FOUND';
    END IF;

    -- 2. Fetch and lock report
    SELECT * INTO v_report
    FROM public.academic_progress_reports
    WHERE id = p_report_id FOR UPDATE;

    IF v_report.id IS NULL THEN
        RAISE EXCEPTION 'REPORT_NOT_FOUND';
    END IF;

    IF v_report.faculty_id != v_faculty_ams_id THEN
        RAISE EXCEPTION 'NOT_PROJECT_SUPERVISOR';
    END IF;

    IF v_report.status = 'submitted' THEN
        RAISE EXCEPTION 'REPORT_ALREADY_SUBMITTED';
    END IF;

    -- 3. Prepare Update Fields
    IF p_meeting_time IS NOT NULL THEN v_report.meeting_time = p_meeting_time; END IF;
    IF p_attendance_records IS NOT NULL THEN v_report.attendance_records = p_attendance_records; END IF;
    IF p_work_completed IS NOT NULL THEN v_report.work_completed = p_work_completed; END IF;
    IF p_challenges IS NOT NULL THEN v_report.challenges = p_challenges; END IF;
    IF p_suggestions IS NOT NULL THEN v_report.suggestions = p_suggestions; END IF;
    IF p_conclusion_action_items IS NOT NULL THEN v_report.conclusion_action_items = p_conclusion_action_items; END IF;
    IF p_next_deliverable IS NOT NULL THEN v_report.next_deliverable = p_next_deliverable; END IF;
    IF p_next_review_date IS NOT NULL THEN v_report.next_review_date = p_next_review_date; END IF;
    IF p_qualitative_rating IS NOT NULL THEN v_report.qualitative_rating = p_qualitative_rating; END IF;
    IF p_attachments IS NOT NULL THEN v_report.attachments = p_attachments; END IF;
    IF p_share_with_academic IS NOT NULL THEN v_report.share_with_academic = p_share_with_academic; END IF;
    IF p_share_with_students IS NOT NULL THEN v_report.share_with_students = p_share_with_students; END IF;

    -- 4. Validation: No extra students in attendance records
    IF v_report.attendance_records IS NOT NULL THEN
        FOR v_missing_attendance IN SELECT jsonb_object_keys(v_report.attendance_records) LOOP
            IF NOT EXISTS (
                SELECT 1 FROM public.academic_project_roster_members rm
                JOIN public.external_users eu ON eu.id = rm.student_id
                WHERE rm.roster_id = v_report.roster_id 
                  AND (
                    rm.student_id::text = v_missing_attendance 
                    OR (eu.main_auth_user_id IS NOT NULL AND eu.main_auth_user_id::text = v_missing_attendance)
                    OR LOWER(eu.verified_email) = LOWER(v_missing_attendance)
                  )
            ) THEN
                RAISE EXCEPTION 'INVALID_ATTENDANCE_ROSTER:%', v_missing_attendance;
            END IF;
        END LOOP;
    END IF;

    -- 5. Submit-specific validations
    IF p_action = 'submit' THEN
        SELECT id INTO v_current_roster_id
        FROM public.academic_project_rosters
        WHERE allocation_id = v_report.allocation_id
        ORDER BY version DESC LIMIT 1;

        IF v_report.roster_id != v_current_roster_id THEN
            RAISE EXCEPTION 'ROSTER_CHANGED_SINCE_DRAFT';
        END IF;

        FOR v_member IN 
            SELECT rm.student_id, eu.main_auth_user_id, eu.verified_email
            FROM public.academic_project_roster_members rm
            JOIN public.external_users eu ON eu.id = rm.student_id
            WHERE rm.roster_id = v_report.roster_id
        LOOP
            IF NOT (
                v_report.attendance_records ? v_member.student_id::text
                OR (v_member.main_auth_user_id IS NOT NULL AND v_report.attendance_records ? v_member.main_auth_user_id::text)
                OR (v_member.verified_email IS NOT NULL AND v_report.attendance_records ? v_member.verified_email)
                OR (v_member.verified_email IS NOT NULL AND v_report.attendance_records ? LOWER(v_member.verified_email))
            ) THEN
                RAISE EXCEPTION 'INCOMPLETE_ATTENDANCE:%', v_member.student_id;
            END IF;
        END LOOP;

        v_report.status = 'submitted';
    END IF;

    UPDATE public.academic_progress_reports SET
        meeting_time = v_report.meeting_time,
        attendance_records = v_report.attendance_records,
        work_completed = v_report.work_completed,
        challenges = v_report.challenges,
        suggestions = v_report.suggestions,
        conclusion_action_items = v_report.conclusion_action_items,
        next_deliverable = v_report.next_deliverable,
        next_review_date = v_report.next_review_date,
        qualitative_rating = v_report.qualitative_rating,
        attachments = v_report.attachments,
        share_with_academic = v_report.share_with_academic,
        share_with_students = v_report.share_with_students,
        status = v_report.status,
        updated_at = pg_catalog.now()
    WHERE id = p_report_id;

    RETURN jsonb_build_object(
        'id', v_report.id,
        'report_number', v_report.report_number,
        'status', v_report.status,
        'share_with_academic', v_report.share_with_academic,
        'share_with_students', v_report.share_with_students
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';
