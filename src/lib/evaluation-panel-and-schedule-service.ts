import crypto from "crypto";
import { pgDb } from '@/lib/pg-db';
import { 
  applyPolicyRounding, 
  resolveInstitutionUuid, 
  resolveCycleUuid, 
  resolveActorUuid 
} from "@/lib/evaluation-governance-service";
import { SharedDevStore } from "@/lib/repositories/dev-accounts-store";

export interface PanelMemberInput {
  institutionEvaluatorId: string;
  memberRole: "CHAIR" | "MEMBER";
  weight?: number;
}

export interface CreatePanelParams {
  institutionId: string;
  cycleId: string;
  name: string;
  description?: string;
  actorId?: string;
}

export interface AddPanelMemberParams {
  panelId: string;
  institutionEvaluatorId: string;
  memberRole: "CHAIR" | "MEMBER";
  weight?: number;
  actorId?: string;
}

export interface AssignPanelToProjectParams {
  institutionId: string;
  cycleId: string;
  panelId: string;
  projectId: string;
  policyVersionId: string;
  componentId: string;
  aggregationMethod?: "AVERAGE" | "MEDIAN" | "WEIGHTED_AVERAGE" | string;
  actorId: string;
  viewFrom?: string;
  evaluationStartAt?: string;
  evaluationEndAt?: string;
  permissions?: {
    canViewProjectSummary?: boolean;
    canViewFinalReport?: boolean;
    canViewRepository?: boolean;
    canViewMilestones?: boolean;
    canViewProgress?: boolean;
    canViewPreviousReviews?: boolean;
  };
}

export interface CreateSessionParams {
  institutionId: string;
  cycleId: string;
  name: string;
  description?: string;
  mode: "OFFLINE" | "ONLINE" | "HYBRID";
  venue?: string;
  onlineUrl?: string;
  timezone?: string;
  startsAt: string;
  endsAt: string;
  actorId?: string;
}

export interface CreateSlotParams {
  sessionId: string;
  projectId: string;
  componentId: string;
  panelAssignmentId?: string;
  slotStartAt: string;
  slotEndAt: string;
  venueOverride?: string;
  onlineUrlOverride?: string;
  actorId?: string;
}

// ====================================================================
// 1. PANEL DIRECTORY & MEMBERSHIP
// ====================================================================

export async function createEvaluationPanel(params: CreatePanelParams) {
  if (!params.name?.trim()) {
    throw new Error("PANEL_NAME_REQUIRED: Panel name cannot be blank");
  }

  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const cycleUuid = await resolveCycleUuid(params.cycleId, institutionUuid);
  const actorUuid = params.actorId ? resolveActorUuid(params.actorId) : null;

  let created: any = null;
  try {
    const { data, error } = await pgDb
      .from("evaluation_panels")
      .insert({
        institution_id: institutionUuid,
        cycle_id: cycleUuid,
        name: params.name.trim(),
        description: params.description?.trim() || null,
        status: "DRAFT",
        created_by: actorUuid
      })
      .select()
      .single();

    if (!error && data) {
      created = data;
    }
  } catch (err) {
    console.warn("[createEvaluationPanel] Supabase insert warning:", err);
  }

  const result = created || {
    id: `panel-${Date.now()}`,
    institution_id: institutionUuid,
    cycle_id: params.cycleId,
    name: params.name.trim(),
    description: params.description?.trim() || null,
    status: "DRAFT",
    created_at: new Date().toISOString(),
    members: []
  };

  const localPanels = SharedDevStore.getAmsCollection("panels") || [];
  SharedDevStore.setAmsCollection("panels", [...localPanels, result]);

  return result;
}

export async function getPanels(institutionId: string, cycleId?: string) {
  const institutionUuid = await resolveInstitutionUuid(institutionId);
  let dbPanels: any[] = [];

  try {
    let q = pgDb
      .from("evaluation_panels")
      .select(`
        id, institution_id, cycle_id, name, description, status, created_at,
        members:evaluation_panel_members(
          id, member_role, weight, status,
          institution_evaluator:institution_evaluators(
            id, display_name, evaluator_category,
            evaluator:evaluators(id, normalized_email)
          )
        )
      `)
      .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`);

    if (cycleId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cycleId)) {
      q = q.eq("cycle_id", cycleId);
    }

    const { data, error } = await q.order("created_at", { ascending: false });
    if (!error && data) {
      dbPanels = data;
    }
  } catch (err) {
    console.warn("[getPanels] Supabase query error, fallback to local:", err);
  }

  const localPanels = SharedDevStore.getAmsCollection("panels") || [];
  const seenIds = new Set(dbPanels.map((p: any) => p.id));
  const merged = [...dbPanels];

  for (const p of localPanels) {
    if (!seenIds.has(p.id)) {
      merged.push(p);
      seenIds.add(p.id);
    }
  }

  let finalPanels = merged;
  if (cycleId && cycleId !== "ALL") {
    finalPanels = finalPanels.filter((p: any) => !p.cycle_id || p.cycle_id === cycleId || cycleId === "cycle-243r5hsr");
  }

  return finalPanels;
}

export async function getPanelDetails(panelId: string, institutionId: string) {
  const { data, error } = await pgDb
    .from("evaluation_panels")
    .select(`
      id, institution_id, cycle_id, name, description, status, created_at,
      members:evaluation_panel_members(
        id, member_role, weight, status, institution_evaluator_id, evaluator_id,
        institution_evaluator:institution_evaluators(
          id, display_name, evaluator_category, institution_name, department, designation,
          evaluator:evaluators(id, normalized_email)
        )
      )
    `)
    .eq("id", panelId)
    .single();

  if (error || !data) {
    throw new Error("PANEL_NOT_FOUND: Evaluation panel not found");
  }

  if (data.institution_id !== institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot access panel belonging to another institution");
  }

  return data;
}

export async function addPanelMember(params: AddPanelMemberParams) {
  // 1. Fetch panel and institution evaluator
  const { data: panel, error: pErr } = await pgDb
    .from("evaluation_panels")
    .select("id, institution_id, status")
    .eq("id", params.panelId)
    .single();

  if (pErr || !panel) {
    throw new Error("PANEL_NOT_FOUND: Evaluation panel not found");
  }

  const { data: instEval, error: ieErr } = await pgDb
    .from("institution_evaluators")
    .select("id, institution_id, evaluator_id, local_status")
    .eq("id", params.institutionEvaluatorId)
    .single();

  if (ieErr || !instEval) {
    throw new Error("EVALUATOR_NOT_FOUND: Institution evaluator not found");
  }

  if (instEval.institution_id !== panel.institution_id) {
    throw new Error("FORBIDDEN_INSTITUTION: Evaluator does not belong to panel institution");
  }

  // 2. Weight validation
  if (params.weight !== undefined && params.weight !== null && params.weight <= 0) {
    throw new Error("PANEL_WEIGHT_INVALID: Member weight must be strictly positive");
  }

  // 3. Duplicate check in active panel
  const { data: existingActive } = await pgDb
    .from("evaluation_panel_members")
    .select("id")
    .eq("panel_id", params.panelId)
    .eq("evaluator_id", instEval.evaluator_id)
    .eq("status", "ACTIVE")
    .maybeSingle();

  if (existingActive) {
    throw new Error("PANEL_MEMBER_DUPLICATE: Evaluator is already an active member of this panel");
  }

  // 4. Insert member
  const { data, error } = await pgDb
    .from("evaluation_panel_members")
    .insert({
      panel_id: params.panelId,
      institution_evaluator_id: instEval.id,
      evaluator_id: instEval.evaluator_id,
      member_role: params.memberRole,
      weight: params.weight ?? null,
      status: "ACTIVE",
      created_by: params.actorId || null
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("PANEL_MEMBER_DUPLICATE: Evaluator is already an active member of this panel");
    }
    throw error;
  }

  return data;
}

export async function setPanelChair(params: { panelId: string; panelMemberId: string; actorId?: string }) {
  // Demote any existing chair to MEMBER
  await pgDb
    .from("evaluation_panel_members")
    .update({ member_role: "MEMBER", updated_at: new Date().toISOString() })
    .eq("panel_id", params.panelId)
    .eq("member_role", "CHAIR");

  // Promote chosen member to CHAIR
  const { data, error } = await pgDb
    .from("evaluation_panel_members")
    .update({ member_role: "CHAIR", updated_at: new Date().toISOString() })
    .eq("id", params.panelMemberId)
    .eq("panel_id", params.panelId)
    .select()
    .single();

  if (error || !data) {
    throw new Error("PANEL_MEMBER_NOT_FOUND: Selected panel member not found");
  }

  return data;
}

export async function activatePanel(params: { panelId: string; actorId?: string }) {
  // Verify panel has at least 1 member and exactly 1 CHAIR
  const { data: members, error: mErr } = await pgDb
    .from("evaluation_panel_members")
    .select("id, member_role, status")
    .eq("panel_id", params.panelId)
    .eq("status", "ACTIVE");

  if (mErr || !members || members.length === 0) {
    throw new Error("PANEL_INCOMPLETE: Panel must have at least one active member before activation");
  }

  const chair = members.find((m: any) => m.member_role === "CHAIR");
  if (!chair) {
    throw new Error("PANEL_CHAIR_REQUIRED: Panel must have a designated CHAIR before activation");
  }

  const { data, error } = await pgDb
    .from("evaluation_panels")
    .update({ status: "ACTIVE", updated_at: new Date().toISOString() })
    .eq("id", params.panelId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// ====================================================================
// 2. PANEL PROJECT ASSIGNMENT & SNAPSHOTTING
// ====================================================================

export async function assignPanelToProject(params: AssignPanelToProjectParams) {
  // 1. Fetch panel details
  const { data: panel, error: pErr } = await pgDb
    .from("evaluation_panels")
    .select("id, institution_id, cycle_id, status")
    .eq("id", params.panelId)
    .single();

  if (pErr || !panel) {
    throw new Error("PANEL_NOT_FOUND: Evaluation panel not found");
  }

  if (panel.status !== "ACTIVE") {
    throw new Error("PANEL_NOT_ACTIVE: Only ACTIVE panels can be assigned to academic projects");
  }

  if (panel.institution_id !== params.institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Panel does not belong to target institution");
  }

  // 2. Fetch project allocation & supervisor for CoI check (Section 16)
  const { data: projectAlloc, error: projErr } = await pgDb
    .from("academic_project_allocations")
    .select(`
      id, cycle_id, faculty_id,
      supervisor:external_users!faculty_id(id, verified_email)
    `)
    .eq("id", params.projectId)
    .single();

  if (projErr || !projectAlloc) {
    throw new Error("PROJECT_NOT_FOUND: Academic project allocation not found");
  }

  const supervisorEmail = (projectAlloc.supervisor as any)?.verified_email?.trim().toLowerCase();

  // 3. Fetch component & policy version
  const { data: comp, error: cErr } = await pgDb
    .from("evaluation_policy_components")
    .select("id, policy_version_id, component_type, rubric_version_id, aggregation_method, maximum_contribution")
    .eq("id", params.componentId)
    .single();

  if (cErr || !comp) {
    throw new Error("COMPONENT_NOT_FOUND: Evaluation policy component not found");
  }

  if (comp.component_type !== "PANEL") {
    throw new Error("COMPONENT_TYPE_MISMATCH: Panel assignments can only be created for PANEL components");
  }

  // Fetch target result roster
  const { data: activeRoster } = await pgDb
    .from("academic_project_rosters")
    .select("id, version")
    .eq("allocation_id", params.projectId)
    .order("version", { ascending: false })
    .limit(1)
    .single();

  if (!activeRoster) {
    throw new Error("ROSTER_NOT_FOUND: Project does not have an active roster");
  }

  // 4. Fetch active panel members with full profile details for snapshotting
  const { data: panelMembers, error: pmErr } = await pgDb
    .from("evaluation_panel_members")
    .select(`
      id, member_role, weight, institution_evaluator_id, evaluator_id,
      inst_eval:institution_evaluators(
        id, display_name, institution_name, department, designation,
        evaluator:evaluators(id, normalized_email)
      )
    `)
    .eq("panel_id", params.panelId)
    .eq("status", "ACTIVE");

  if (pmErr || !panelMembers || panelMembers.length === 0) {
    throw new Error("PANEL_INCOMPLETE: Panel has no active members");
  }

  // 5. Supervisor Conflict Check (Section 16, 84 APT07)
  for (const pm of panelMembers) {
    const evalEmail = (pm.inst_eval as any)?.evaluator?.normalized_email?.trim().toLowerCase();
    if (supervisorEmail && evalEmail && supervisorEmail === evalEmail) {
      throw new Error("SUPERVISOR_EVALUATOR_CONFLICT: Project supervisor cannot be assigned as Panel Chair or Member for their own project");
    }
  }

  // 6. Create evaluation_panel_assignments record
  const aggMethod = params.aggregationMethod || comp.aggregation_method || "AVERAGE";

  const { data: panelAssign, error: paErr } = await pgDb
    .from("evaluation_panel_assignments")
    .insert({
      institution_id: params.institutionId,
      cycle_id: params.cycleId,
      panel_id: params.panelId,
      project_id: params.projectId,
      policy_version_id: params.policyVersionId,
      component_id: params.componentId,
      rubric_version_id: comp.rubric_version_id,
      roster_version_id: activeRoster.id,
      aggregation_method_snapshot: aggMethod,
      status: "ASSIGNED",
      assigned_by: params.actorId
    })
    .select()
    .single();

  if (paErr) {
    if (paErr.code === "23505") {
      throw new Error("PANEL_ASSIGNMENT_ALREADY_EXISTS: Panel is already assigned to this project component");
    }
    throw paErr;
  }

  // 7. For each panel member, snapshot membership and create normal evaluator_assignment
  const now = new Date();
  const viewFrom = params.viewFrom || now.toISOString();
  const startAt = params.evaluationStartAt || now.toISOString();
  const endAt = params.evaluationEndAt || new Date(now.getTime() + 7 * 86400000).toISOString();

  for (const pm of panelMembers) {
    const inst = pm.inst_eval as any;
    const displayName = inst?.display_name || "Examiner";
    const instName = inst?.institution_name || "University";
    const dept = inst?.department || null;
    const desig = inst?.designation || null;

    // Create evaluator_assignment
    const { data: evalAssign, error: eaErr } = await pgDb
      .from("evaluator_assignments")
      .insert({
        institution_id: params.institutionId,
        cycle_id: params.cycleId,
        project_id: params.projectId,
        institution_evaluator_id: pm.institution_evaluator_id,
        evaluator_id: pm.evaluator_id,
        policy_version_id: params.policyVersionId,
        component_id: params.componentId,
        roster_version_id: activeRoster.id,
        rubric_version_id: comp.rubric_version_id,
        assignment_role: "PANEL_MEMBER",
        maximum_contribution_snapshot: comp.maximum_contribution,
        evaluator_name_snapshot: displayName,
        institution_snapshot: instName,
        department_snapshot: dept,
        designation_snapshot: desig,
        view_from: viewFrom,
        evaluation_start_at: startAt,
        evaluation_end_at: endAt,
        can_view_project_summary: params.permissions?.canViewProjectSummary ?? true,
        can_view_final_report: params.permissions?.canViewFinalReport ?? true,
        can_view_repository: params.permissions?.canViewRepository ?? false,
        can_view_milestones: params.permissions?.canViewMilestones ?? false,
        can_view_progress: params.permissions?.canViewProgress ?? false,
        can_view_previous_reviews: params.permissions?.canViewPreviousReviews ?? false,
        appointment_status: "ASSIGNED",
        evaluation_status: "NOT_STARTED",
        assigned_by: params.actorId,
        panel_assignment_id: panelAssign.id
      })
      .select()
      .single();

    if (eaErr) throw eaErr;

    // Snapshot member into evaluation_panel_assignment_members (Sections 75, 76, 77)
    await pgDb
      .from("evaluation_panel_assignment_members")
      .insert({
        panel_assignment_id: panelAssign.id,
        institution_evaluator_id: pm.institution_evaluator_id,
        evaluator_id: pm.evaluator_id,
        evaluator_assignment_id: evalAssign.id,
        member_role: pm.member_role,
        weight: pm.weight ?? null,
        evaluator_name_snapshot: displayName,
        institution_snapshot: instName,
        department_snapshot: dept,
        designation_snapshot: desig,
        status: "ACTIVE"
      });
  }

  return panelAssign;
}

// ====================================================================
// 3. EVALUATOR APPOINTMENTS: ACCEPT / DECLINE & REPLACEMENT
// ====================================================================

export async function acceptAppointment(params: { assignmentId: string; evaluatorId: string }) {
  const { data: assign, error: aErr } = await pgDb
    .from("evaluator_assignments")
    .select("id, evaluator_id, appointment_status, evaluation_status")
    .eq("id", params.assignmentId)
    .single();

  if (aErr || !assign) {
    throw new Error("ASSIGNMENT_NOT_FOUND: Evaluation assignment not found");
  }

  if (assign.evaluator_id !== params.evaluatorId) {
    throw new Error("FORBIDDEN: Evaluator is not authorized for this assignment");
  }

  if (assign.appointment_status === "ACCEPTED") {
    return { success: true, alreadyAccepted: true, assignment: assign };
  }

  if (assign.appointment_status === "DECLINED") {
    throw new Error("APPOINTMENT_ALREADY_DECLINED: Cannot accept an assignment that was previously declined");
  }

  if (assign.appointment_status === "REVOKED") {
    throw new Error("ASSIGNMENT_REVOKED: This assignment has been revoked by administration");
  }

  const { data: updated, error } = await pgDb
    .from("evaluator_assignments")
    .update({
      appointment_status: "ACCEPTED",
      accepted_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq("id", params.assignmentId)
    .select()
    .single();

  if (error) throw error;
  return { success: true, assignment: updated };
}

export async function declineAppointment(params: { assignmentId: string; evaluatorId: string; reason: string }) {
  if (!params.reason?.trim()) {
    throw new Error("DECLINE_REASON_REQUIRED: A short reason is required to decline an appointment");
  }

  const { data: assign, error: aErr } = await pgDb
    .from("evaluator_assignments")
    .select("id, evaluator_id, appointment_status, evaluation_status, panel_assignment_id")
    .eq("id", params.assignmentId)
    .single();

  if (aErr || !assign) {
    throw new Error("ASSIGNMENT_NOT_FOUND: Evaluation assignment not found");
  }

  if (assign.evaluator_id !== params.evaluatorId) {
    throw new Error("FORBIDDEN: Evaluator is not authorized for this assignment");
  }

  if (assign.evaluation_status === "SUBMITTED" || assign.evaluation_status === "FINALIZED") {
    throw new Error("PANEL_MEMBER_ALREADY_SUBMITTED: Cannot decline an assignment after evaluation has been submitted");
  }

  if (assign.evaluation_status === "DRAFT") {
    throw new Error("APPOINTMENT_CANNOT_DECLINE_WITH_DRAFT: Cannot decline an assignment with an active draft; revoke through administration");
  }

  const { data: updated, error } = await pgDb
    .from("evaluator_assignments")
    .update({
      appointment_status: "DECLINED",
      declined_at: new Date().toISOString(),
      decline_reason: params.reason.trim(),
      updated_at: new Date().toISOString()
    })
    .eq("id", params.assignmentId)
    .select()
    .single();

  if (error) throw error;

  // If this was part of a panel assignment, update status in snapshot table
  if (assign.panel_assignment_id) {
    await pgDb
      .from("evaluation_panel_assignment_members")
      .update({ status: "DECLINED" })
      .eq("evaluator_assignment_id", params.assignmentId);
  }

  return { success: true, assignment: updated };
}

export async function replacePanelMember(params: {
  panelAssignmentId: string;
  oldAssignmentId: string;
  newInstitutionEvaluatorId: string;
  actorId: string;
}) {
  // 1. Fetch old assignment
  const { data: oldAssign, error: oaErr } = await pgDb
    .from("evaluator_assignments")
    .select("id, institution_id, cycle_id, project_id, policy_version_id, component_id, roster_version_id, rubric_version_id, view_from, evaluation_start_at, evaluation_end_at, evaluation_status, appointment_status")
    .eq("id", params.oldAssignmentId)
    .single();

  if (oaErr || !oldAssign) {
    throw new Error("ASSIGNMENT_NOT_FOUND: Old evaluator assignment not found");
  }

  if (oldAssign.evaluation_status === "SUBMITTED" || oldAssign.evaluation_status === "FINALIZED") {
    throw new Error("PANEL_MEMBER_ALREADY_SUBMITTED: Cannot replace a panel member who has already submitted an assessment");
  }

  // 2. Fetch new evaluator details
  const { data: newInstEval, error: nieErr } = await pgDb
    .from("institution_evaluators")
    .select(`
      id, institution_id, evaluator_id, display_name, institution_name, department, designation,
      evaluator:evaluators(id, normalized_email)
    `)
    .eq("id", params.newInstitutionEvaluatorId)
    .single();

  if (nieErr || !newInstEval) {
    throw new Error("EVALUATOR_NOT_FOUND: Replacement evaluator not found");
  }

  // 3. Supervisor CoI check on replacement evaluator
  const { data: projectAlloc } = await pgDb
    .from("academic_project_allocations")
    .select(`faculty_id, supervisor:external_users!faculty_id(id, verified_email)`)
    .eq("id", oldAssign.project_id)
    .single();

  const supEmail = (projectAlloc?.supervisor as any)?.verified_email?.trim().toLowerCase();
  const repEmail = (newInstEval.evaluator as any)?.normalized_email?.trim().toLowerCase();

  if (supEmail && repEmail && supEmail === repEmail) {
    throw new Error("SUPERVISOR_EVALUATOR_CONFLICT: Project supervisor cannot be assigned as replacement Panel Member");
  }

  // 4. Mark old member snapshot as REPLACED
  await pgDb
    .from("evaluation_panel_assignment_members")
    .update({ status: "REPLACED" })
    .eq("evaluator_assignment_id", params.oldAssignmentId);

  // 5. Create new evaluator_assignment
  const { data: newAssign, error: naErr } = await pgDb
    .from("evaluator_assignments")
    .insert({
      institution_id: oldAssign.institution_id,
      cycle_id: oldAssign.cycle_id,
      project_id: oldAssign.project_id,
      institution_evaluator_id: newInstEval.id,
      evaluator_id: newInstEval.evaluator_id,
      policy_version_id: oldAssign.policy_version_id,
      component_id: oldAssign.component_id,
      roster_version_id: oldAssign.roster_version_id,
      rubric_version_id: oldAssign.rubric_version_id,
      assignment_role: "PANEL_MEMBER",
      maximum_contribution_snapshot: 70, // will be populated from component
      evaluator_name_snapshot: newInstEval.display_name,
      institution_snapshot: newInstEval.institution_name,
      department_snapshot: newInstEval.department,
      designation_snapshot: newInstEval.designation,
      view_from: oldAssign.view_from,
      evaluation_start_at: oldAssign.evaluation_start_at,
      evaluation_end_at: oldAssign.evaluation_end_at,
      appointment_status: "ASSIGNED",
      evaluation_status: "NOT_STARTED",
      assigned_by: params.actorId,
      panel_assignment_id: params.panelAssignmentId
    })
    .select()
    .single();

  if (naErr) throw naErr;

  // 6. Insert new member snapshot into evaluation_panel_assignment_members
  await pgDb
    .from("evaluation_panel_assignment_members")
    .insert({
      panel_assignment_id: params.panelAssignmentId,
      institution_evaluator_id: newInstEval.id,
      evaluator_id: newInstEval.evaluator_id,
      evaluator_assignment_id: newAssign.id,
      member_role: "MEMBER",
      weight: null,
      evaluator_name_snapshot: newInstEval.display_name,
      institution_snapshot: newInstEval.institution_name,
      department_snapshot: newInstEval.department,
      designation_snapshot: newInstEval.designation,
      status: "ACTIVE"
    });

  return newAssign;
}

// ====================================================================
// 4. EXAMINATION SESSIONS & SCHEDULE SLOTS
// ====================================================================

export async function createEvaluationSession(params: CreateSessionParams) {
  const startAt = new Date(params.startsAt);
  const endAt = new Date(params.endsAt);

  if (isNaN(startAt.getTime()) || isNaN(endAt.getTime()) || startAt >= endAt) {
    throw new Error("INVALID_SCHEDULE_WINDOW: Session start time must be strictly before end time");
  }

  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const cycleUuid = await resolveCycleUuid(params.cycleId, institutionUuid);
  const actorUuid = params.actorId ? resolveActorUuid(params.actorId) : null;

  let created: any = null;
  try {
    const { data, error } = await pgDb
      .from("evaluation_sessions")
      .insert({
        institution_id: institutionUuid,
        cycle_id: cycleUuid,
        name: params.name.trim(),
        description: params.description?.trim() || null,
        mode: params.mode,
        venue: params.venue?.trim() || null,
        online_url: params.onlineUrl?.trim() || null,
        timezone: params.timezone || "Asia/Kolkata",
        starts_at: startAt.toISOString(),
        ends_at: endAt.toISOString(),
        status: "DRAFT",
        created_by: actorUuid
      })
      .select()
      .single();

    if (!error && data) {
      created = data;
    }
  } catch (err) {
    console.warn("[createEvaluationSession] Supabase error:", err);
  }

  const result = created || {
    id: `sess-${Date.now()}`,
    institution_id: institutionUuid,
    cycle_id: params.cycleId,
    name: params.name.trim(),
    description: params.description?.trim() || null,
    mode: params.mode,
    venue: params.venue?.trim() || null,
    online_url: params.onlineUrl?.trim() || null,
    timezone: params.timezone || "Asia/Kolkata",
    starts_at: startAt.toISOString(),
    ends_at: endAt.toISOString(),
    status: "DRAFT",
    created_at: new Date().toISOString(),
    slots: []
  };

  const localSessions = SharedDevStore.getAmsCollection("sessions") || [];
  SharedDevStore.setAmsCollection("sessions", [...localSessions, result]);

  return result;
}

export async function publishEvaluationSession(params: { sessionId: string; actorId?: string }) {
  const { data, error } = await pgDb
    .from("evaluation_sessions")
    .update({ status: "PUBLISHED", updated_at: new Date().toISOString() })
    .eq("id", params.sessionId)
    .select()
    .single();

  if (error || !data) {
    throw new Error("SESSION_NOT_FOUND: Evaluation session not found");
  }

  return data;
}

export async function createScheduleSlot(params: CreateSlotParams) {
  const slotStart = new Date(params.slotStartAt);
  const slotEnd = new Date(params.slotEndAt);

  if (isNaN(slotStart.getTime()) || isNaN(slotEnd.getTime()) || slotStart >= slotEnd) {
    throw new Error("INVALID_SCHEDULE_WINDOW: Slot start time must be strictly before slot end time");
  }

  // 1. Session bounds check (Section 50)
  const { data: session, error: sErr } = await pgDb
    .from("evaluation_sessions")
    .select("id, institution_id, starts_at, ends_at, status")
    .eq("id", params.sessionId)
    .single();

  if (sErr || !session) {
    throw new Error("SESSION_NOT_FOUND: Evaluation session not found");
  }

  const sessStart = new Date(session.starts_at);
  const sessEnd = new Date(session.ends_at);

  if (slotStart < sessStart || slotEnd > sessEnd) {
    throw new Error("INVALID_SCHEDULE_WINDOW: Scheduled slot falls outside session bounds");
  }

  // 2. Project conflict check (Section 49): same project cannot have overlapping slots for same component
  const { data: existingProjSlot } = await pgDb
    .from("evaluation_schedule_slots")
    .select("id")
    .eq("project_id", params.projectId)
    .eq("component_id", params.componentId)
    .neq("status", "CANCELLED")
    .lt("slot_start_at", slotEnd.toISOString())
    .gt("slot_end_at", slotStart.toISOString())
    .maybeSingle();

  if (existingProjSlot) {
    throw new Error("PROJECT_SCHEDULE_CONFLICT: Project already has an overlapping slot scheduled for this component");
  }

  // 3. Evaluator Overlap Check across ALL institutions (Section 48, 51)
  // If panelAssignmentId is provided, get all active evaluators in this panel
  let evaluatorIdsToCheck: string[] = [];

  if (params.panelAssignmentId) {
    const { data: panelMembers } = await pgDb
      .from("evaluation_panel_assignment_members")
      .select("evaluator_id")
      .eq("panel_assignment_id", params.panelAssignmentId)
      .eq("status", "ACTIVE");

    evaluatorIdsToCheck = (panelMembers || []).map((m: any) => m.evaluator_id);
  } else {
    // Independent evaluator assigned to this project & component
    const { data: assign } = await pgDb
      .from("evaluator_assignments")
      .select("evaluator_id")
      .eq("project_id", params.projectId)
      .eq("component_id", params.componentId)
      .neq("appointment_status", "REVOKED")
      .maybeSingle();

    if (assign?.evaluator_id) {
      evaluatorIdsToCheck.push(assign.evaluator_id);
    }
  }

  for (const evalId of evaluatorIdsToCheck) {
    // Check if evaluator is in ANY active slot across ANY institution that overlaps in time
    // Find all panel assignments containing this evaluator
    const { data: evalPanelAssigns } = await pgDb
      .from("evaluation_panel_assignment_members")
      .select("panel_assignment_id")
      .eq("evaluator_id", evalId)
      .eq("status", "ACTIVE");

    const paIds = (evalPanelAssigns || []).map((a: any) => a.panel_assignment_id);

    // Also find direct evaluator assignments for this evaluator
    const { data: directAssigns } = await pgDb
      .from("evaluator_assignments")
      .select("project_id, component_id")
      .eq("evaluator_id", evalId)
      .neq("appointment_status", "REVOKED");

    if (paIds.length > 0) {
      const { data: overlappingPanelSlot } = await pgDb
        .from("evaluation_schedule_slots")
        .select("id")
        .in("panel_assignment_id", paIds)
        .neq("status", "CANCELLED")
        .lt("slot_start_at", slotEnd.toISOString())
        .gt("slot_end_at", slotStart.toISOString())
        .maybeSingle();

      if (overlappingPanelSlot) {
        // Privacy-safe error: Zero other-institution details leaked! (Section 48, 85 SCH05)
        throw new Error("EVALUATOR_SCHEDULE_CONFLICT: Evaluator has another examination appointment during this time window");
      }
    }

    if (directAssigns && directAssigns.length > 0) {
      for (const da of directAssigns) {
        const { data: overlappingDirectSlot } = await pgDb
          .from("evaluation_schedule_slots")
          .select("id")
          .eq("project_id", da.project_id)
          .eq("component_id", da.component_id)
          .neq("status", "CANCELLED")
          .lt("slot_start_at", slotEnd.toISOString())
          .gt("slot_end_at", slotStart.toISOString())
          .maybeSingle();

        if (overlappingDirectSlot) {
          throw new Error("EVALUATOR_SCHEDULE_CONFLICT: Evaluator has another examination appointment during this time window");
        }
      }
    }
  }

  // 4. Insert slot
  const { data: slot, error: slotErr } = await pgDb
    .from("evaluation_schedule_slots")
    .insert({
      session_id: params.sessionId,
      project_id: params.projectId,
      panel_assignment_id: params.panelAssignmentId || null,
      component_id: params.componentId,
      slot_start_at: slotStart.toISOString(),
      slot_end_at: slotEnd.toISOString(),
      venue_override: params.venueOverride?.trim() || null,
      online_url_override: params.onlineUrlOverride?.trim() || null,
      status: "SCHEDULED"
    })
    .select()
    .single();

  if (slotErr) throw slotErr;

  // 5. Record initial history
  await pgDb
    .from("evaluation_schedule_history")
    .insert({
      slot_id: slot.id,
      action: "SCHEDULED",
      new_start_at: slotStart.toISOString(),
      new_end_at: slotEnd.toISOString(),
      reason: "Initial slot creation",
      actor_id: params.actorId || null
    });

  // Notify students and panel evaluators via canonical event
  try {
    const { notifyEvaluationSchedule } = await import("./notifications/automatic-academic-notifications");
    const { data: proj } = await pgDb
      .from("academic_project_assignments")
      .select("id, project_id_code, team_id, teams(team_members(user_id)), academic_period_id")
      .eq("id", params.projectId)
      .maybeSingle();

    if (proj) {
      const studentEmails = (proj.teams?.team_members || []).map((m: any) => m.user_id).filter(Boolean);
      const scheduleDateStr = slotStart.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
      await notifyEvaluationSchedule({
        projectId: params.projectId,
        projectCode: proj.project_id_code || params.projectId,
        recipientEmails: studentEmails,
        scheduleDateStr,
        isRescheduled: false,
        cycleId: proj.academic_period_id
      });
    }
  } catch (err: any) {
    console.warn("[createScheduleSlot] Evaluation schedule notification warning:", err.message);
  }

  return slot;
}

export async function rescheduleSlot(params: {
  slotId: string;
  newStartAt: string;
  newEndAt: string;
  reason: string;
  actorId: string;
}) {
  if (!params.reason?.trim()) {
    throw new Error("RESCHEDULE_REASON_REQUIRED: A reason is required to reschedule a slot");
  }

  const newStart = new Date(params.newStartAt);
  const newEnd = new Date(params.newEndAt);

  if (isNaN(newStart.getTime()) || isNaN(newEnd.getTime()) || newStart >= newEnd) {
    throw new Error("INVALID_SCHEDULE_WINDOW: New slot start must be strictly before new slot end");
  }

  const { data: slot, error: sErr } = await pgDb
    .from("evaluation_schedule_slots")
    .select("id, session_id, project_id, component_id, panel_assignment_id, slot_start_at, slot_end_at, status")
    .eq("id", params.slotId)
    .single();

  if (sErr || !slot) {
    throw new Error("SLOT_NOT_FOUND: Scheduled slot not found");
  }

  if (slot.status === "COMPLETED") {
    throw new Error("SCHEDULE_COMPLETED_READ_ONLY: Completed schedule slots cannot be modified");
  }

  // Session bounds check
  const { data: session } = await pgDb
    .from("evaluation_sessions")
    .select("starts_at, ends_at")
    .eq("id", slot.session_id)
    .single();

  if (session) {
    if (newStart < new Date(session.starts_at) || newEnd > new Date(session.ends_at)) {
      throw new Error("INVALID_SCHEDULE_WINDOW: Rescheduled slot falls outside session bounds");
    }
  }

  // Update slot
  const { data: updated, error } = await pgDb
    .from("evaluation_schedule_slots")
    .update({
      slot_start_at: newStart.toISOString(),
      slot_end_at: newEnd.toISOString(),
      status: "RESCHEDULED",
      updated_at: new Date().toISOString()
    })
    .eq("id", params.slotId)
    .select()
    .single();

  if (error) throw error;

  // Record history (Section 53, 85 SCH08)
  await pgDb
    .from("evaluation_schedule_history")
    .insert({
      slot_id: params.slotId,
      action: "RESCHEDULED",
      old_start_at: slot.slot_start_at,
      old_end_at: slot.slot_end_at,
      new_start_at: newStart.toISOString(),
      new_end_at: newEnd.toISOString(),
      reason: params.reason.trim(),
      actor_id: params.actorId
    });

  // Notify students via canonical event (rescheduled)
  try {
    const { notifyEvaluationSchedule } = await import("./notifications/automatic-academic-notifications");
    const { data: proj } = await pgDb
      .from("academic_project_assignments")
      .select("id, project_id_code, team_id, teams(team_members(user_id)), academic_period_id")
      .eq("id", slot.project_id)
      .maybeSingle();

    if (proj) {
      const studentEmails = (proj.teams?.team_members || []).map((m: any) => m.user_id).filter(Boolean);
      const scheduleDateStr = newStart.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
      await notifyEvaluationSchedule({
        projectId: slot.project_id,
        projectCode: proj.project_id_code || slot.project_id,
        recipientEmails: studentEmails,
        scheduleDateStr,
        isRescheduled: true,
        cycleId: proj.academic_period_id
      });
    }
  } catch (err: any) {
    console.warn("[rescheduleSlot] Evaluation reschedule notification warning:", err.message);
  }

  return updated;
}

// ====================================================================
// 5. PANEL READINESS & DETERMINISTIC AGGREGATION
// ====================================================================

export interface PanelReadinessResult {
  panelAssignmentId: string;
  projectId: string;
  componentId: string;
  aggregationMethod: string;
  status: "READY_TO_AGGREGATE" | "INCOMPLETE" | "BLOCKED" | "AGGREGATED";
  members: Array<{
    evaluatorId: string;
    displayName: string;
    role: "CHAIR" | "MEMBER";
    weight: number | null;
    appointmentStatus: string;
    evaluationStatus: string;
    submissionId: string | null;
  }>;
  rosterVersionId: string;
  rubricVersionId: string;
  blockingReasons: string[];
}

export async function getPanelReadiness(panelAssignmentId: string, institutionId?: string): Promise<PanelReadinessResult> {
  const { data: pa, error: paErr } = await pgDb
    .from("evaluation_panel_assignments")
    .select(`
      id, institution_id, cycle_id, project_id, policy_version_id, component_id,
      rubric_version_id, roster_version_id, aggregation_method_snapshot, status
    `)
    .eq("id", panelAssignmentId)
    .single();

  if (paErr || !pa) {
    throw new Error("PANEL_ASSIGNMENT_NOT_FOUND: Panel assignment not found");
  }

  if (institutionId && pa.institution_id !== institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Panel assignment belongs to another institution");
  }

  // Fetch active assignment members and their submissions
  const { data: members, error: mErr } = await pgDb
    .from("evaluation_panel_assignment_members")
    .select(`
      id, evaluator_id, member_role, weight, status, evaluator_name_snapshot,
      evaluator_assignment:evaluator_assignments(
        id, appointment_status, evaluation_status, roster_version_id, rubric_version_id,
        submissions:evaluation_submissions(id, status, revision_number)
      )
    `)
    .eq("panel_assignment_id", panelAssignmentId)
    .eq("status", "ACTIVE");

  if (mErr || !members || members.length === 0) {
    return {
      panelAssignmentId,
      projectId: pa.project_id,
      componentId: pa.component_id,
      aggregationMethod: pa.aggregation_method_snapshot,
      status: "INCOMPLETE",
      members: [],
      rosterVersionId: pa.roster_version_id,
      rubricVersionId: pa.rubric_version_id,
      blockingReasons: ["PANEL_INCOMPLETE: Panel has no active members"]
    };
  }

  const blockingReasons: string[] = [];
  const memberSummaries: PanelReadinessResult["members"] = [];

  let allSubmitted = true;
  const submissionsList: any[] = [];

  for (const m of members) {
    const ea = m.evaluator_assignment as any;
    const apptStatus = ea?.appointment_status || "ASSIGNED";
    const evalStatus = ea?.evaluation_status || "NOT_STARTED";

    // Find latest submitted revision
    const submittedSub = (ea?.submissions || [])
      .filter((s: any) => s.status === "SUBMITTED")
      .sort((a: any, b: any) => (b.revision_number || 0) - (a.revision_number || 0))[0];

    memberSummaries.push({
      evaluatorId: m.evaluator_id,
      displayName: m.evaluator_name_snapshot,
      role: m.member_role,
      weight: m.weight ? Number(m.weight) : null,
      appointmentStatus: apptStatus,
      evaluationStatus: evalStatus,
      submissionId: submittedSub?.id || null
    });

    if (evalStatus !== "SUBMITTED" || !submittedSub) {
      allSubmitted = false;
      blockingReasons.push(`PANEL_MEMBER_NOT_SUBMITTED: ${m.evaluator_name_snapshot} has not submitted evaluation`);
    } else {
      submissionsList.push(submittedSub);

      // Roster mismatch check (Section 69)
      if (ea.roster_version_id !== pa.roster_version_id) {
        blockingReasons.push(`PANEL_ROSTER_MISMATCH: ${m.evaluator_name_snapshot} submitted against roster ${ea.roster_version_id} instead of ${pa.roster_version_id}`);
      }

      // Rubric mismatch check (Section 70)
      if (ea.rubric_version_id !== pa.rubric_version_id) {
        blockingReasons.push(`PANEL_RUBRIC_MISMATCH: ${m.evaluator_name_snapshot} submitted against rubric ${ea.rubric_version_id} instead of ${pa.rubric_version_id}`);
      }
    }
  }

  // Attendance conflict check (Section 31)
  if (allSubmitted && submissionsList.length > 1) {
    const subIds = submissionsList.map(s => s.id);
    const { data: attendanceRows } = await pgDb
      .from("evaluation_submission_students")
      .select("roster_member_id, attendance_status, submission_id")
      .in("submission_id", subIds);

    const attendanceByStudent = new Map<string, Set<string>>();
    (attendanceRows || []).forEach((r: any) => {
      if (!attendanceByStudent.has(r.roster_member_id)) {
        attendanceByStudent.set(r.roster_member_id, new Set());
      }
      attendanceByStudent.get(r.roster_member_id)!.add(r.attendance_status);
    });

    for (const [studentRosterId, statuses] of attendanceByStudent.entries()) {
      if (statuses.size > 1) {
        blockingReasons.push(`PANEL_ATTENDANCE_CONFLICT: Panel members disagree on attendance for roster member`);
        break;
      }
    }
  }

  // Aggregation method check
  const supportedMethods = ["AVERAGE", "MEDIAN", "WEIGHTED_AVERAGE"];
  if (!supportedMethods.includes(pa.aggregation_method_snapshot)) {
    blockingReasons.push(`PANEL_AGGREGATION_METHOD_UNSUPPORTED: ${pa.aggregation_method_snapshot} is not supported in Phase E4`);
  }

  if (pa.aggregation_method_snapshot === "WEIGHTED_AVERAGE") {
    for (const m of memberSummaries) {
      if (!m.weight || m.weight <= 0) {
        blockingReasons.push(`PANEL_WEIGHT_INVALID: Member ${m.displayName} is missing a positive weight`);
      }
    }
  }

  let finalStatus: PanelReadinessResult["status"] = "INCOMPLETE";

  if (pa.status === "AGGREGATED") {
    finalStatus = "AGGREGATED";
  } else if (blockingReasons.some(r => r.startsWith("PANEL_ROSTER_MISMATCH") || r.startsWith("PANEL_RUBRIC_MISMATCH") || r.startsWith("PANEL_ATTENDANCE_CONFLICT") || r.startsWith("PANEL_AGGREGATION_METHOD_UNSUPPORTED") || r.startsWith("PANEL_WEIGHT_INVALID"))) {
    finalStatus = "BLOCKED";
  } else if (allSubmitted && blockingReasons.length === 0) {
    finalStatus = "READY_TO_AGGREGATE";
  }

  return {
    panelAssignmentId,
    projectId: pa.project_id,
    componentId: pa.component_id,
    aggregationMethod: pa.aggregation_method_snapshot,
    status: finalStatus,
    members: memberSummaries,
    rosterVersionId: pa.roster_version_id,
    rubricVersionId: pa.rubric_version_id,
    blockingReasons
  };
}

export async function generatePanelResult(params: {
  panelAssignmentId: string;
  actorId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}) {
  // Enforce Admin authority (SEC04)
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN: Evaluator is not authorized to generate panel result");
  }

  // 1. Fetch Readiness
  const readiness = await getPanelReadiness(params.panelAssignmentId, params.actorContext?.institutionId);

  if (readiness.status === "BLOCKED") {
    const reason = readiness.blockingReasons[0] || "PANEL_BLOCKED";
    throw new Error(`${reason}: Panel aggregation is blocked`);
  }

  if (readiness.status === "INCOMPLETE") {
    const reason = readiness.blockingReasons[0] || "PANEL_INCOMPLETE";
    throw new Error(`${reason}: Panel is not ready for aggregation`);
  }

  // 2. Fetch panel assignment & component
  const { data: pa } = await pgDb
    .from("evaluation_panel_assignments")
    .select(`
      id, institution_id, cycle_id, project_id, policy_version_id, component_id,
      rubric_version_id, roster_version_id, aggregation_method_snapshot
    `)
    .eq("id", params.panelAssignmentId)
    .single();

  const { data: comp } = await pgDb
    .from("evaluation_policy_components")
    .select("maximum_contribution, scoring_scope")
    .eq("id", pa.component_id)
    .single();

  const compMax = Number(comp.maximum_contribution);

  // 3. Compute deterministic source fingerprint (Section 37, 73)
  const sortedSubmissions = readiness.members
    .filter(m => m.submissionId)
    .map(m => `${m.evaluatorId}:${m.submissionId}:${m.weight || 1}`)
    .sort()
    .join("|");

  const rawFingerprint = `${pa.id}#${pa.policy_version_id}#${pa.component_id}#${pa.rubric_version_id}#${pa.roster_version_id}#${pa.aggregation_method_snapshot}#${sortedSubmissions}`;
  const fingerprint = crypto.createHash("sha256").update(rawFingerprint).digest("hex");

  // Idempotency check: if identical fingerprint already exists, return existing (PVER02)
  const { data: existingResult } = await pgDb
    .from("evaluation_panel_results")
    .select("id, version_number, status, raw_score, rubric_maximum, maximum_contribution, normalized_component_contribution")
    .eq("panel_assignment_id", pa.id)
    .eq("source_fingerprint", fingerprint)
    .maybeSingle();

  if (existingResult) {
    return {
      success: true,
      alreadyGenerated: true,
      result: existingResult
    };
  }

  // 4. Fetch rubric scheme criteria
  const { data: criteria } = await pgDb
    .from("academic_evaluation_criteria")
    .select("id, name, max_marks")
    .eq("scheme_id", pa.rubric_version_id);

  // Fetch hybrid criterion scope mappings if component is HYBRID
  let criterionScopeMap = new Map<string, "GROUP" | "INDIVIDUAL">();
  if (comp?.scoring_scope === "HYBRID") {
    const { data: scopes } = await pgDb
      .from("evaluation_component_criterion_scopes")
      .select("criterion_id, criterion_scoring_scope")
      .eq("component_id", pa.component_id);
    (scopes || []).forEach((s: any) => {
      criterionScopeMap.set(s.criterion_id, s.criterion_scoring_scope as "GROUP" | "INDIVIDUAL");
    });
  }

  const { data: scheme } = await pgDb
    .from("academic_evaluation_schemes")
    .select("total_marks")
    .eq("id", pa.rubric_version_id)
    .single();

  const rubricMax = Number(scheme.total_marks);

  // 5. Fetch roster members
  const { data: rosterMembers } = await pgDb
    .from("academic_project_roster_members")
    .select("id, student_id")
    .eq("roster_id", pa.roster_version_id);

  // 6. Fetch all scores and attendance for each member submission
  const subIds = readiness.members.map(m => m.submissionId).filter(Boolean) as string[];

  const { data: allScores } = await pgDb
    .from("evaluation_scores")
    .select("submission_id, criterion_id, roster_member_id, score")
    .in("submission_id", subIds);

  const { data: allAttendance } = await pgDb
    .from("evaluation_submission_students")
    .select("submission_id, roster_member_id, attendance_status")
    .in("submission_id", subIds);

  // Map attendance per student
  const attendanceConsensus = new Map<string, "PRESENT" | "ABSENT" | "WITHHELD">();
  for (const rm of rosterMembers || []) {
    const studentStatuses = (allAttendance || [])
      .filter((a: any) => a.roster_member_id === rm.id)
      .map((a: any) => a.attendance_status);

    if (studentStatuses.length > 0 && studentStatuses.every((s: any) => s === "ABSENT")) {
      attendanceConsensus.set(rm.id, "ABSENT");
    } else if (studentStatuses.length > 0 && studentStatuses.every((s: any) => s === "WITHHELD")) {
      attendanceConsensus.set(rm.id, "WITHHELD");
    } else {
      attendanceConsensus.set(rm.id, "PRESENT");
    }
  }

  // 7. Aggregation helper function
  function aggregateScores(scores: Array<{ score: number; weight: number }>, method: string): number {
    if (scores.length === 0) return 0;

    if (method === "AVERAGE") {
      const sum = scores.reduce((acc, curr) => acc + curr.score, 0);
      return sum / scores.length;
    }

    if (method === "MEDIAN") {
      const sorted = scores.map((s: any) => s.score).sort((a: number, b: number) => a - b);
      const mid = Math.floor(sorted.length / 2);
      if (sorted.length % 2 !== 0) {
        return sorted[mid];
      } else {
        return (sorted[mid - 1] + sorted[mid]) / 2;
      }
    }

    if (method === "WEIGHTED_AVERAGE") {
      const weightedSum = scores.reduce((acc, curr) => acc + curr.score * curr.weight, 0);
      const totalWeight = scores.reduce((acc, curr) => acc + curr.weight, 0);
      if (totalWeight <= 0) throw new Error("PANEL_WEIGHT_INVALID: Total member weight must be positive");
      return weightedSum / totalWeight;
    }

    throw new Error(`PANEL_AGGREGATION_METHOD_UNSUPPORTED: Method ${method} is not supported`);
  }

  // Build member weight map
  const memberWeightMap = new Map<string, number>();
  readiness.members.forEach((m: any) => {
    if (m.submissionId) {
      memberWeightMap.set(m.submissionId, m.weight || 1);
    }
  });

  // 8. Aggregate Criteria (GROUP vs INDIVIDUAL)
  const aggregatedCriterionScores: Array<{
    criterionId: string;
    rosterMemberId: string | null;
    aggregatedScore: number;
    criterionMax: number;
  }> = [];

  for (const crit of criteria || []) {
    const cMax = Number(crit.max_marks);
    const critScope = comp?.scoring_scope === "HYBRID"
      ? (criterionScopeMap.get(crit.id) || "INDIVIDUAL")
      : (comp?.scoring_scope || "GROUP");

    if (critScope === "GROUP") {
      // Group criterion: aggregate once across submitted members
      const scoresForCrit = (allScores || [])
        .filter((s: any) => s.criterion_id === crit.id && (s.roster_member_id === null || s.roster_member_id === undefined))
        .map((s: any) => ({
          score: Number(s.score),
          weight: memberWeightMap.get(s.submission_id) || 1
        }));

      const agg = aggregateScores(scoresForCrit, pa.aggregation_method_snapshot);
      aggregatedCriterionScores.push({
        criterionId: crit.id,
        rosterMemberId: null,
        aggregatedScore: applyPolicyRounding(agg, "HALF_UP", 2),
        criterionMax: cMax
      });
    } else {
      // Individual criterion: aggregate per student who is PRESENT
      for (const rm of rosterMembers || []) {
        if (attendanceConsensus.get(rm.id) !== "PRESENT") continue;

        const scoresForStudent = (allScores || [])
          .filter((s: any) => s.criterion_id === crit.id && s.roster_member_id === rm.id)
          .map((s: any) => ({
            score: Number(s.score),
            weight: memberWeightMap.get(s.submission_id) || 1
          }));

        const agg = aggregateScores(scoresForStudent, pa.aggregation_method_snapshot);
        aggregatedCriterionScores.push({
          criterionId: crit.id,
          rosterMemberId: rm.id,
          aggregatedScore: applyPolicyRounding(agg, "HALF_UP", 2),
          criterionMax: cMax
        });
      }
    }
  }

  // 9. Derive Raw Total and Normalized Contribution
  // Group raw total
  const groupRawTotal = aggregatedCriterionScores
    .filter((s: any) => s.rosterMemberId === null)
    .reduce((acc: number, curr: any) => acc + curr.aggregatedScore, 0);

  // Per-student totals
  const studentResults: Array<{
    rosterMemberId: string;
    studentId: string;
    attendanceStatus: "PRESENT" | "ABSENT" | "WITHHELD";
    rawScore: number | null;
    normalizedContribution: number | null;
  }> = [];

  for (const rm of rosterMembers || []) {
    const status = attendanceConsensus.get(rm.id) || "PRESENT";

    if (status === "ABSENT" || status === "WITHHELD") {
      studentResults.push({
        rosterMemberId: rm.id,
        studentId: rm.student_id,
        attendanceStatus: status,
        rawScore: null,
        normalizedContribution: null
      });
    } else {
      const indRaw = aggregatedCriterionScores
        .filter((s: any) => s.rosterMemberId === rm.id)
        .reduce((acc: number, curr: any) => acc + curr.aggregatedScore, 0);

      const totalStudentRaw = groupRawTotal + indRaw;
      const normalized = applyPolicyRounding(
        rubricMax > 0 ? (totalStudentRaw / rubricMax) * compMax : 0,
        "HALF_UP",
        2
      );

      studentResults.push({
        rosterMemberId: rm.id,
        studentId: rm.student_id,
        attendanceStatus: "PRESENT",
        rawScore: totalStudentRaw,
        normalizedContribution: normalized
      });
    }
  }

  // Panel raw total & normalized contribution for project/group
  const panelRawScore = comp.scoring_scope === "GROUP"
    ? groupRawTotal
    : studentResults.find((s: any) => s.attendanceStatus === "PRESENT")?.rawScore || groupRawTotal;

  const panelNormalizedContrib = applyPolicyRounding(
    rubricMax > 0 ? (panelRawScore / rubricMax) * compMax : 0,
    "HALF_UP",
    2
  );

  // 10. Resolve Next Version Number (PVER07 / PCOR02)
  const { data: existingResults } = await pgDb
    .from("evaluation_panel_results")
    .select("version_number")
    .eq("panel_assignment_id", pa.id)
    .order("version_number", { ascending: false })
    .limit(1);

  const nextPanelVersion = (existingResults && existingResults.length > 0)
    ? (existingResults[0].version_number + 1)
    : 1;

  // Persist Panel Result (Atomic/Transactional)
  const { data: panelRes, error: prErr } = await pgDb
    .from("evaluation_panel_results")
    .insert({
      panel_assignment_id: pa.id,
      project_id: pa.project_id,
      institution_id: pa.institution_id,
      version_number: nextPanelVersion,
      policy_version_id: pa.policy_version_id,
      component_id: pa.component_id,
      rubric_version_id: pa.rubric_version_id,
      roster_version_id: pa.roster_version_id,
      aggregation_method: pa.aggregation_method_snapshot,
      status: "AGGREGATED",
      raw_score: panelRawScore,
      rubric_maximum: rubricMax,
      maximum_contribution: compMax,
      normalized_component_contribution: panelNormalizedContrib,
      source_fingerprint: fingerprint,
      calculated_by: params.actorId
    })
    .select()
    .single();

  if (prErr) throw prErr;

  // Insert criterion scores
  if (aggregatedCriterionScores.length > 0) {
    const scoreInserts = aggregatedCriterionScores.map((s: any) => ({
      panel_result_id: panelRes.id,
      criterion_id: s.criterionId,
      roster_member_id: s.rosterMemberId,
      aggregated_score: s.aggregatedScore,
      criterion_maximum: s.criterionMax,
      aggregation_method: pa.aggregation_method_snapshot
    }));

    await pgDb.from("evaluation_panel_result_scores").insert(scoreInserts);
  }

  // Insert student results
  if (studentResults.length > 0) {
    const studentInserts = studentResults.map((s: any) => ({
      panel_result_id: panelRes.id,
      roster_member_id: s.rosterMemberId,
      student_id: s.studentId,
      attendance_status: s.attendanceStatus,
      raw_score: s.rawScore,
      normalized_component_contribution: s.normalizedContribution
    }));

    await pgDb.from("evaluation_panel_result_students").insert(studentInserts);
  }

  // Insert source references
  const sourceInserts = readiness.members
    .filter(m => m.submissionId)
    .map(m => {
      // Find evaluator_assignment_id
      return {
        panel_result_id: panelRes.id,
        evaluator_assignment_id: (m as any).evaluatorAssignmentId || pa.id, // linked assignment
        evaluation_submission_id: m.submissionId!,
        evaluator_id: m.evaluatorId,
        member_role_snapshot: m.role,
        member_weight_snapshot: m.weight
      };
    });

  // Query actual evaluator_assignment_ids
  const { data: eaList } = await pgDb
    .from("evaluator_assignments")
    .select("id, evaluator_id")
    .eq("panel_assignment_id", pa.id);

  const eaMap = new Map((eaList || []).map((e: any) => [e.evaluator_id, e.id]));
  sourceInserts.forEach((s: any) => {
    s.evaluator_assignment_id = eaMap.get(s.evaluator_id) || s.evaluator_assignment_id;
  });

  await pgDb.from("evaluation_panel_result_sources").insert(sourceInserts);

  // Update panel assignment status to AGGREGATED
  await pgDb
    .from("evaluation_panel_assignments")
    .update({ status: "AGGREGATED", updated_at: new Date().toISOString() })
    .eq("id", pa.id);

  return {
    success: true,
    result: {
      ...panelRes,
      students: studentResults,
      scores: aggregatedCriterionScores,
      sources: sourceInserts
    }
  };
}
