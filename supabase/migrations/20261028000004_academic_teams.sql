-- ====================================================================
-- SKILLLINKR AMS - PHASE 6: ACADEMIC TEAMS AND TEAM MEMBERS
-- Migration: 20261028000004_academic_teams.sql
-- ====================================================================

-- 1. Create public.academic_teams table
CREATE TABLE IF NOT EXISTS public.academic_teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE RESTRICT,
    leader_student_id UUID NOT NULL REFERENCES public.external_users(id) ON DELETE RESTRICT,
    team_name TEXT NOT NULL,
    project_title TEXT NULL,
    problem_statement TEXT NULL,
    proposed_solution TEXT NULL,
    project_domain TEXT NULL,
    status TEXT NOT NULL DEFAULT 'FORMING' 
        CHECK (status IN ('FORMING', 'SUBMITTED', 'SUPERVISOR_PENDING', 'ALLOCATED', 'ACTIVE', 'COMPLETED', 'DISBANDED')),
    preferred_faculty_id UUID NULL REFERENCES public.external_users(id) ON DELETE SET NULL,
    legacy_main_team_id UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_academic_teams_inst ON public.academic_teams(institution_id);
CREATE INDEX IF NOT EXISTS idx_academic_teams_cycle ON public.academic_teams(cycle_id);
CREATE INDEX IF NOT EXISTS idx_academic_teams_leader ON public.academic_teams(leader_student_id);
CREATE INDEX IF NOT EXISTS idx_academic_teams_status ON public.academic_teams(status);
CREATE INDEX IF NOT EXISTS idx_academic_teams_pref_fac ON public.academic_teams(preferred_faculty_id);

-- 2. Create public.academic_team_members table
CREATE TABLE IF NOT EXISTS public.academic_team_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES public.academic_teams(id) ON DELETE CASCADE,
    cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.external_users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('LEADER', 'MEMBER')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INVITED', 'REMOVED')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_academic_team_member UNIQUE (team_id, student_id),
    CONSTRAINT uq_academic_team_member_cycle UNIQUE (cycle_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_academic_team_members_team ON public.academic_team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_academic_team_members_student ON public.academic_team_members(student_id);
CREATE INDEX IF NOT EXISTS idx_academic_team_members_cycle ON public.academic_team_members(cycle_id);

-- 3. Create public.academic_team_invitations table
CREATE TABLE IF NOT EXISTS public.academic_team_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES public.academic_teams(id) ON DELETE CASCADE,
    cycle_id UUID NOT NULL REFERENCES public.academic_cycles(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    invited_student_id UUID NOT NULL REFERENCES public.external_users(id) ON DELETE CASCADE,
    invited_by_student_id UUID NOT NULL REFERENCES public.external_users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    responded_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_academic_team_invites_team ON public.academic_team_invitations(team_id);
CREATE INDEX IF NOT EXISTS idx_academic_team_invites_student ON public.academic_team_invitations(invited_student_id);
CREATE INDEX IF NOT EXISTS idx_academic_team_invites_status ON public.academic_team_invitations(status);

-- 4. Enable Row Level Security
ALTER TABLE public.academic_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_teams FORCE ROW LEVEL SECURITY;

ALTER TABLE public.academic_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_team_members FORCE ROW LEVEL SECURITY;

ALTER TABLE public.academic_team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_team_invitations FORCE ROW LEVEL SECURITY;

-- Revoke direct browser permissions
REVOKE ALL ON TABLE public.academic_teams FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.academic_team_members FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.academic_team_invitations FROM PUBLIC, anon, authenticated;

-- Grant server-side access to service_role and postgres
GRANT ALL ON TABLE public.academic_teams TO service_role, postgres;
GRANT ALL ON TABLE public.academic_team_members TO service_role, postgres;
GRANT ALL ON TABLE public.academic_team_invitations TO service_role, postgres;

COMMENT ON TABLE public.academic_teams IS 'Authoritative University Tenant Academic Project Teams. Governed exclusively by University Tenant Academic Workspace.';
COMMENT ON TABLE public.academic_team_members IS 'University Academic Project Team Members. Enforces single-team membership per cycle.';
COMMENT ON TABLE public.academic_team_invitations IS 'Invitations to join an Academic Project Team within the same institution and cycle.';
