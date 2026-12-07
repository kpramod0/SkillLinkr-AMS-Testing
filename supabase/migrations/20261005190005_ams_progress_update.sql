-- Migration: 20261005190005_ams_progress_update.sql
-- Goal: Add PATCH update and submit capabilities for AMS progress reports with roster-change validation

CREATE OR REPLACE FUNCTION update_ams_progress_report(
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
    FROM external_users
    WHERE main_auth_user_id = p_faculty_main_auth_id AND user_type = 'faculty';

    IF v_faculty_ams_id IS NULL THEN
        RAISE EXCEPTION 'FACULTY_NOT_FOUND';
    END IF;

    -- 2. Fetch and lock report
    SELECT * INTO v_report
    FROM academic_progress_reports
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
            IF NOT EXISTS (SELECT 1 FROM academic_project_roster_members WHERE roster_id = v_report.roster_id AND student_id::text = v_missing_attendance) THEN
                RAISE EXCEPTION 'INVALID_ATTENDANCE_ROSTER:%', v_missing_attendance;
            END IF;
        END LOOP;
    END IF;

    -- 4. Submit-specific validations
    IF p_action = 'submit' THEN
        -- Get current official roster snapshot
        SELECT id INTO v_current_roster_id
        FROM academic_project_rosters
        WHERE allocation_id = v_report.allocation_id
        ORDER BY version DESC LIMIT 1;

        -- Conflict check: roster changed since draft was created
        IF v_report.roster_id != v_current_roster_id THEN
            RAISE EXCEPTION 'ROSTER_CHANGED_SINCE_DRAFT';
        END IF;



        -- Attendance completeness check against roster snapshot
        FOR v_member IN SELECT student_id FROM academic_project_roster_members WHERE roster_id = v_report.roster_id LOOP
            IF NOT (v_report.attendance_records ? v_member.student_id::text) THEN
                v_missing_attendance := v_member.student_id::text;
                RAISE EXCEPTION 'INCOMPLETE_ATTENDANCE:%', v_missing_attendance;
            END IF;
        END LOOP;

        v_report.status = 'submitted';
        v_report.submitted_at = now();
    END IF;

    -- 5. Update Report
    UPDATE academic_progress_reports
    SET 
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
        submitted_at = v_report.submitted_at,
        updated_at = now()
    WHERE id = p_report_id;

    RETURN jsonb_build_object('success', true, 'report_id', p_report_id, 'status', v_report.status);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION update_ams_progress_report FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION update_ams_progress_report TO service_role;
