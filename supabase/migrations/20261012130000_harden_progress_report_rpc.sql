-- Migration: 20261012130000_harden_progress_report_rpc.sql
-- Goal: Harden submit_ams_progress_report RPC and progress report immutability

-- 1. Ensure Table Defaults for Privacy (Private by Default)
ALTER TABLE public.academic_progress_reports 
    ALTER COLUMN share_with_academic SET DEFAULT false,
    ALTER COLUMN share_with_students SET DEFAULT false;

-- 2. Ensure Constraints on academic_progress_reports
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_progress_alloc_report_num'
    ) THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_indexes WHERE indexname = 'idx_progress_alloc_report_num'
        ) THEN
            ALTER TABLE public.academic_progress_reports 
                ADD CONSTRAINT uq_progress_alloc_report_num UNIQUE (allocation_id, report_number);
        END IF;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_progress_main_external_ref'
    ) THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'academic_progress_reports_main_external_reference_key'
        ) THEN
            ALTER TABLE public.academic_progress_reports 
                ADD CONSTRAINT uq_progress_main_external_ref UNIQUE (main_external_reference);
        END IF;
    END IF;
END $$;

-- 3. Hardened Immutability Trigger
CREATE OR REPLACE FUNCTION public.trg_enforce_progress_immutability()
RETURNS TRIGGER AS $$
BEGIN
    -- Block modifications if submitted or shared
    IF OLD.status = 'submitted' OR OLD.share_with_academic = true OR OLD.share_with_students = true THEN
        RAISE EXCEPTION 'PROGRESS_REPORT_IMMUTABLE';
    END IF;

    -- Protect structural bindings on drafts
    IF NEW.roster_id != OLD.roster_id OR NEW.faculty_id != OLD.faculty_id OR NEW.allocation_id != OLD.allocation_id THEN
        RAISE EXCEPTION 'REPORT_BINDING_IMMUTABLE';
    END IF;

    IF NEW.status = 'submitted' AND OLD.status = 'draft' THEN
        NEW.submitted_at = pg_catalog.now();
    END IF;

    NEW.updated_at = pg_catalog.now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_progress_immutability ON public.academic_progress_reports;
CREATE TRIGGER trg_progress_immutability
BEFORE UPDATE ON public.academic_progress_reports
FOR EACH ROW
EXECUTE FUNCTION public.trg_enforce_progress_immutability();

-- 4. Hardened submit_ams_progress_report RPC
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

    -- 5. Validate Allocation and Supervisor Authorization (Row lock for concurrency safety)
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
          AND (rm.student_id::text = v_att_key OR (eu.main_auth_user_id IS NOT NULL AND eu.main_auth_user_id::text = v_att_key))
          AND eu.user_type = 'student';

        IF v_matched_student_id IS NULL THEN
            RAISE EXCEPTION 'ATTENDANCE_MEMBER_NOT_IN_ROSTER';
        END IF;
    END LOOP;

    -- Verify EVERY official roster member is represented
    FOR v_member_record IN
        SELECT rm.student_id, eu.main_auth_user_id
        FROM public.academic_project_roster_members rm
        JOIN public.external_users eu ON eu.id = rm.student_id
        WHERE rm.roster_id = v_current_roster_id
    LOOP
        IF NOT (
            p_attendance_records ? v_member_record.student_id::text
            OR (v_member_record.main_auth_user_id IS NOT NULL AND p_attendance_records ? v_member_record.main_auth_user_id::text)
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
            COALESCE(p_work_completed, ''), p_challenges, p_suggestions, p_conclusion_action_items,
            p_next_deliverable, p_next_review_date, p_qualitative_rating, COALESCE(p_attachments, '[]'::jsonb),
            v_share_with_academic, v_share_with_students,
            p_main_external_reference, pg_catalog.now(), pg_catalog.now(),
            CASE WHEN p_status = 'submitted' THEN pg_catalog.now() ELSE NULL END
        ) RETURNING id INTO v_new_report_id;

        RETURN v_new_report_id;
    EXCEPTION WHEN unique_violation THEN
        IF p_main_external_reference IS NOT NULL THEN
            SELECT id INTO v_new_report_id
            FROM public.academic_progress_reports
            WHERE main_external_reference = p_main_external_reference;

            IF v_new_report_id IS NOT NULL THEN
                RETURN v_new_report_id;
            END IF;
        END IF;
        RAISE;
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- 10. Security Grants Hardening
REVOKE ALL ON FUNCTION public.submit_ams_progress_report(UUID, UUID, TEXT, TIMESTAMPTZ, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, JSONB, BOOLEAN, BOOLEAN, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_ams_progress_report(UUID, UUID, TEXT, TIMESTAMPTZ, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, JSONB, BOOLEAN, BOOLEAN, UUID) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_ams_progress_report(UUID, UUID, TEXT, TIMESTAMPTZ, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, JSONB, BOOLEAN, BOOLEAN, UUID) TO service_role;
