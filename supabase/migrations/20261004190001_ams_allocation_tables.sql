-- ============================================================
-- AMS DATABASE OFFICIAL ACADEMIC ALLOCATION TABLES
-- ============================================================

BEGIN;

-- 1. Official Project Allocations
CREATE TABLE IF NOT EXISTS public.academic_project_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id_code TEXT UNIQUE NOT NULL,
    cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE RESTRICT,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    faculty_id UUID NOT NULL REFERENCES public.external_users(id) ON DELETE RESTRICT,
    main_supervision_request_id UUID UNIQUE NOT NULL, -- Mandatory idempotency key
    main_team_id UUID NOT NULL,
    team_name_snapshot TEXT NOT NULL,
    team_lead_external_user_id UUID NOT NULL REFERENCES public.external_users(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'active',
    allocated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_academic_project_allocations_faculty_cycle ON public.academic_project_allocations(faculty_id, cycle_id) WHERE status = 'active';

-- 2. Official Roster Versions
CREATE TABLE IF NOT EXISTS public.academic_project_rosters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    allocation_id UUID NOT NULL REFERENCES public.academic_project_allocations(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(allocation_id, version)
);

-- 3. Official Roster Members
CREATE TABLE IF NOT EXISTS public.academic_project_roster_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roster_id UUID NOT NULL REFERENCES public.academic_project_rosters(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.external_users(id) ON DELETE RESTRICT,
    role TEXT NOT NULL DEFAULT 'member',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(roster_id, student_id)
);

-- 4. Fast Lookup for Active Student Allocations
CREATE TABLE IF NOT EXISTS public.academic_active_student_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    allocation_id UUID NOT NULL REFERENCES public.academic_project_allocations(id) ON DELETE CASCADE,
    cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE RESTRICT,
    student_id UUID NOT NULL REFERENCES public.external_users(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_student_allocation ON public.academic_active_student_allocations(student_id, cycle_id) WHERE status = 'active';

-- 5. RPC
CREATE OR REPLACE FUNCTION allocate_academic_project_ams(
    p_main_supervision_request_id UUID,
    p_cycle_id UUID,
    p_faculty_id UUID,
    p_main_team_id UUID,
    p_team_name TEXT,
    p_team_lead_id UUID,
    p_member_ids UUID[]
)
RETURNS JSONB AS $$
DECLARE
    v_existing_alloc RECORD;
    v_faculty_elig RECORD;
    v_cycle RECORD;
    v_member_count INTEGER;
    v_curr_group_count INTEGER;
    v_curr_student_count INTEGER;
    v_student UUID;
    v_seq_num INTEGER;
    v_project_id_code TEXT;
    v_alloc_id UUID;
    v_roster_id UUID;
BEGIN
    SELECT * INTO v_existing_alloc 
    FROM public.academic_project_allocations 
    WHERE main_supervision_request_id = p_main_supervision_request_id;
    
    IF v_existing_alloc IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'idempotent', true,
            'allocation_id', v_existing_alloc.id,
            'project_id_code', v_existing_alloc.project_id_code
        );
    END IF;

    SELECT * INTO v_faculty_elig 
    FROM public.faculty_eligibility
    WHERE cycle_id = p_cycle_id AND faculty_id = p_faculty_id
    FOR UPDATE;

    IF v_faculty_elig IS NULL THEN
        RAISE EXCEPTION 'FACULTY_NOT_ELIGIBLE: Faculty does not have eligibility for this cycle.';
    END IF;

    SELECT * INTO v_cycle FROM public.academic_cycles WHERE id = p_cycle_id;
    IF v_cycle IS NULL OR v_cycle.status <> 'active' THEN
        RAISE EXCEPTION 'CYCLE_INACTIVE: Academic Cycle is inactive or missing.';
    END IF;

    v_member_count := array_length(p_member_ids, 1);
    IF v_member_count IS NULL OR v_member_count = 0 THEN
        RAISE EXCEPTION 'INVALID_REQUEST: Roster must contain at least one member.';
    END IF;

    IF v_faculty_elig.capacity_mode = 'groups' THEN
        IF v_faculty_elig.min_students_per_group IS NOT NULL AND v_member_count < v_faculty_elig.min_students_per_group THEN
            RAISE EXCEPTION 'GROUP_TOO_SMALL: Team size (%) is below required minimum (%).', v_member_count, v_faculty_elig.min_students_per_group;
        END IF;
        IF v_faculty_elig.max_students_per_group IS NOT NULL AND v_member_count > v_faculty_elig.max_students_per_group THEN
            RAISE EXCEPTION 'GROUP_TOO_LARGE: Team size (%) exceeds maximum allowed (%).', v_member_count, v_faculty_elig.max_students_per_group;
        END IF;
    END IF;

    SELECT COUNT(*) INTO v_curr_group_count
    FROM public.academic_project_allocations
    WHERE faculty_id = p_faculty_id AND cycle_id = p_cycle_id AND status = 'active';

    SELECT COUNT(*) INTO v_curr_student_count
    FROM public.academic_active_student_allocations asa
    JOIN public.academic_project_allocations apa ON asa.allocation_id = apa.id
    WHERE apa.faculty_id = p_faculty_id AND apa.cycle_id = p_cycle_id AND asa.status = 'active';

    IF v_faculty_elig.capacity_mode = 'groups' AND v_faculty_elig.max_groups IS NOT NULL THEN
        IF v_curr_group_count >= v_faculty_elig.max_groups THEN
            RAISE EXCEPTION 'GROUP_CAPACITY_EXCEEDED: Faculty group capacity limit reached.';
        END IF;
    END IF;

    IF v_faculty_elig.max_total_students IS NOT NULL THEN
        IF (v_curr_student_count + v_member_count) > v_faculty_elig.max_total_students THEN
            RAISE EXCEPTION 'STUDENT_CAPACITY_EXCEEDED: Faculty total student capacity limit reached.';
        END IF;
    END IF;

    SELECT COALESCE(MAX(SUBSTRING(project_id_code FROM '[0-9]+$')::INTEGER), 0) + 1 INTO v_seq_num
    FROM public.academic_project_allocations
    WHERE institution_id = v_cycle.institution_id;
    
    v_project_id_code := 'SL-' || UPPER(SUBSTRING(v_cycle.id::TEXT, 1, 8)) || '-' || LPAD(v_seq_num::TEXT, 4, '0');

    INSERT INTO public.academic_project_allocations (
        project_id_code, cycle_id, institution_id, faculty_id,
        main_supervision_request_id, main_team_id, team_name_snapshot,
        team_lead_external_user_id, status
    ) VALUES (
        v_project_id_code, p_cycle_id, v_cycle.institution_id, p_faculty_id,
        p_main_supervision_request_id, p_main_team_id, p_team_name,
        p_team_lead_id, 'active'
    ) RETURNING id INTO v_alloc_id;

    INSERT INTO public.academic_project_rosters (allocation_id, version)
    VALUES (v_alloc_id, 1) RETURNING id INTO v_roster_id;

    FOREACH v_student IN ARRAY p_member_ids LOOP
        IF NOT EXISTS (
            SELECT 1 FROM public.academic_student_eligibility 
            WHERE student_id = v_student AND cycle_id = p_cycle_id AND status = 'eligible'
        ) THEN
            RAISE EXCEPTION 'TEAM_MEMBER_NOT_ELIGIBLE: Student % is not eligible for this cycle.', v_student;
        END IF;

        INSERT INTO public.academic_project_roster_members (roster_id, student_id, role)
        VALUES (v_roster_id, v_student, CASE WHEN v_student = p_team_lead_id THEN 'lead' ELSE 'member' END);

        BEGIN
            INSERT INTO public.academic_active_student_allocations (allocation_id, cycle_id, student_id, status)
            VALUES (v_alloc_id, p_cycle_id, v_student, 'active');
        EXCEPTION WHEN unique_violation THEN
            RAISE EXCEPTION 'STUDENT_ALREADY_ALLOCATED: Student % already has an active project in this cycle.', v_student;
        END;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'idempotent', false,
        'allocation_id', v_alloc_id,
        'project_id_code', v_project_id_code,
        'allocated_students', v_curr_student_count + v_member_count,
        'allocated_groups', v_curr_group_count + 1
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

COMMIT;

-- Enable RLS
ALTER TABLE public.academic_project_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_project_rosters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_project_roster_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_active_student_allocations ENABLE ROW LEVEL SECURITY;

-- No public policies created. All access is via SECURITY DEFINER RPC and Service Role.

-- Revoke default public execution privileges to enforce internal-only service execution
REVOKE EXECUTE ON FUNCTION public.allocate_academic_project_ams(uuid, uuid, uuid, uuid, text, uuid, uuid[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.allocate_academic_project_ams(uuid, uuid, uuid, uuid, text, uuid, uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION public.allocate_academic_project_ams(uuid, uuid, uuid, uuid, text, uuid, uuid[]) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_academic_project_ams(uuid, uuid, uuid, uuid, text, uuid, uuid[]) TO service_role;
