-- Migration: 20261005190003_ams_progress_authority.sql
-- Goal: Establish canonical academic_progress_reports table in AMS

CREATE TABLE IF NOT EXISTS academic_progress_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
    allocation_id UUID NOT NULL REFERENCES academic_project_allocations(id) ON DELETE RESTRICT,
    roster_id UUID NOT NULL REFERENCES academic_project_rosters(id) ON DELETE RESTRICT,
    faculty_id UUID NOT NULL REFERENCES external_users(id) ON DELETE RESTRICT,
    report_number INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'submitted')),
    meeting_time TIMESTAMPTZ NOT NULL DEFAULT now(),
    attendance_records JSONB NOT NULL DEFAULT '{}'::jsonb,
    work_completed TEXT NOT NULL DEFAULT '',
    challenges TEXT,
    suggestions TEXT,
    conclusion_action_items TEXT,
    next_deliverable TEXT,
    next_review_date TIMESTAMPTZ,
    qualitative_rating TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    share_with_academic BOOLEAN NOT NULL DEFAULT true,
    share_with_students BOOLEAN NOT NULL DEFAULT false,
    main_external_reference UUID UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    submitted_at TIMESTAMPTZ
);

-- Indexes for performance and uniqueness
CREATE UNIQUE INDEX IF NOT EXISTS idx_progress_alloc_report_num ON academic_progress_reports(allocation_id, report_number);
CREATE INDEX IF NOT EXISTS idx_progress_alloc ON academic_progress_reports(allocation_id);
CREATE INDEX IF NOT EXISTS idx_progress_faculty ON academic_progress_reports(faculty_id);
CREATE INDEX IF NOT EXISTS idx_progress_institution ON academic_progress_reports(institution_id);

-- RLS
ALTER TABLE academic_progress_reports ENABLE ROW LEVEL SECURITY;

-- Allow Super Admins
CREATE POLICY "Super Admins full access to progress reports" ON academic_progress_reports
FOR ALL USING (public.is_super_admin());

-- Allow Academic Admins to view reports in their institution
CREATE POLICY "Academic Admins view progress reports in institution" ON academic_progress_reports
FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM academic_admin_assignments aaa
        WHERE aaa.auth_user_id = auth.uid()
        AND aaa.institution_id = academic_progress_reports.institution_id
        AND aaa.status = 'active'
    )
);

-- Immutability Trigger for Submitted Reports
CREATE OR REPLACE FUNCTION trg_enforce_progress_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.status = 'submitted' THEN
        RAISE EXCEPTION 'PROGRESS_REPORT_IMMUTABLE';
    END IF;

    IF NEW.status = 'submitted' AND OLD.status = 'draft' THEN
        NEW.submitted_at = now();
    END IF;

    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_progress_immutability ON academic_progress_reports;
CREATE TRIGGER trg_progress_immutability
BEFORE UPDATE ON academic_progress_reports
FOR EACH ROW
EXECUTE FUNCTION trg_enforce_progress_immutability();

-- Internal Submit RPC (called by Main service role)
CREATE OR REPLACE FUNCTION submit_ams_progress_report(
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
BEGIN
    -- 1. Idempotency Check
    IF p_main_external_reference IS NOT NULL THEN
        SELECT id INTO v_existing_report_id 
        FROM academic_progress_reports 
        WHERE main_external_reference = p_main_external_reference;

        IF v_existing_report_id IS NOT NULL THEN
            -- If already exists, update if still draft? Or just reject/return id?
            -- Retrying idempotent request should just return the ID if already submitted.
            -- If we want to allow idempotent UPSERTs for drafts, we could update here.
            -- Let's just return the existing ID for now to be safe.
            RETURN v_existing_report_id;
        END IF;
    END IF;

    -- 2. Validate Faculty Identity
    SELECT id INTO v_faculty_ams_id
    FROM external_users
    WHERE main_auth_user_id = p_faculty_main_auth_id AND user_type = 'faculty';

    IF v_faculty_ams_id IS NULL THEN
        RAISE EXCEPTION 'FACULTY_NOT_FOUND';
    END IF;

    -- 3. Validate Allocation and Supervisor Authorization
    SELECT * INTO v_alloc
    FROM academic_project_allocations
    WHERE id = p_allocation_id FOR UPDATE; -- lock allocation to prevent race conditions on report_number

    IF v_alloc.id IS NULL THEN
        RAISE EXCEPTION 'ALLOCATION_NOT_FOUND';
    END IF;

    IF v_alloc.status != 'active' THEN
        RAISE EXCEPTION 'ALLOCATION_NOT_ACTIVE';
    END IF;

    IF v_alloc.faculty_id != v_faculty_ams_id THEN
        RAISE EXCEPTION 'NOT_PROJECT_SUPERVISOR';
    END IF;

    -- 4. Get Current Official Roster Snapshot
    SELECT id INTO v_current_roster_id
    FROM academic_project_rosters
    WHERE allocation_id = p_allocation_id
    ORDER BY version DESC LIMIT 1;

    IF v_current_roster_id IS NULL THEN
        RAISE EXCEPTION 'ROSTER_NOT_FOUND';
    END IF;

    -- 5. Calculate Sequence
    SELECT COALESCE(MAX(report_number), 0) + 1 INTO v_report_number
    FROM academic_progress_reports
    WHERE allocation_id = p_allocation_id;

    -- 6. Insert Report
    INSERT INTO academic_progress_reports (
        institution_id, allocation_id, roster_id, faculty_id, report_number,
        status, meeting_time, attendance_records, work_completed, challenges,
        suggestions, conclusion_action_items, next_deliverable, next_review_date,
        qualitative_rating, attachments, share_with_academic, share_with_students,
        main_external_reference, submitted_at
    ) VALUES (
        v_alloc.institution_id, p_allocation_id, v_current_roster_id, v_faculty_ams_id, v_report_number,
        p_status, COALESCE(p_meeting_time, now()), COALESCE(p_attendance_records, '{}'::jsonb),
        COALESCE(p_work_completed, ''), p_challenges, p_suggestions, p_conclusion_action_items,
        p_next_deliverable, p_next_review_date, p_qualitative_rating, COALESCE(p_attachments, '[]'::jsonb),
        COALESCE(p_share_with_academic, true), COALESCE(p_share_with_students, false),
        p_main_external_reference,
        CASE WHEN p_status = 'submitted' THEN now() ELSE NULL END
    ) RETURNING id INTO v_new_report_id;

    RETURN v_new_report_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Revoke direct access from UI users, only backend service should execute this RPC
REVOKE EXECUTE ON FUNCTION submit_ams_progress_report FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION submit_ams_progress_report TO service_role;
