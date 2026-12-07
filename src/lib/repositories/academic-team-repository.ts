import { pgDb } from '@/lib/pg-db';

export interface AcademicTeam {
  id: string;
  institution_id: string;
  cycle_id: string;
  leader_student_id: string;
  team_name: string;
  project_title?: string | null;
  problem_statement?: string | null;
  proposed_solution?: string | null;
  project_domain?: string | null;
  status: 'FORMING' | 'SUBMITTED' | 'SUPERVISOR_PENDING' | 'ALLOCATED' | 'ACTIVE' | 'COMPLETED' | 'DISBANDED';
  preferred_faculty_id?: string | null;
  legacy_main_team_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AcademicTeamMember {
  id: string;
  team_id: string;
  cycle_id: string;
  student_id: string;
  role: 'LEADER' | 'MEMBER';
  status: 'ACTIVE' | 'INVITED' | 'REMOVED';
  joined_at: string;
  student?: {
    id: string;
    verified_email?: string | null;
    main_profile_id?: string | null;
  };
}

export interface AcademicTeamInvitation {
  id: string;
  team_id: string;
  cycle_id: string;
  institution_id: string;
  invited_student_id: string;
  invited_by_student_id: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  created_at: string;
  responded_at?: string | null;
  invited_student?: {
    id: string;
    verified_email?: string | null;
  };
}

export interface CreateAcademicTeamInput {
  institutionId: string;
  cycleId: string;
  leaderStudentId: string;
  teamName: string;
  projectTitle?: string | null;
  problemStatement?: string | null;
  proposedSolution?: string | null;
  projectDomain?: string | null;
  preferredFacultyId?: string | null;
  legacyMainTeamId?: string | null;
}

export class AcademicTeamRepository {
  /**
   * Creates an academic team and automatically adds the creator as LEADER in academic_team_members.
   * Validates:
   * 1. Leader is an active Student in institutionId
   * 2. Cycle belongs to institutionId and is active
   * 3. Leader is eligible for cycle in academic_student_eligibility
   * 4. Leader is not already in an active team for cycleId
   * 5. Preferred faculty (if any) is active Faculty in institutionId
   */
  static async createTeam(input: CreateAcademicTeamInput): Promise<AcademicTeam> {
    const {
      institutionId,
      cycleId,
      leaderStudentId,
      teamName,
      projectTitle,
      problemStatement,
      proposedSolution,
      projectDomain,
      preferredFacultyId,
      legacyMainTeamId,
    } = input;

    if (!teamName || !teamName.trim()) {
      const err: any = new Error('Team name is required');
      err.code = 'INVALID_TEAM_NAME';
      err.status = 400;
      throw err;
    }

    // 1. Verify leader student
    const { data: leader, error: leaderErr } = await pgDb
      .from('external_users')
      .select('id, institution_id, user_type, status')
      .eq('id', leaderStudentId)
      .maybeSingle();

    if (leaderErr || !leader || leader.user_type !== 'student' || leader.status !== 'active') {
      const err: any = new Error('Team leader must be an active student in this university');
      err.code = 'INVALID_TEAM_LEADER';
      err.status = 400;
      throw err;
    }

    if (leader.institution_id !== institutionId) {
      const err: any = new Error('Cross-institution team creation is strictly forbidden');
      err.code = 'CROSS_TENANT_ACCESS_DENIED';
      err.status = 403;
      throw err;
    }

    // 2. Verify cycle scope & status
    const { data: cycle, error: cycleErr } = await pgDb
      .from('academic_cycles')
      .select('id, institution_id, status, min_team_size, max_team_size, formation_deadline, allowed_domains')
      .eq('id', cycleId)
      .maybeSingle();

    if (cycleErr || !cycle) {
      const err: any = new Error('Academic cycle not found');
      err.code = 'CYCLE_NOT_FOUND';
      err.status = 404;
      throw err;
    }

    if (cycle.institution_id !== institutionId) {
      const err: any = new Error('Cycle belongs to a different university tenant');
      err.code = 'CROSS_TENANT_ACCESS_DENIED';
      err.status = 403;
      throw err;
    }

    if (cycle.status !== 'active' && cycle.status !== 'published') {
      const err: any = new Error('Academic cycle is not currently open for team formation');
      err.code = 'CYCLE_INACTIVE';
      err.status = 400;
      throw err;
    }

    if (cycle.formation_deadline && new Date(cycle.formation_deadline).getTime() < Date.now()) {
      const err: any = new Error('Team formation deadline for this cycle has passed');
      err.code = 'FORMATION_DEADLINE_PASSED';
      err.status = 400;
      throw err;
    }

    // 3. Verify student eligibility for cycle
    const { data: eligRow, error: eligErr } = await pgDb
      .from('academic_student_eligibility')
      .select('id, is_eligible, status')
      .eq('cycle_id', cycleId)
      .eq('student_id', leaderStudentId)
      .maybeSingle();

    const isEligible = !eligErr && eligRow && (eligRow.is_eligible === true || eligRow.status === 'eligible' || eligRow.status === 'active');
    if (!isEligible) {
      const err: any = new Error('Student is not eligible for team formation in this academic cycle');
      err.code = 'STUDENT_NOT_ELIGIBLE';
      err.status = 403;
      throw err;
    }

    // 4. Check duplicate team membership in same cycle
    const { data: existingMember } = await pgDb
      .from('academic_team_members')
      .select('id, team_id')
      .eq('cycle_id', cycleId)
      .eq('student_id', leaderStudentId)
      .eq('status', 'ACTIVE')
      .maybeSingle();

    if (existingMember) {
      const err: any = new Error('Student already belongs to an active team in this academic cycle');
      err.code = 'DUPLICATE_CYCLE_MEMBERSHIP';
      err.status = 400;
      throw err;
    }

    // 5. Verify preferred faculty if supplied
    if (preferredFacultyId) {
      const { data: fac } = await pgDb
        .from('external_users')
        .select('id, institution_id, user_type, status')
        .eq('id', preferredFacultyId)
        .maybeSingle();

      if (!fac || fac.institution_id !== institutionId || fac.user_type !== 'faculty' || fac.status !== 'active') {
        const err: any = new Error('Preferred faculty must be an active faculty member of this university');
        err.code = 'INVALID_FACULTY_SUPERVISOR';
        err.status = 400;
        throw err;
      }
    }

    // 6. Transactional insert of team + leader member
    const { data: newTeam, error: teamInsertErr } = await pgDb
      .from('academic_teams')
      .insert({
        institution_id: institutionId,
        cycle_id: cycleId,
        leader_student_id: leaderStudentId,
        team_name: teamName.trim(),
        project_title: projectTitle?.trim() || null,
        problem_statement: problemStatement?.trim() || null,
        proposed_solution: proposedSolution?.trim() || null,
        project_domain: projectDomain?.trim() || null,
        status: 'FORMING',
        preferred_faculty_id: preferredFacultyId || null,
        legacy_main_team_id: legacyMainTeamId || null,
      })
      .select()
      .single();

    if (teamInsertErr || !newTeam) {
      console.error('[AcademicTeamRepository] Failed to create team:', teamInsertErr);
      const err: any = new Error('Failed to create academic team in database');
      err.code = 'DB_ERROR';
      err.status = 500;
      throw err;
    }

    // Add leader as first member
    const { error: memberInsertErr } = await pgDb
      .from('academic_team_members')
      .insert({
        team_id: newTeam.id,
        cycle_id: cycleId,
        student_id: leaderStudentId,
        role: 'LEADER',
        status: 'ACTIVE',
      });

    if (memberInsertErr) {
      console.error('[AcademicTeamRepository] Failed to add leader member:', memberInsertErr);
      // Rollback team
      await pgDb.from('academic_teams').delete().eq('id', newTeam.id);
      const err: any = new Error('Failed to attach team leader');
      err.code = 'DB_ERROR';
      err.status = 500;
      throw err;
    }

    return newTeam;
  }

  /**
   * Retrieves an academic team by ID within tenant boundary, along with members and invitations.
   */
  static async getTeamById(teamId: string, institutionId: string): Promise<{
    team: AcademicTeam;
    members: AcademicTeamMember[];
    invitations: AcademicTeamInvitation[];
  }> {
    const { data: team, error } = await pgDb
      .from('academic_teams')
      .select('*')
      .eq('id', teamId)
      .maybeSingle();

    if (error || !team) {
      const err: any = new Error('Academic team not found');
      err.code = 'TEAM_NOT_FOUND';
      err.status = 404;
      throw err;
    }

    if (team.institution_id !== institutionId) {
      const err: any = new Error('Cross-tenant team access denied');
      err.code = 'CROSS_TENANT_ACCESS_DENIED';
      err.status = 403;
      throw err;
    }

    const [{ data: rawMembers }, { data: rawInvites }] = await Promise.all([
      pgDb
        .from('academic_team_members')
        .select('id, team_id, cycle_id, student_id, role, status, joined_at')
        .eq('team_id', teamId),
      pgDb
        .from('academic_team_invitations')
        .select('id, team_id, cycle_id, institution_id, invited_student_id, invited_by_student_id, status, created_at, responded_at')
        .eq('team_id', teamId),
    ]);

    // Enrich member external user emails
    const studentIds = Array.from(new Set([
      ...(rawMembers || []).map((m: any) => m.student_id),
      ...(rawInvites || []).map((i: any) => i.invited_student_id),
    ]));

    let studentMap = new Map<string, any>();
    if (studentIds.length > 0) {
      const { data: extUsers } = await pgDb
        .from('external_users')
        .select('id, verified_email, main_profile_id')
        .in('id', studentIds);
      if (extUsers) {
        studentMap = new Map(extUsers.map((u: any) => [u.id, u]));
      }
    }

    const members: AcademicTeamMember[] = (rawMembers || []).map((m: any) => ({
      ...m,
      student: studentMap.get(m.student_id) || { id: m.student_id },
    }));

    const invitations: AcademicTeamInvitation[] = (rawInvites || []).map((i: any) => ({
      ...i,
      invited_student: studentMap.get(i.invited_student_id) || { id: i.invited_student_id },
    }));

    return { team, members, invitations };
  }

  /**
   * Lists teams for a cycle with Cycle Ownership & Peer Admin isolation.
   * - Cycle Owner Admin: reads teams under owned cycle
   * - Institution Admin: reads all institution cycle teams
   * - Peer Admin: denied access to non-owned cycle teams
   */
  static async listTeamsForCycle(
    cycleId: string,
    institutionId: string,
    options?: { ownerAdminId?: string; isInstitutionAdmin?: boolean }
  ): Promise<AcademicTeam[]> {
    const { data: cycle, error: cycleErr } = await pgDb
      .from('academic_cycles')
      .select('id, institution_id, owner_admin_id, created_by_admin_id')
      .eq('id', cycleId)
      .maybeSingle();

    if (cycleErr || !cycle) {
      const err: any = new Error('Academic cycle not found');
      err.code = 'CYCLE_NOT_FOUND';
      err.status = 404;
      throw err;
    }

    if (cycle.institution_id !== institutionId) {
      const err: any = new Error('Cross-tenant cycle access denied');
      err.code = 'CROSS_TENANT_ACCESS_DENIED';
      err.status = 403;
      throw err;
    }

    // Enforce Peer Admin isolation if caller is not an Institution Admin
    if (options?.ownerAdminId && !options?.isInstitutionAdmin) {
      const isOwner = cycle.owner_admin_id === options.ownerAdminId || cycle.created_by_admin_id === options.ownerAdminId;
      if (!isOwner) {
        const err: any = new Error('Peer admins cannot access academic teams belonging to another cycle owner');
        err.code = 'CROSS_CYCLE_ACCESS_DENIED';
        err.status = 403;
        throw err;
      }
    }

    const { data: teams, error: teamsErr } = await pgDb
      .from('academic_teams')
      .select('*')
      .eq('cycle_id', cycleId)
      .eq('institution_id', institutionId)
      .order('created_at', { ascending: false });

    if (teamsErr) throw teamsErr;
    return teams || [];
  }

  /**
   * Lists academic teams where student is leader or active member.
   */
  static async listTeamsForStudent(studentId: string, institutionId: string): Promise<AcademicTeam[]> {
    const { data: memberships } = await pgDb
      .from('academic_team_members')
      .select('team_id')
      .eq('student_id', studentId)
      .eq('status', 'ACTIVE');

    const teamIds = (memberships || []).map((m: any) => m.team_id);
    if (teamIds.length === 0) return [];

    const { data: teams } = await pgDb
      .from('academic_teams')
      .select('*')
      .in('id', teamIds)
      .eq('institution_id', institutionId);

    return teams || [];
  }

  /**
   * Lists academic teams relevant to faculty supervisor.
   */
  static async listTeamsForFaculty(facultyId: string, institutionId: string): Promise<AcademicTeam[]> {
    const { data: teams } = await pgDb
      .from('academic_teams')
      .select('*')
      .eq('preferred_faculty_id', facultyId)
      .eq('institution_id', institutionId);

    return teams || [];
  }

  /**
   * Invites an eligible student to an academic team.
   */
  static async inviteMember(params: {
    teamId: string;
    leaderStudentId: string;
    inviteeStudentId: string;
    institutionId: string;
  }): Promise<AcademicTeamInvitation> {
    const { teamId, leaderStudentId, inviteeStudentId, institutionId } = params;

    const { team } = await this.getTeamById(teamId, institutionId);

    if (team.leader_student_id !== leaderStudentId) {
      const err: any = new Error('Only the team leader can invite teammates');
      err.code = 'LEADER_PERMISSION_REQUIRED';
      err.status = 403;
      throw err;
    }

    if (team.status !== 'FORMING') {
      const err: any = new Error('Team is no longer in formation status');
      err.code = 'TEAM_NOT_FORMING';
      err.status = 400;
      throw err;
    }

    // Verify invitee
    const { data: invitee } = await pgDb
      .from('external_users')
      .select('id, institution_id, user_type, status')
      .eq('id', inviteeStudentId)
      .maybeSingle();

    if (!invitee || invitee.user_type !== 'student' || invitee.status !== 'active') {
      const err: any = new Error('Invitee must be an active student');
      err.code = 'INVALID_INVITEE';
      err.status = 400;
      throw err;
    }

    if (invitee.institution_id !== institutionId) {
      const err: any = new Error('Cross-institution invitations are forbidden');
      err.code = 'CROSS_TENANT_ACCESS_DENIED';
      err.status = 403;
      throw err;
    }

    // Verify invitee cycle eligibility
    const { data: elig } = await pgDb
      .from('academic_student_eligibility')
      .select('id, is_eligible, status')
      .eq('cycle_id', team.cycle_id)
      .eq('student_id', inviteeStudentId)
      .maybeSingle();

    const isEligible = elig && (elig.is_eligible === true || elig.status === 'eligible' || elig.status === 'active');
    if (!isEligible) {
      const err: any = new Error('Invited student is not eligible for this academic cycle');
      err.code = 'INVITEE_NOT_ELIGIBLE';
      err.status = 400;
      throw err;
    }

    // Verify invitee is not already on a team in this cycle
    const { data: existingTeam } = await pgDb
      .from('academic_team_members')
      .select('id')
      .eq('cycle_id', team.cycle_id)
      .eq('student_id', inviteeStudentId)
      .eq('status', 'ACTIVE')
      .maybeSingle();

    if (existingTeam) {
      const err: any = new Error('Invited student is already a member of a team in this cycle');
      err.code = 'DUPLICATE_CYCLE_MEMBERSHIP';
      err.status = 400;
      throw err;
    }

    // Verify team max size
    const { data: cycle } = await pgDb
      .from('academic_cycles')
      .select('max_team_size')
      .eq('id', team.cycle_id)
      .maybeSingle();

    const { count: memberCount } = await pgDb
      .from('academic_team_members')
      .select('*', { count: 'exact', head: true })
      .eq('team_id', teamId)
      .eq('status', 'ACTIVE');

    if (cycle?.max_team_size && (memberCount || 0) >= cycle.max_team_size) {
      const err: any = new Error(`Team has already reached maximum allowed size (${cycle.max_team_size})`);
      err.code = 'MAX_TEAM_SIZE_EXCEEDED';
      err.status = 400;
      throw err;
    }

    // Insert invitation
    const { data: invite, error: inviteErr } = await pgDb
      .from('academic_team_invitations')
      .insert({
        team_id: teamId,
        cycle_id: team.cycle_id,
        institution_id: institutionId,
        invited_student_id: inviteeStudentId,
        invited_by_student_id: leaderStudentId,
        status: 'PENDING',
      })
      .select()
      .single();

    if (inviteErr || !invite) {
      throw inviteErr || new Error('Failed to create invitation');
    }

    return invite;
  }

  /**
   * Responds to an academic team invitation (Accept or Reject).
   */
  static async respondToInvitation(params: {
    invitationId: string;
    studentId: string;
    accept: boolean;
    institutionId: string;
  }): Promise<{ success: boolean; status: string }> {
    const { invitationId, studentId, accept, institutionId } = params;

    const { data: invite, error } = await pgDb
      .from('academic_team_invitations')
      .select('*')
      .eq('id', invitationId)
      .maybeSingle();

    if (error || !invite) {
      const err: any = new Error('Invitation not found');
      err.code = 'INVITATION_NOT_FOUND';
      err.status = 404;
      throw err;
    }

    if (invite.institution_id !== institutionId || invite.invited_student_id !== studentId) {
      const err: any = new Error('You are not authorized to respond to this invitation');
      err.code = 'FORBIDDEN';
      err.status = 403;
      throw err;
    }

    if (invite.status !== 'PENDING') {
      const err: any = new Error('Invitation has already been responded to');
      err.code = 'INVITATION_CLOSED';
      err.status = 400;
      throw err;
    }

    if (!accept) {
      await pgDb
        .from('academic_team_invitations')
        .update({ status: 'REJECTED', responded_at: new Date().toISOString() })
        .eq('id', invitationId);
      return { success: true, status: 'REJECTED' };
    }

    // Ensure student not already on a team in this cycle
    const { data: existing } = await pgDb
      .from('academic_team_members')
      .select('id')
      .eq('cycle_id', invite.cycle_id)
      .eq('student_id', studentId)
      .eq('status', 'ACTIVE')
      .maybeSingle();

    if (existing) {
      const err: any = new Error('You already belong to an active team in this cycle');
      err.code = 'DUPLICATE_CYCLE_MEMBERSHIP';
      err.status = 400;
      throw err;
    }

    // Add to members
    const { error: memberErr } = await pgDb
      .from('academic_team_members')
      .insert({
        team_id: invite.team_id,
        cycle_id: invite.cycle_id,
        student_id: studentId,
        role: 'MEMBER',
        status: 'ACTIVE',
      });

    if (memberErr) {
      console.error('[AcademicTeamRepository] Member insert on accept failed:', memberErr);
      const err: any = new Error('Failed to join team');
      err.code = 'DB_ERROR';
      err.status = 500;
      throw err;
    }

    await pgDb
      .from('academic_team_invitations')
      .update({ status: 'ACCEPTED', responded_at: new Date().toISOString() })
      .eq('id', invitationId);

    return { success: true, status: 'ACCEPTED' };
  }

  /**
   * Submits team for supervisor allocation / approval once min team size is satisfied.
   */
  static async submitTeam(params: {
    teamId: string;
    studentId: string;
    institutionId: string;
  }): Promise<AcademicTeam> {
    const { teamId, studentId, institutionId } = params;

    const { team } = await this.getTeamById(teamId, institutionId);

    if (team.leader_student_id !== studentId) {
      const err: any = new Error('Only the team leader can submit the team proposal');
      err.code = 'LEADER_PERMISSION_REQUIRED';
      err.status = 403;
      throw err;
    }

    const { data: cycle } = await pgDb
      .from('academic_cycles')
      .select('min_team_size')
      .eq('id', team.cycle_id)
      .maybeSingle();

    const { count: memberCount } = await pgDb
      .from('academic_team_members')
      .select('*', { count: 'exact', head: true })
      .eq('team_id', teamId)
      .eq('status', 'ACTIVE');

    if (cycle?.min_team_size && (memberCount || 0) < cycle.min_team_size) {
      const err: any = new Error(`Team does not meet minimum size requirement of ${cycle.min_team_size} members (current: ${memberCount})`);
      err.code = 'MIN_TEAM_SIZE_NOT_MET';
      err.status = 400;
      throw err;
    }

    const nextStatus = team.preferred_faculty_id ? 'SUPERVISOR_PENDING' : 'SUBMITTED';

    const { data: updatedTeam, error: updateErr } = await pgDb
      .from('academic_teams')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', teamId)
      .select()
      .single();

    if (updateErr || !updatedTeam) throw updateErr || new Error('Failed to update team status');
    return updatedTeam;
  }
}
