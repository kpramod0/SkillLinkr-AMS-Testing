-- Migration: 20261027000002_team_id_generation_format.sql
-- Format: SL-<University in short>-<Cycle in short>-<5 digit sequence> (e.g. SL-KIIT-MJ2026-00001, SL-KIIT-MN2026-00001)

-- 1. Helper function to generate standardized project/team ID code
CREATE OR REPLACE FUNCTION public.generate_ams_project_id_code(
    p_cycle_id UUID,
    p_institution_id UUID DEFAULT NULL
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cycle RECORD;
    v_inst RECORD;
    v_univ_short TEXT;
    v_cycle_short TEXT;
    v_combined TEXT;
    v_type_code TEXT;
    v_year TEXT;
    v_prefix TEXT;
    v_seq_num INTEGER;
    v_words TEXT[];
    v_initials TEXT := '';
BEGIN
    -- Fetch cycle
    SELECT * INTO v_cycle FROM public.academic_cycles WHERE id = p_cycle_id;
    IF v_cycle IS NULL THEN
        RETURN 'SL-UNIV-CYC' || TO_CHAR(CURRENT_DATE, 'YYYY') || '-00001';
    END IF;

    -- Fetch institution
    SELECT * INTO v_inst FROM public.institutions 
    WHERE id = COALESCE(p_institution_id, v_cycle.institution_id);

    -- University Short Name: prefer short_name, code, or domain prefix
    v_univ_short := UPPER(COALESCE(
        NULLIF(TRIM(v_inst.short_name), ''),
        NULLIF(TRIM(v_inst.code), ''),
        (SELECT UPPER(SPLIT_PART(domain, '.', 1)) FROM public.institution_domains WHERE institution_id = v_inst.id LIMIT 1),
        'UNIV'
    ));
    v_univ_short := REGEXP_REPLACE(v_univ_short, '[^A-Z0-9]', '', 'g');
    IF v_univ_short = '' THEN v_univ_short := 'UNIV'; END IF;

    -- Cycle Short Name: combine module, name, and period
    v_combined := COALESCE(v_cycle.academic_module, '') || ' ' || COALESCE(v_cycle.name, '') || ' ' || COALESCE(v_cycle.academic_period, '');

    -- Determine cycle type code
    IF v_combined ~* 'major' THEN
        v_type_code := 'MJ';
    ELSIF v_combined ~* 'minor' THEN
        v_type_code := 'MN';
    ELSIF v_combined ~* 'capstone' THEN
        v_type_code := 'CP';
    ELSIF v_combined ~* 'research' THEN
        v_type_code := 'RS';
    ELSIF v_combined ~* 'intern' THEN
        v_type_code := 'IN';
    ELSE
        v_words := REGEXP_SPLIT_TO_ARRAY(TRIM(COALESCE(NULLIF(v_cycle.name, ''), NULLIF(v_cycle.academic_module, ''), 'CYC')), '[\s_-]+');
        IF ARRAY_LENGTH(v_words, 1) >= 2 THEN
            FOR i IN 1..LEAST(ARRAY_LENGTH(v_words, 1), 4) LOOP
                v_initials := v_initials || UPPER(SUBSTRING(v_words[i] FROM 1 FOR 1));
            END LOOP;
            v_type_code := v_initials;
        ELSE
            v_type_code := UPPER(SUBSTRING(COALESCE(v_words[1], 'CYC') FROM 1 FOR 3));
        END IF;
    END IF;
    v_type_code := REGEXP_REPLACE(v_type_code, '[^A-Z0-9]', '', 'g');
    IF v_type_code = '' THEN v_type_code := 'CYC'; END IF;

    -- Determine Year (4 digits)
    v_year := SUBSTRING(v_combined FROM '(?:19|20)[0-9]{2}');
    IF v_year IS NULL OR v_year = '' THEN
        IF v_cycle.start_date IS NOT NULL THEN
            v_year := TO_CHAR(v_cycle.start_date, 'YYYY');
        ELSIF v_cycle.created_at IS NOT NULL THEN
            v_year := TO_CHAR(v_cycle.created_at, 'YYYY');
        ELSE
            v_year := TO_CHAR(CURRENT_DATE, 'YYYY');
        END IF;
    END IF;

    v_cycle_short := v_type_code || v_year;
    v_prefix := 'SL-' || v_univ_short || '-' || v_cycle_short || '-';

    -- Sequence Number (5 digits)
    SELECT COALESCE(MAX(SUBSTRING(project_id_code FROM '[0-9]{1,6}$')::INTEGER), 0) + 1 INTO v_seq_num
    FROM public.academic_project_allocations
    WHERE project_id_code LIKE (v_prefix || '%');

    RETURN v_prefix || LPAD(v_seq_num::TEXT, 5, '0');
END;
$$;

-- 2. Update allocate_academic_project_ams RPC to use generate_ams_project_id_code
CREATE OR REPLACE FUNCTION public.allocate_academic_project_ams(
    p_main_supervision_request_id uuid,
    p_cycle_id uuid,
    p_faculty_id uuid,
    p_main_team_id uuid,
    p_team_name text,
    p_team_lead_id uuid,
    p_member_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_cycle RECORD;
    v_faculty_elig RECORD;
    v_member_count INT;
    v_curr_group_count INT;
    v_curr_student_count INT;
    v_alloc_id UUID;
    v_roster_id UUID;
    v_student UUID;
    v_project_id_code TEXT;
BEGIN
    SELECT * INTO v_cycle FROM public.academic_cycles WHERE id = p_cycle_id AND status = 'active';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'CYCLE_NOT_ACTIVE: Academic cycle % is not active or does not exist.', p_cycle_id;
    END IF;

    SELECT * INTO v_faculty_elig FROM public.academic_faculty_eligibility 
    WHERE faculty_id = p_faculty_id AND cycle_id = p_cycle_id AND status = 'eligible'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'FACULTY_NOT_ELIGIBLE: Faculty % is not eligible for cycle %.', p_faculty_id, p_cycle_id;
    END IF;

    v_member_count := array_length(p_member_ids, 1);
    IF v_member_count IS NULL OR v_member_count = 0 THEN
        v_member_count := 1;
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
        IF v_curr_student_count >= v_faculty_elig.max_total_students THEN
            RAISE EXCEPTION 'STUDENT_CAPACITY_EXCEEDED: Faculty total student capacity limit reached (0 remaining slots).';
        END IF;
    END IF;

    -- Generate standardized Team / Project ID code
    v_project_id_code := generate_ams_project_id_code(p_cycle_id, v_cycle.institution_id);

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
            RAISE EXCEPTION 'STUDENT_ALREADY_ALLOCATED: Student % already has an active project allocation in this cycle.', v_student;
        END;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'allocation_id', v_alloc_id,
        'project_id_code', v_project_id_code
    );
END;
$function$;

-- 3. Update existing allocation for AMS Team Testing to new format
UPDATE public.academic_project_allocations
SET project_id_code = 'SL-KIIT-MN2026-00001'
WHERE id = '90fcaf92-77f0-4ad1-9590-cbf3d1742f81';
