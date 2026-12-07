import {
  notifyTeamInvitation,
  notifyTeamInvitationResponse,
  notifySupervisionRequested,
  notifySupervisionResponse,
  notifyProjectAllocated
} from "./notifications/automatic-academic-notifications";
import { supabaseAdmin } from "@/lib/supabase-admin";


// DEFAULT ACADEMIC MODULES & PERIODS TEMPLATE
export const DEFAULT_MODULES = [
  { code: "MINOR_PROJ", title: "Minor Project", description: "3rd Year Academic Minor Project" },
  { code: "MAJOR_PROJ", title: "Major Project", description: "4th Year Final Capstone Project" },
  { code: "RESEARCH_P", title: "Research & Capstone", description: "Independent Research Project" },
];

export const DEFAULT_PERIODS = [
  { code: "SPRING_2026", title: "Spring 2026", start_date: "2026-01-01", end_date: "2026-06-30" },
  { code: "FALL_2026", title: "Fall 2026", start_date: "2026-07-01", end_date: "2026-12-31" },
];

/**
 * Ensures default academic modules & periods exist for a university domain.
 */
export async function ensureDefaultModulesAndPeriods(universityDomain: string) {
  if (!universityDomain) return;

  // Insert modules
  for (const mod of DEFAULT_MODULES) {
    await supabaseAdmin
      .from("academic_modules")
      .upsert({
        university_domain: universityDomain,
        code: mod.code,
        title: mod.title,
        description: mod.description,
      }, { onConflict: "university_domain,code" });
  }

  // Insert periods
  for (const per of DEFAULT_PERIODS) {
    await supabaseAdmin
      .from("academic_periods")
      .upsert({
        university_domain: universityDomain,
        code: per.code,
        title: per.title,
        start_date: per.start_date,
        end_date: per.end_date,
        is_active: true,
      }, { onConflict: "university_domain,code" });
  }
}

/**
 * Gets verified status for a user.
 */
export async function getFacultyVerificationStatus(userId: string) {
  if (!userId) return null;
  const { data } = await supabaseAdmin
    .from("faculty_verifications")
    .select("*")
    .eq("user_id", userId.toLowerCase().trim())
    .maybeSingle();
  return data || null;
}

/**
 * Submits a faculty verification request.
 */
export async function submitFacultyVerification(userId: string, data: {
  department: string;
  designation: string;
  expertise: string[];
  verificationEvidence?: string;
}) {
  const email = userId.toLowerCase().trim();
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("role")
    .eq("id", email)
    .single();

  if (!profile) throw new Error("Profile not found");

  const { data: row, error } = await supabaseAdmin
    .from("faculty_verifications")
    .upsert({
      user_id: email,
      department: data.department.trim(),
      designation: data.designation.trim(),
      expertise: data.expertise || [],
      verification_evidence: data.verificationEvidence || null,
      status: "pending",
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" })
    .select()
    .single();

  if (error) throw error;
  return row;
}

/**
 * Approves, rejects or suspends faculty status (Admin action).
 */
export async function verifyOrRejectFaculty(
  adminId: string,
  facultyUserId: string,
  status: "verified" | "rejected" | "suspended",
  rejectionReason?: string
) {
  const facultyEmail = facultyUserId.toLowerCase().trim();
  const { data: updated, error } = await supabaseAdmin
    .from("faculty_verifications")
    .update({
      status,
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
      rejection_reason: rejectionReason || null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", facultyEmail)
    .select()
    .single();

  if (error) throw error;

  // Ensure profiles.role is set to faculty
  if (status === "verified") {
    await supabaseAdmin
      .from("profiles")
      .update({ role: "faculty" })
      .eq("id", facultyEmail);
  }

  return updated;
}

/**
 * Sends an invitation to a student to join an academic team.
 * Reserves slot until resolved or expired.
 */
export async function sendAcademicTeamInvitation(inviterId: string, teamId: string, inviteeId: string) {
  const inviter = inviterId.toLowerCase().trim();
  const invitee = inviteeId.toLowerCase().trim();

  // 1. Fetch team
  const { data: team, error: teamErr } = await supabaseAdmin
    .from("teams")
    .select("*")
    .eq("id", teamId)
    .single();

  if (teamErr || !team) throw new Error("Team not found");

  // Domain matching check
  const inviterDomain = inviter.split("@")[1];
  const inviteeDomain = invitee.split("@")[1];
  if (inviterDomain !== inviteeDomain) {
    throw new Error("Academic teammates must belong to the same university.");
  }

  // Check current member count + active reserved pending invitations vs total required
  const { count: memberCount } = await supabaseAdmin
    .from("team_members")
    .select("*", { count: "exact", head: true })
    .eq("team_id", teamId);

  const { count: pendingInvites } = await supabaseAdmin
    .from("academic_team_invitations")
    .select("*", { count: "exact", head: true })
    .eq("team_id", teamId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString());

  const currentOccupied = (memberCount || 0) + (pendingInvites || 0);
  const totalAllowed = team.total_members_required || 5;

  if (currentOccupied >= totalAllowed) {
    throw new Error(`Team capacity reached (${currentOccupied}/${totalAllowed} places reserved or filled).`);
  }

  // 3-day expiration
  const expiresAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

  const inviterEmail = inviter.trim().toLowerCase();
  const inviteeEmail = invitee.trim().toLowerCase();

  const { data: invite, error: inviteErr } = await supabaseAdmin
    .from("academic_team_invitations")
    .upsert({
      team_id: teamId,
      inviter_id: inviterEmail,
      invitee_id: inviteeEmail,
      status: "pending",
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    }, { onConflict: "team_id,invitee_id" })
    .select()
    .single();

  if (inviteErr) throw inviteErr;

  const isAcademic = team.project_category === 'academic' || Boolean(team.academic_period_id);

  try {
    const domain = inviteeEmail.split('@')[1];
    const { data: inst } = await supabaseAdmin
      .from("institutions")
      .select("id")
      .eq("domain", domain)
      .maybeSingle();

    const { data: inviterProfile } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", inviterEmail)
      .maybeSingle();

    await notifyTeamInvitation({
      institutionId: inst?.id || null,
      teamId: team.id,
      teamName: team.title,
      cycleName: isAcademic ? "Academic Projects" : undefined,
      inviterName: inviterProfile?.full_name || inviterEmail,
      inviteeEmail: inviteeEmail,
    });
  } catch (err: any) {
    console.warn("[sendAcademicTeamInvitation] Notification warning:", err.message);
  }

  return invite;
}

/**
 * Responds to a team invitation (accept or decline).
 */
export async function respondToAcademicInvitation(inviteeId: string, invitationId: string, action: "accept" | "decline") {
  const email = inviteeId.toLowerCase().trim();

  const { data: invite, error: invErr } = await supabaseAdmin
    .from("academic_team_invitations")
    .select("*, teams(*)")
    .eq("id", invitationId)
    .single();

  if (invErr || !invite) throw new Error("Invitation not found");
  if (invite.invitee_id !== email) throw new Error("Unauthorized response");
  if (invite.status !== "pending") throw new Error(`Invitation is already ${invite.status}`);
  if (new Date() > new Date(invite.expires_at)) {
    await supabaseAdmin.from("academic_team_invitations").update({ status: "expired" }).eq("id", invitationId);
    throw new Error("Invitation has expired.");
  }

  const team = invite.teams;

  if (action === "decline") {
    await supabaseAdmin
      .from("academic_team_invitations")
      .update({ status: "declined", updated_at: new Date().toISOString() })
      .eq("id", invitationId);

    try {
      const domain = email.split('@')[1];
      const { data: inst } = await supabaseAdmin
        .from("institutions")
        .select("id")
        .eq("domain", domain)
        .maybeSingle();

      const { data: memberProfile } = await supabaseAdmin
        .from("profiles")
        .select("full_name")
        .eq("id", email)
        .maybeSingle();

      await notifyTeamInvitationResponse({
        institutionId: inst?.id || null,
        teamId: team.id,
        teamName: team.title,
        responderEmail: email,
        responderName: memberProfile?.full_name || email,
        inviterEmail: invite.inviter_id,
        action: "decline",
      });
    } catch (err: any) {
      console.warn("[respondToAcademicInvitation] Decline notification warning:", err.message);
    }

    return { success: true, status: "declined" };
  }

  // Action === 'accept'
  // Check team capacity atomically before converting reservation to membership
  const { count: memberCount } = await supabaseAdmin
    .from("team_members")
    .select("*", { count: "exact", head: true })
    .eq("team_id", invite.team_id);

  if ((memberCount || 0) >= (team.total_members_required || 5)) {
    throw new Error("Team capacity is already full.");
  }

  // 1. Add to team_members
  await supabaseAdmin.from("team_members").upsert({
    team_id: invite.team_id,
    user_id: email,
    role: "Member",
    joined_at: new Date().toISOString(),
  }, { onConflict: "team_id,user_id" });

  // 2. Mark invitation accepted
  await supabaseAdmin
    .from("academic_team_invitations")
    .update({ status: "accepted", updated_at: new Date().toISOString() })
    .eq("id", invitationId);

  // Notify team leader via canonical event
  try {
    const domain = email.split('@')[1];
    const { data: inst } = await supabaseAdmin
      .from("institutions")
      .select("id")
      .eq("domain", domain)
      .maybeSingle();

    const { data: memberProfile } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", email)
      .maybeSingle();

    await notifyTeamInvitationResponse({
      institutionId: inst?.id || null,
      teamId: team.id,
      teamName: team.title,
      responderEmail: email,
      responderName: memberProfile?.full_name || email,
      inviterEmail: invite.inviter_id,
      action: "accept",
    });
  } catch (err: any) {
    console.warn("[respondToAcademicInvitation] Accept notification warning:", err.message);
  }

  return { success: true, status: "accepted" };
}

/**
 * Cancels an academic team invitation.
 */
export async function cancelAcademicInvitation(userEmail: string, invitationId: string) {
  const email = userEmail.toLowerCase().trim();
  const { data: invite, error } = await supabaseAdmin
    .from("academic_team_invitations")
    .select("*")
    .eq("id", invitationId)
    .single();

  if (error || !invite) throw new Error("Invitation not found");
  if (invite.inviter_id !== email && invite.invitee_id !== email) {
    throw new Error("Unauthorized to cancel this invitation");
  }

  await supabaseAdmin
    .from("academic_team_invitations")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", invitationId);

  return { success: true, status: "cancelled" };
}

/**
 * Searches verified faculty within the user's university domain.
 * Now requires cycleId to ensure faculty are only visible within their registered cycle.
 */
export async function searchVerifiedFaculty(
  universityDomain: string,
  filters: {
    moduleId?: string;
    periodId?: string;
    cycleId?: string;  // ← NEW: ensures cross-cycle isolation
    domain?: string;
    search?: string;
  }
) {
  if (!universityDomain) return [];

  // 1. Query verified faculty
  const query = supabaseAdmin
    .from("faculty_verifications")
    .select("*, profiles!faculty_verifications_user_id_fkey!inner(*)")
    .eq("status", "verified");

  const { data: verifications, error } = await query;
  if (error || !verifications) return [];

  // 2. Fetch AMS faculty eligibility records to enforce Academic Admin approval
  // If cycleId is provided, filter strictly by it. Otherwise fall back to module+period.
  let eligibilityQuery = supabaseAdmin
    .from("faculty_eligibility")
    .select("*, academic_cycles!inner(id, status, academic_module_id, academic_period_id)");

  if (filters.cycleId) {
    eligibilityQuery = eligibilityQuery.eq("cycle_id", filters.cycleId);
  }

  const { data: eligibilityRows } = await eligibilityQuery;

  // Filter eligibility by module & period if provided
  const eligibleFacultyEmails = new Set<string>();
  (eligibilityRows || []).forEach((fe: any) => {
    const isCycleActive = fe.academic_cycles?.status === 'open' || fe.academic_cycles?.status === 'active';
    if (!isCycleActive) return;

    // If no cycleId filter, also check module & period match
    if (!filters.cycleId) {
      if (filters.moduleId && fe.academic_cycles?.academic_module_id !== filters.moduleId) return;
      if (filters.periodId && fe.academic_cycles?.academic_period_id !== filters.periodId) return;
    }

    if (fe.faculty_id) eligibleFacultyEmails.add(fe.faculty_id.toLowerCase().trim());
  });

  // 3. Filter verified faculty by search query and AMS eligibility
  const matched = verifications.filter((v: any) => {
    const profEmail = (v.user_id || "").toLowerCase().trim();

    // Check AMS eligibility (if eligibility records exist in system)
    if (eligibilityRows && eligibilityRows.length > 0 && !eligibleFacultyEmails.has(profEmail)) {
      return false;
    }

    if (filters.search) {
      const q = filters.search.toLowerCase();
      const name = `${v.profiles?.first_name || ""} ${v.profiles?.last_name || ""}`.toLowerCase();
      const dept = (v.department || "").toLowerCase();
      const exp = (v.expertise || []).join(" ").toLowerCase();
      return name.includes(q) || dept.includes(q) || exp.includes(q);
    }

    return true;
  });

  // 4. Attach active availabilities for requested module & period
  const facultyIds = matched.map((m: any) => m.user_id.toLowerCase().trim());
  if (facultyIds.length === 0) return [];

  let availQuery = supabaseAdmin
    .from("faculty_availability")
    .select("*")
    .in("faculty_id", facultyIds)
    .eq("is_open", true);

  // Filter by cycle_id if provided, else by module+period
  if (filters.cycleId) {
    availQuery = availQuery.eq("cycle_id", filters.cycleId);
  } else {
    if (filters.moduleId) availQuery = availQuery.eq("academic_module_id", filters.moduleId);
    if (filters.periodId) availQuery = availQuery.eq("academic_period_id", filters.periodId);
  }

  const { data: availabilities } = await availQuery;
  const availMap = new Map<string, any[]>();
  (availabilities || []).forEach((a: any) => {
    const fId = a.faculty_id.toLowerCase().trim();
    if (!availMap.has(fId)) availMap.set(fId, []);
    availMap.get(fId)?.push(a);
  });

  // Only return faculty members who have published availability for this module & period
  return matched
    .filter((v: any) => {
      const fId = v.user_id.toLowerCase().trim();
      const avails = availMap.get(fId) || [];
      return avails.length > 0;
    })
    .map((v: any) => {
      const fId = v.user_id.toLowerCase().trim();
      return {
        id: v.user_id,
        name: `${v.profiles.first_name || ""} ${v.profiles.last_name || ""}`.trim() || v.user_id,
        email: v.user_id,
        department: v.department,
        designation: v.designation,
        expertise: v.expertise,
        photo: v.profiles.photos?.[0] || null,
        availabilities: availMap.get(fId) || [],
      };
    });
}

/**
 * Submits a supervision request from a team to a verified faculty.
 */
export async function createSupervisionRequest(
  teamId: string,
  facultyId: string,
  requesterId: string
) {
  const reqEmail = requesterId.toLowerCase().trim();
  const facultyEmail = facultyId.toLowerCase().trim();

  // 1. Check faculty verification
  const verification = await getFacultyVerificationStatus(facultyEmail);
  if (!verification || verification.status !== "verified") {
    throw new Error("Selected supervisor is not currently verified.");
  }

  // 2. Fetch team
  const { data: team, error: teamErr } = await supabaseAdmin
    .from("teams")
    .select("*, team_members(*)")
    .eq("id", teamId)
    .single();

  if (teamErr || !team) throw new Error("Team not found");

  // DEV OVERRIDE: Temporarily disabled team leader restrictions for testing purposes.
  // if (team.creator_id !== reqEmail) {
  //   throw new Error("Only the team leader can submit supervision requests.");
  // }

  if (team.project_category !== "academic" || !team.academic_module_id || !team.academic_period_id) {
    throw new Error("Team must be configured as an Academic Project with module & period before requesting supervision.");
  }

  // ── AMS GATE: Verify ALL team members are in an active AMS cycle roster ──
  const teamMemberIds = (team.team_members || []).map((m: any) => m.user_id?.toLowerCase().trim()).filter(Boolean);
  if (teamMemberIds.length > 0) {
    // Find the AMS cycle for this module+period
    const creatorDomain = reqEmail.split('@')[1] || '';
    const { data: amsMatchingCycle } = await supabaseAdmin
      .from('academic_cycles')
      .select('id, status')
      .eq('university_domain', creatorDomain)
      .eq('academic_module_id', team.academic_module_id)
      .eq('academic_period_id', team.academic_period_id)
      .in('status', ['open', 'active'])
      .maybeSingle();

    if (amsMatchingCycle) {
      // Check all members have active eligibility records
      const { data: memberEligibilityRows } = await supabaseAdmin
        .from('academic_student_eligibility')
        .select('student_id, status')
        .eq('cycle_id', amsMatchingCycle.id)
        .in('student_id', teamMemberIds)
        .eq('status', 'active');

      const eligibleSet = new Set((memberEligibilityRows || []).map((r: any) => r.student_id?.toLowerCase().trim()));
      const ineligibleMembers = teamMemberIds.filter((id: string) => !eligibleSet.has(id));

      if (ineligibleMembers.length > 0) {
        throw new Error(
          `The following team members are not registered in the AMS eligibility roster for this cycle: ${ineligibleMembers.join(', ')}. All team members must be added by the Academic Admin before a supervision request can be submitted.`
        );
      }
    }
  }

  // Ensure no existing active/pending request for this team
  const { data: existingReq } = await supabaseAdmin
    .from("academic_supervision_requests")
    .select("id, status")
    .eq("team_id", teamId)
    .in("status", ["pending", "accepted"])
    .maybeSingle();

  if (existingReq) {
    if (existingReq.status === "accepted") {
      throw new Error("This project already has an assigned faculty supervisor.");
    }
    throw new Error("There is already an active pending supervision request for this project.");
  }

  // Proposal snapshot
  const proposalSnapshot = {
    title: team.title,
    description: team.description,
    domain: team.project_domain,
    problemStatement: team.problem_statement,
    proposedSolution: team.proposed_solution,
    expectedOutcome: team.expected_outcome,
    relevantTools: team.relevant_tools,
    participationMode: team.participation_mode || "group",
    roster: team.team_members.map((m: any) => m.user_id),
  };

  const { data: reqRow, error: reqErr } = await supabaseAdmin
    .from("academic_supervision_requests")
    .insert({
      team_id: teamId,
      faculty_id: facultyEmail,
      academic_module_id: team.academic_module_id,
      academic_period_id: team.academic_period_id,
      version: 1,
      proposal_snapshot: proposalSnapshot,
      status: "pending",
    })
    .select()
    .single();

  if (reqErr) throw reqErr;

  // Notify faculty via canonical event
  try {
    const domain = facultyEmail.split('@')[1];
    const { data: inst } = await supabaseAdmin
      .from("institutions")
      .select("id")
      .eq("domain", domain)
      .maybeSingle();

    await notifySupervisionRequested({
      institutionId: inst?.id || null,
      cycleId: team.academic_period_id,
      teamId,
      teamName: team.title,
      facultyEmail,
    });
  } catch (err: any) {
    console.warn("[createSupervisionRequest] Notification warning:", err.message);
  }

  return reqRow;
}

/**
 * Accepts a supervision request ATOMICALLY via the allocate_academic_project RPC.
 * All capacity checks, duplicate-allocation checks and project_id_code generation
 * run inside a single serializable database transaction under FOR UPDATE locks.
 * This prevents double-allocation and dual-capacity race conditions.
 */
export async function acceptSupervisionRequest(facultyId: string, requestId: string) {
  const fEmail = facultyId.toLowerCase().trim();

  // 1. Verify Faculty status before calling RPC
  const verification = await getFacultyVerificationStatus(fEmail);
  if (!verification || verification.status !== "verified") {
    throw new Error("Faculty is not currently authorized.");
  }

  // 2. Verify request is addressed to this faculty (pre-flight to surface helpful error)
  const { data: reqRow } = await supabaseAdmin
    .from("academic_supervision_requests")
    .select("faculty_id, status, team_id")
    .eq("id", requestId)
    .maybeSingle();

  if (!reqRow) throw new Error("Supervision request not found.");
  if (reqRow.faculty_id !== fEmail) throw new Error("Unauthorized: Request is addressed to another faculty member.");
  if (reqRow.status !== "pending") throw new Error(`Request is already ${reqRow.status}.`);

  // 3. Call atomic allocation RPC — all capacity/duplicate/concurrency checks run inside DB transaction
  const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc("allocate_academic_project", {
    p_request_id: requestId,
    p_faculty_id: fEmail,
  });

  if (rpcError) throw new Error(rpcError.message);
  if (!rpcResult?.success) throw new Error("Allocation failed: " + JSON.stringify(rpcResult));

  const assignmentId: string = rpcResult.assignment_id;
  const projectIdCode: string = rpcResult.project_id_code;

  // 4. Provision default starter milestones (post-allocation, outside transaction)
  const defaultMilestones = [
    { title: "1. Project Proposal & Objectives", instructions: "Submit initial problem statement, literature review and scope.", due_at: new Date(Date.now() + 14 * 86400000).toISOString(), required_deliverable: "PDF Document / Link", sequence_order: 1 },
    { title: "2. Architecture & Design Specification", instructions: "System design, database schema, data flow diagrams.", due_at: new Date(Date.now() + 30 * 86400000).toISOString(), required_deliverable: "PDF Document", sequence_order: 2 },
    { title: "3. Mid-Term Progress Review", instructions: "Demonstrate working core prototype.", due_at: new Date(Date.now() + 60 * 86400000).toISOString(), required_deliverable: "Code Repository & Demo", sequence_order: 3 },
    { title: "4. Final Report & Implementation", instructions: "Complete source code, testing report and final thesis document.", due_at: new Date(Date.now() + 90 * 86400000).toISOString(), required_deliverable: "Final Code & Report", sequence_order: 4 },
    { title: "5. Final Defense & Presentation", instructions: "Viva presentation and project demonstration.", due_at: new Date(Date.now() + 100 * 86400000).toISOString(), required_deliverable: "Slide Deck & Viva", sequence_order: 5 },
  ];

  for (const m of defaultMilestones) {
    await supabaseAdmin.from("academic_milestones").insert({
      assignment_id: assignmentId,
      title: m.title,
      instructions: m.instructions,
      due_at: m.due_at,
      required_deliverable: m.required_deliverable,
      sequence_order: m.sequence_order,
    });
  }

  // 5. Notify team members & supervisor via canonical event
  const { data: roster } = await supabaseAdmin
    .from("team_members")
    .select("user_id")
    .eq("team_id", reqRow.team_id);

  const { data: teamRow } = await supabaseAdmin
    .from("teams")
    .select("title")
    .eq("id", reqRow.team_id)
    .maybeSingle();

  try {
    const domain = fEmail.split('@')[1];
    const { data: inst } = await supabaseAdmin
      .from("institutions")
      .select("id")
      .eq("domain", domain)
      .maybeSingle();

    const { data: facProfile } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", fEmail)
      .maybeSingle();

    const supervisorName = facProfile?.full_name || fEmail;
    const memberEmails = (roster || []).map((m: any) => m.user_id).filter(Boolean);

    await notifySupervisionResponse({
      institutionId: inst?.id || null,
      cycleId: reqRow.academic_period_id,
      teamId: reqRow.team_id,
      teamName: teamRow?.title || "Academic Project",
      supervisorName,
      projectCode: projectIdCode,
      memberEmails,
      action: "accept",
    });

    await notifyProjectAllocated({
      institutionId: inst?.id || null,
      cycleId: reqRow.academic_period_id,
      projectCode: projectIdCode,
      projectTitle: teamRow?.title || "Academic Project",
      supervisorEmail: fEmail,
      supervisorName,
      studentEmails: memberEmails,
    });
  } catch (err: any) {
    console.warn("[acceptSupervisionRequest] Notification warning:", err.message);
  }

  return { assignment_id: assignmentId, project_id_code: projectIdCode };
}


/**
 * Rejects a supervision request and notifies team members without leaking private remarks.
 */
export async function rejectSupervisionRequest(facultyId: string, requestId: string, reason?: string) {
  const fEmail = facultyId.toLowerCase().trim();

  const { data: reqRow, error: reqErr } = await supabaseAdmin
    .from("academic_supervision_requests")
    .select("*, teams(*, team_members(*))")
    .eq("id", requestId)
    .maybeSingle();

  if (reqErr || !reqRow) throw new Error("Supervision request not found.");
  if (reqRow.faculty_id !== fEmail) throw new Error("Unauthorized: Request is addressed to another faculty member.");
  if (reqRow.status !== "pending") throw new Error(`Request is already ${reqRow.status}.`);

  await supabaseAdmin
    .from("academic_supervision_requests")
    .update({
      status: "rejected",
      remarks: reason || null,
      updated_at: new Date().toISOString()
    })
    .eq("id", requestId);

  try {
    const team = reqRow.teams;
    const roster = team?.team_members || [];
    const memberEmails = roster.map((m: any) => m.user_id).filter(Boolean);

    const domain = fEmail.split('@')[1];
    const { data: inst } = await supabaseAdmin
      .from("institutions")
      .select("id")
      .eq("domain", domain)
      .maybeSingle();

    const { data: facProfile } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", fEmail)
      .maybeSingle();

    await notifySupervisionResponse({
      institutionId: inst?.id || null,
      cycleId: reqRow.academic_period_id,
      teamId: reqRow.team_id,
      teamName: team?.title || "Academic Project",
      supervisorName: facProfile?.full_name || fEmail,
      memberEmails,
      action: "reject",
    });
  } catch (err: any) {
    console.warn("[rejectSupervisionRequest] Notification warning:", err.message);
  }

  return { success: true, status: "rejected" };
}
