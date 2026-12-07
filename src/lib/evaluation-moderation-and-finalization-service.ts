/**
 * SKILLLINKR AMS — PHASE E5
 * Evaluation Moderation, Correction Governance, Result Finalization & Controlled Institutional Publication Service
 *
 * Implements:
 * 1. Moderation Config & Rule Governance (COMPONENT_DIFFERENCE, PANEL_MEMBER_SPREAD, locked immutability)
 * 2. Automated Discrepancy Detection & Case Idempotency
 * 3. Human Moderation Review & Resolutions (ACCEPT_AS_IS, WITHHOLD_RESULT)
 * 4. Source Return-for-Correction Workflow (Revision 2 Draft, Window Enforcement, Lineage, Immutable Rev 1)
 * 5. Institutional Result Finalization (Exact E3 binding, Per-Student status, Stale protection, Idempotency)
 * 6. Controlled Institutional Publication Inside AMS (No Main student release, Withdrawal with reason, Supersession)
 */

import { supabaseAdmin } from "@/lib/supabase-admin";
import { recordAuditEvent } from "@/lib/evaluation-governance-service";
import { getProjectResultReadiness } from "@/lib/evaluation-result-composition-service";
import crypto from "crypto";
import { validateFinalizationSeparation, validatePublicationSeparation, queueCommunicationEvent } from "@/lib/institution-operations-and-governance-service";

// ====================================================================
// SECTION 1: MODERATION CONFIGURATION & RULES
// ====================================================================

export interface ModerationConfigRecord {
  id: string;
  institutionId: string;
  cycleId: string;
  policyVersionId: string;
  versionNumber: number;
  status: "DRAFT" | "ACTIVE" | "LOCKED" | "ARCHIVED";
  createdBy: string;
  createdAt: string;
}

export interface ModerationRuleRecord {
  id: string;
  moderationConfigId: string;
  ruleType: "COMPONENT_DIFFERENCE" | "PANEL_MEMBER_SPREAD";
  threshold: number;
  severity: "WARNING" | "REVIEW_REQUIRED";
  action: string;
  scope: "PROJECT" | "STUDENT";
  enabled: boolean;
}

export async function createModerationConfig(params: {
  institutionId: string;
  cycleId: string;
  policyVersionId: string;
  actorId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<ModerationConfigRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN: Only Academic Admins can configure moderation rules");
  }

  // Resolve next version number for this policy
  const { data: existing } = await supabaseAdmin
    .from("evaluation_moderation_configs")
    .select("version_number")
    .eq("policy_version_id", params.policyVersionId)
    .order("version_number", { ascending: false })
    .limit(1);

  const nextVer = (existing && existing.length > 0) ? (existing[0].version_number + 1) : 1;

  const { data, error } = await supabaseAdmin
    .from("evaluation_moderation_configs")
    .insert({
      institution_id: params.institutionId,
      cycle_id: params.cycleId,
      policy_version_id: params.policyVersionId,
      version_number: nextVer,
      status: "DRAFT",
      created_by: params.actorId
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`MODERATION_CONFIG_CREATE_FAILED: ${error?.message || "Failed to create config"}`);
  }

  await recordAuditEvent({
    actorId: params.actorId,
    action: "MODERATION_CONFIG_CREATED",
    targetId: data.id,
    details: { institutionId: params.institutionId, policyVersionId: params.policyVersionId, versionNumber: nextVer }
  });

  return {
    id: data.id,
    institutionId: data.institution_id,
    cycleId: data.cycle_id,
    policyVersionId: data.policy_version_id,
    versionNumber: data.version_number,
    status: data.status,
    createdBy: data.created_by,
    createdAt: data.created_at
  };
}

export async function addModerationRule(params: {
  moderationConfigId: string;
  ruleType: "COMPONENT_DIFFERENCE" | "PANEL_MEMBER_SPREAD";
  threshold: number;
  severity?: "WARNING" | "REVIEW_REQUIRED";
  action?: string;
  scope?: "PROJECT" | "STUDENT";
  actorId: string;
}): Promise<ModerationRuleRecord> {
  if (params.threshold <= 0) {
    throw new Error("MODERATION_THRESHOLD_INVALID: Moderation threshold must be greater than zero");
  }

  // Check config status
  const { data: cfg } = await supabaseAdmin
    .from("evaluation_moderation_configs")
    .select("status")
    .eq("id", params.moderationConfigId)
    .single();

  if (!cfg) throw new Error("MODERATION_CONFIG_NOT_FOUND: Config not found");
  if (cfg.status === "LOCKED" || cfg.status === "ARCHIVED") {
    throw new Error("MODERATION_RULE_LOCKED: Cannot add rules to a locked moderation configuration");
  }

  const { data, error } = await supabaseAdmin
    .from("evaluation_moderation_rules")
    .insert({
      moderation_config_id: params.moderationConfigId,
      rule_type: params.ruleType,
      threshold: params.threshold,
      severity: params.severity || "REVIEW_REQUIRED",
      action: params.action || "REVIEW_REQUIRED",
      scope: params.scope || "PROJECT",
      enabled: true
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`MODERATION_RULE_CREATE_FAILED: ${error?.message || "Failed to create rule"}`);
  }

  return {
    id: data.id,
    moderationConfigId: data.moderation_config_id,
    ruleType: data.rule_type,
    threshold: Number(data.threshold),
    severity: data.severity,
    action: data.action,
    scope: data.scope,
    enabled: data.enabled
  };
}

export async function lockModerationConfig(params: {
  configId: string;
  actorId: string;
}): Promise<void> {
  const { error } = await supabaseAdmin
    .from("evaluation_moderation_configs")
    .update({ status: "LOCKED", updated_at: new Date().toISOString() })
    .eq("id", params.configId);

  if (error) throw new Error(`MODERATION_LOCK_FAILED: ${error.message}`);

  await recordAuditEvent({
    actorId: params.actorId,
    action: "MODERATION_CONFIG_LOCKED",
    targetId: params.configId,
    details: {}
  });
}

export async function getActiveModerationConfig(policyVersionId: string, institutionId?: string) {
  let query = supabaseAdmin
    .from("evaluation_moderation_configs")
    .select(`
      id, institution_id, cycle_id, policy_version_id, version_number, status,
      rules:evaluation_moderation_rules(id, rule_type, threshold, severity, action, scope, enabled)
    `)
    .eq("policy_version_id", policyVersionId)
    .in("status", ["ACTIVE", "LOCKED"])
    .order("version_number", { ascending: false })
    .limit(1);

  if (institutionId) {
    query = query.eq("institution_id", institutionId);
  }

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

// ====================================================================
// SECTION 2: AUTOMATED DISCREPANCY DETECTION & CASES
// ====================================================================

export interface ModerationCaseRecord {
  id: string;
  projectId: string;
  resultVersionId: string;
  caseType: string;
  severity: "WARNING" | "REVIEW_REQUIRED";
  detectedValue: number;
  thresholdSnapshot: number;
  studentId: string | null;
  rosterMemberId: string | null;
  componentId: string | null;
  status: "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "CANCELLED";
  resolutionType: "ACCEPT_AS_IS" | "RETURN_SOURCE_FOR_CORRECTION" | "WITHHOLD_RESULT" | null;
  resolutionReason: string | null;
  openedAt: string;
}

export async function detectModerationCases(params: {
  resultVersionId: string;
  actorId?: string;
}): Promise<{ cases: ModerationCaseRecord[]; reviewRequiredCount: number }> {
  // 1. Fetch E3 Result Version
  const { data: rv, error: rvErr } = await supabaseAdmin
    .from("evaluation_result_versions")
    .select(`
      id, project_id, institution_id, cycle_id, policy_version_id, version_number,
      components:evaluation_result_components(
        id, component_id, component_type, source_type, source_record_id,
        maximum_contribution, raw_score, rubric_maximum, normalized_contribution, source_status
      ),
      students:evaluation_result_students(
        id, roster_member_id, student_id, result_status, raw_total, rounded_total, normalized_percentage
      )
    `)
    .eq("id", params.resultVersionId)
    .single();

  if (rvErr || !rv) {
    throw new Error("RESULT_VERSION_NOT_FOUND: Result version not found");
  }

  // 2. Fetch Active Moderation Config and Rules
  const config = await getActiveModerationConfig(rv.policy_version_id, rv.institution_id);
  if (!config || !config.rules || config.rules.length === 0) {
    return { cases: [], reviewRequiredCount: 0 };
  }

  const enabledRules = (config.rules as any[]).filter((r: any) => r.enabled);
  const detectedCases: any[] = [];

  // RULE 1: COMPONENT_DIFFERENCE (Section 15, 78)
  const compDiffRule = enabledRules.find((r: any) => r.rule_type === "COMPONENT_DIFFERENCE");
  if (compDiffRule && rv.components && rv.components.length > 1) {
    // Compare normalized percentages: (comp.raw_score / comp.rubric_maximum) * 100
    const validComps = rv.components.filter((c: any) => 
      c.raw_score !== null && c.rubric_maximum !== null && Number(c.rubric_maximum) > 0
    );

    if (validComps.length > 1) {
      const percentages = validComps.map((c: any) => ({
        compId: c.component_id,
        pct: (Number(c.raw_score) / Number(c.rubric_maximum)) * 100
      }));

      const maxPct = Math.max(...percentages.map((p: any) => p.pct));
      const minPct = Math.min(...percentages.map((p: any) => p.pct));
      const diff = maxPct - minPct;

      if (diff > Number(compDiffRule.threshold)) {
        const fingerprint = `${rv.id}#COMPONENT_DIFFERENCE#${compDiffRule.id}`;
        detectedCases.push({
          institution_id: rv.institution_id,
          cycle_id: rv.cycle_id,
          project_id: rv.project_id,
          result_version_id: rv.id,
          moderation_config_id: config.id,
          rule_id: compDiffRule.id,
          case_type: "COMPONENT_DIFFERENCE",
          severity: compDiffRule.severity,
          detected_value: Math.round(diff * 100) / 100,
          threshold_snapshot: Number(compDiffRule.threshold),
          status: "OPEN",
          case_fingerprint: fingerprint,
          opened_by: params.actorId || null
        });
      }
    }
  }

  // RULE 2: PANEL_MEMBER_SPREAD (Section 16, 78)
  const panelSpreadRule = enabledRules.find((r: any) => r.rule_type === "PANEL_MEMBER_SPREAD");
  if (panelSpreadRule) {
    const panelComp = (rv.components || []).find((c: any) => c.component_type === "PANEL" || c.source_type === "PANEL_RESULT");
    if (panelComp && panelComp.source_record_id) {
      // Fetch panel result sources and their submission scores
      const { data: pSources } = await supabaseAdmin
        .from("evaluation_panel_result_sources")
        .select(`
          evaluator_id, evaluation_submission_id,
          submission:evaluation_submissions(raw_score, rubric_maximum)
        `)
        .eq("panel_result_id", panelComp.source_record_id);

      if (pSources && pSources.length > 1) {
        const memberPcts = pSources
          .filter((ps: any) => ps.submission && ps.submission.raw_score !== null && ps.submission.rubric_maximum)
          .map((ps: any) => (Number(ps.submission.raw_score) / Number(ps.submission.rubric_maximum)) * 100);

        if (memberPcts.length > 1) {
          const maxMember = Math.max(...memberPcts);
          const minMember = Math.min(...memberPcts);
          const spread = maxMember - minMember;

          if (spread > Number(panelSpreadRule.threshold)) {
            const fingerprint = `${rv.id}#PANEL_MEMBER_SPREAD#${panelComp.component_id}`;
            detectedCases.push({
              institution_id: rv.institution_id,
              cycle_id: rv.cycle_id,
              project_id: rv.project_id,
              result_version_id: rv.id,
              moderation_config_id: config.id,
              rule_id: panelSpreadRule.id,
              case_type: "PANEL_MEMBER_SPREAD",
              severity: panelSpreadRule.severity,
              detected_value: Math.round(spread * 100) / 100,
              threshold_snapshot: Number(panelSpreadRule.threshold),
              component_id: panelComp.component_id,
              status: "OPEN",
              case_fingerprint: fingerprint,
              opened_by: params.actorId || null
            });
          }
        }
      }
    }
  }

  // Insert detected cases idempotently (DET03)
  for (const c of detectedCases) {
    const { error: insErr } = await supabaseAdmin
      .from("evaluation_moderation_cases")
      .upsert(c, { onConflict: "result_version_id,rule_id,case_fingerprint", ignoreDuplicates: true });

    if (!insErr) {
      await recordAuditEvent({
        actorId: params.actorId || "system",
        action: "MODERATION_CASE_OPENED",
        targetId: c.result_version_id,
        details: { caseType: c.case_type, detectedValue: c.detected_value, threshold: c.threshold_snapshot }
      });
    }
  }

  // Fetch all current cases for this result version
  const { data: allCases } = await supabaseAdmin
    .from("evaluation_moderation_cases")
    .select("*")
    .eq("result_version_id", rv.id);

  const formattedCases: ModerationCaseRecord[] = (allCases || []).map((c: any) => ({
    id: c.id,
    projectId: c.project_id,
    resultVersionId: c.result_version_id,
    caseType: c.case_type,
    severity: c.severity,
    detectedValue: Number(c.detected_value),
    thresholdSnapshot: Number(c.threshold_snapshot),
    studentId: c.student_id,
    rosterMemberId: c.roster_member_id,
    componentId: c.component_id,
    status: c.status,
    resolutionType: c.resolution_type,
    resolutionReason: c.resolution_reason,
    openedAt: c.opened_at
  }));

  const reviewRequiredCount = formattedCases.filter(c => c.status === "OPEN" && c.severity === "REVIEW_REQUIRED").length;

  return {
    cases: formattedCases,
    reviewRequiredCount
  };
}

export async function resolveModerationCase(params: {
  caseId: string;
  resolutionType: "ACCEPT_AS_IS" | "WITHHOLD_RESULT";
  reason: string;
  actorId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<ModerationCaseRecord> {
  // Authorization check (SEC03)
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN: Evaluator is not authorized to resolve moderation cases");
  }

  if (!params.reason || params.reason.trim().length === 0) {
    throw new Error("REASON_REQUIRED: A specific reason is required to resolve a moderation case");
  }

  const { data: existingCase, error: cErr } = await supabaseAdmin
    .from("evaluation_moderation_cases")
    .select("*")
    .eq("id", params.caseId)
    .single();

  if (cErr || !existingCase) {
    throw new Error("MODERATION_CASE_NOT_FOUND: Moderation case not found");
  }

  if (params.actorContext?.institutionId && existingCase.institution_id !== params.actorContext.institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot resolve moderation case of another institution");
  }

  if (existingCase.status === "RESOLVED") {
    throw new Error("MODERATION_CASE_ALREADY_RESOLVED: Case has already been resolved");
  }

  const { data: updated, error: uErr } = await supabaseAdmin
    .from("evaluation_moderation_cases")
    .update({
      status: "RESOLVED",
      resolution_type: params.resolutionType,
      resolution_reason: params.reason.trim(),
      resolved_at: new Date().toISOString(),
      resolved_by: params.actorId,
      updated_at: new Date().toISOString()
    })
    .eq("id", params.caseId)
    .select()
    .single();

  if (uErr || !updated) {
    throw new Error(`MODERATION_RESOLVE_FAILED: ${uErr?.message || "Failed to update case"}`);
  }

  await recordAuditEvent({
    actorId: params.actorId,
    action: "MODERATION_CASE_RESOLVED",
    targetId: params.caseId,
    details: { resolutionType: params.resolutionType, reason: params.reason }
  });

  return {
    id: updated.id,
    projectId: updated.project_id,
    resultVersionId: updated.result_version_id,
    caseType: updated.case_type,
    severity: updated.severity,
    detectedValue: Number(updated.detected_value),
    thresholdSnapshot: Number(updated.threshold_snapshot),
    studentId: updated.student_id,
    rosterMemberId: updated.roster_member_id,
    componentId: updated.component_id,
    status: updated.status,
    resolutionType: updated.resolution_type,
    resolutionReason: updated.resolution_reason,
    openedAt: updated.opened_at
  };
}

// ====================================================================
// SECTION 3: SOURCE RETURN FOR CORRECTION (REVISION WORKFLOW)
// ====================================================================

export async function returnSourceForCorrection(params: {
  assignmentId: string;
  reason: string;
  correctionStartAt: string;
  correctionEndAt: string;
  actorId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<{ success: boolean; newSubmissionId: string; revisionNumber: number }> {
  // 1. Authorization Guard (SEC03)
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN: Evaluator is not authorized to return sources for correction");
  }

  if (!params.reason || params.reason.trim().length === 0) {
    throw new Error("REASON_REQUIRED: A specific reason is required to return a submission for correction");
  }

  const cStart = new Date(params.correctionStartAt);
  const cEnd = new Date(params.correctionEndAt);
  if (isNaN(cStart.getTime()) || isNaN(cEnd.getTime()) || cStart >= cEnd) {
    throw new Error("INVALID_CORRECTION_WINDOW: Correction window start must precede end");
  }

  // 2. Fetch Assignment
  const { data: assignment, error: aErr } = await supabaseAdmin
    .from("evaluator_assignments")
    .select(`
      id, institution_id, cycle_id, project_id, component_id, policy_version_id,
      rubric_version_id, roster_version_id, evaluation_status, appointment_status,
      submissions:evaluation_submissions(
        id, revision_number, status, raw_score, rubric_maximum, normalized_component_contribution,
        general_comments, project_code_snapshot, project_title_snapshot,
        evaluator_name_snapshot, evaluator_email_snapshot
      )
    `)
    .eq("id", params.assignmentId)
    .single();

  if (aErr || !assignment) {
    throw new Error("ASSIGNMENT_NOT_FOUND: Assignment not found");
  }

  if (params.actorContext?.institutionId && assignment.institution_id !== params.actorContext.institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot return assignment from another institution");
  }

  // 3. Concurrency / Duplicate active draft check (CON02, COR09)
  const existingDraft = (assignment.submissions || []).find((s: any) => s.status === "DRAFT");
  if (existingDraft) {
    throw new Error("CORRECTION_REVISION_EXISTS: An active correction draft already exists for this assignment");
  }

  // 4. Find latest SUBMITTED revision (Revision 1 remains strictly immutable)
  const submittedSubs = (assignment.submissions || [])
    .filter((s: any) => s.status === "SUBMITTED")
    .sort((a: any, b: any) => (b.revision_number || 0) - (a.revision_number || 0));

  if (submittedSubs.length === 0) {
    throw new Error("SUBMISSION_NOT_FOUND: Cannot return an unsubmitted assignment for correction");
  }

  const latestSubmitted = submittedSubs[0];
  const nextRevisionNumber = (latestSubmitted.revision_number || 1) + 1;

  // 5. Update Assignment Status to RETURNED with correction window
  const { error: eaUpErr } = await supabaseAdmin
    .from("evaluator_assignments")
    .update({
      evaluation_status: "RETURNED",
      correction_start_at: cStart.toISOString(),
      correction_end_at: cEnd.toISOString(),
      correction_reason: params.reason.trim(),
      correction_requested_by: params.actorId,
      correction_requested_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq("id", assignment.id);

  if (eaUpErr) throw new Error(`ASSIGNMENT_UPDATE_FAILED: ${eaUpErr.message}`);

  // 6. Create Revision 2 DRAFT in evaluation_submissions (Section 22, 25, COR03)
  const { data: newSub, error: nsErr } = await supabaseAdmin
    .from("evaluation_submissions")
    .insert({
      assignment_id: assignment.id,
      revision_number: nextRevisionNumber,
      policy_version_id: assignment.policy_version_id,
      component_id: assignment.component_id,
      rubric_version_id: assignment.rubric_version_id,
      roster_version_id: assignment.roster_version_id,
      project_code_snapshot: latestSubmitted.project_code_snapshot,
      project_title_snapshot: latestSubmitted.project_title_snapshot,
      evaluator_name_snapshot: latestSubmitted.evaluator_name_snapshot,
      evaluator_email_snapshot: latestSubmitted.evaluator_email_snapshot,
      status: "DRAFT",
      general_comments: latestSubmitted.general_comments,
      previous_submission_id: latestSubmitted.id,
      correction_reason: params.reason.trim()
    })
    .select()
    .single();

  if (nsErr || !newSub) {
    throw new Error(`CORRECTION_REVISION_CREATE_FAILED: ${nsErr?.message || "Failed to create draft revision"}`);
  }

  // 7. Clone existing attendance and scores to provide pre-populated draft
  const { data: prevStudents } = await supabaseAdmin
    .from("evaluation_submission_students")
    .select("roster_member_id, student_id, student_email, student_name, attendance_status, remarks")
    .eq("submission_id", latestSubmitted.id);

  if (prevStudents && prevStudents.length > 0) {
    const studentClones = prevStudents.map((st: any) => ({
      submission_id: newSub.id,
      roster_member_id: st.roster_member_id,
      student_id: st.student_id,
      student_email: st.student_email,
      student_name: st.student_name,
      attendance_status: st.attendance_status,
      remarks: st.remarks
    }));
    await supabaseAdmin.from("evaluation_submission_students").insert(studentClones);
  }

  const { data: prevScores } = await supabaseAdmin
    .from("evaluation_scores")
    .select("criterion_id, roster_member_id, score, comment")
    .eq("submission_id", latestSubmitted.id);

  if (prevScores && prevScores.length > 0) {
    const scoreClones = prevScores.map((sc: any) => ({
      submission_id: newSub.id,
      criterion_id: sc.criterion_id,
      roster_member_id: sc.roster_member_id,
      score: sc.score,
      comment: sc.comment
    }));
    await supabaseAdmin.from("evaluation_scores").insert(scoreClones);
  }

  // 8. Record in evaluation_correction_history (COR08)
  await supabaseAdmin.from("evaluation_correction_history").insert({
    assignment_id: assignment.id,
    original_submission_id: latestSubmitted.id,
    correction_submission_id: newSub.id,
    requested_by: params.actorId,
    reason: params.reason.trim(),
    correction_start_at: cStart.toISOString(),
    correction_end_at: cEnd.toISOString()
  });

  await recordAuditEvent({
    actorId: params.actorId,
    action: "SOURCE_RETURNED_FOR_CORRECTION",
    targetId: assignment.id,
    details: {
      originalSubmissionId: latestSubmitted.id,
      newSubmissionId: newSub.id,
      revisionNumber: nextRevisionNumber,
      reason: params.reason
    }
  });

  return {
    success: true,
    newSubmissionId: newSub.id,
    revisionNumber: nextRevisionNumber
  };
}

// ====================================================================
// SECTION 4: RESULT FINALIZATION
// ====================================================================

export interface FinalizationReadinessResult {
  isReady: boolean;
  status: "READY" | "BLOCKED" | "CORRECTION_PENDING" | "FINALIZED" | "WITHHELD";
  blockingReasons: string[];
  resultVersionId: string | null;
  resultVersionNumber: number | null;
  existingFinalizationId: string | null;
}

export async function getResultFinalizationReadiness(
  projectOrResultVersionId: string,
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string }
): Promise<FinalizationReadinessResult> {
  const blockingReasons: string[] = [];

  // Fetch target or latest E3 result version
  let latestRV: any = null;
  const { data: rvById } = await supabaseAdmin
    .from("evaluation_result_versions")
    .select(`
      id, project_id, version_number, status, source_fingerprint, policy_version_id,
      finalization:evaluation_result_finalizations(id, finalization_version, decision_status, is_current)
    `)
    .eq("id", projectOrResultVersionId)
    .maybeSingle();

  if (rvById) {
    latestRV = rvById;
  } else {
    const { data: rvByProj } = await supabaseAdmin
      .from("evaluation_result_versions")
      .select(`
        id, project_id, version_number, status, source_fingerprint,
        finalization:evaluation_result_finalizations(id, finalization_version, decision_status, is_current)
      `)
      .eq("project_id", projectOrResultVersionId)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    latestRV = rvByProj;
  }

  if (!latestRV) {
    return {
      isReady: false,
      status: "BLOCKED",
      blockingReasons: ["RESULT_NOT_COMPOSED: No provisional result exists for this project"],
      resultVersionId: null,
      resultVersionNumber: null,
      existingFinalizationId: null
    };
  }

  const targetProjectId = latestRV.project_id;

  // Check if current finalization already exists
  const activeFinalization = (latestRV.finalization as any[] || []).find((f: any) => f.is_current);
  if (activeFinalization) {
    return {
      isReady: false,
      status: "FINALIZED",
      blockingReasons: ["RESULT_ALREADY_FINALIZED: This result version has already been finalized"],
      resultVersionId: latestRV.id,
      resultVersionNumber: latestRV.version_number,
      existingFinalizationId: activeFinalization.id
    };
  }

  // 1. Check for Pending Corrections (FIN03)
  const { data: pendingEa } = await supabaseAdmin
    .from("evaluator_assignments")
    .select("id, evaluation_status")
    .eq("project_id", targetProjectId)
    .in("evaluation_status", ["RETURNED", "DRAFT"]);

  if (pendingEa && pendingEa.length > 0) {
    blockingReasons.push("CORRECTION_PENDING: One or more evaluation assignments have a pending correction");
  }

  // 2. Check for Withheld Cases (WH01)
  const { data: withheldCases } = await supabaseAdmin
    .from("evaluation_moderation_cases")
    .select("id, resolution_type")
    .eq("result_version_id", latestRV.id)
    .eq("resolution_type", "WITHHOLD_RESULT");

  if (withheldCases && withheldCases.length > 0) {
    blockingReasons.push("RESULT_WITHHELD: Result has been withheld via moderation decision");
  }

  // 3. Check for Unresolved Review-Required Moderation Cases (FIN02)
  const { data: openCases } = await supabaseAdmin
    .from("evaluation_moderation_cases")
    .select("id, case_type, severity")
    .eq("result_version_id", latestRV.id)
    .in("status", ["OPEN", "UNDER_REVIEW"])
    .eq("severity", "REVIEW_REQUIRED");

  if (openCases && openCases.length > 0) {
    blockingReasons.push(`UNRESOLVED_MODERATION_CASE: Project has ${openCases.length} open review-required moderation case(s)`);
  }

  // 4. Stale fingerprint check (FIN04)
  const readiness = await getProjectResultReadiness(targetProjectId, actorContext, { policyVersionId: latestRV.policy_version_id });
  if (readiness.status !== "READY_FOR_REVIEW" && readiness.status !== "PROVISIONAL") {
    blockingReasons.push(`RESULT_NOT_READY: Result composition prerequisites not ready (${readiness.status})`);
  }

  const isReady = blockingReasons.length === 0;

  return {
    isReady,
    status: isReady ? "READY" : (blockingReasons.some(r => r.startsWith("CORRECTION_PENDING")) ? "CORRECTION_PENDING" : (blockingReasons.some(r => r.startsWith("RESULT_WITHHELD")) ? "WITHHELD" : "BLOCKED")),
    blockingReasons,
    resultVersionId: latestRV.id,
    resultVersionNumber: latestRV.version_number,
    existingFinalizationId: null
  };
}

export async function finalizeProjectResult(params: {
  projectId: string;
  resultVersionId: string;
  finalizationReason?: string;
  studentOverrides?: Record<string, "WITHHELD" | "FINALIZED">;
  actorId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<{ success: boolean; finalizationId: string; versionNumber: number }> {
  // Authorization Guard (SEC04)
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN: Evaluator is not authorized to finalize results");
  }

  // 1. Fetch exact Result Version
  const { data: rv, error: rvErr } = await supabaseAdmin
    .from("evaluation_result_versions")
    .select(`
      id, project_id, institution_id, cycle_id, version_number, status, maximum_marks, raw_total,
      students:evaluation_result_students(
        id, roster_member_id, student_id, result_status, raw_total, rounded_total, normalized_percentage
      )
    `)
    .eq("id", params.resultVersionId)
    .single();

  if (rvErr || !rv) {
    throw new Error("RESULT_VERSION_NOT_FOUND: Result version not found");
  }

  if (params.actorContext?.institutionId && rv.institution_id !== params.actorContext.institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot finalize result of another institution");
  }

  // 2. Stale Result Protection (Section 74, FIN04, CON05)
  const { data: latestRV } = await supabaseAdmin
    .from("evaluation_result_versions")
    .select("id, version_number")
    .eq("project_id", params.projectId)
    .order("version_number", { ascending: false })
    .limit(1)
    .single();

  if (latestRV && latestRV.id !== params.resultVersionId) {
    throw new Error("RESULT_VERSION_STALE: A newer result version exists for this project");
  }

  // 3. Idempotency Check (FIN10, CON03)
  const { data: existingFinalization } = await supabaseAdmin
    .from("evaluation_result_finalizations")
    .select("id, finalization_version, decision_status")
    .eq("result_version_id", rv.id)
    .maybeSingle();

  if (existingFinalization) {
    return {
      success: true,
      finalizationId: existingFinalization.id,
      versionNumber: existingFinalization.finalization_version
    };
  }

  // 4. Check Readiness (Unresolved moderation cases, pending corrections)
  const readiness = await getResultFinalizationReadiness(params.projectId, params.actorContext);
  if (!readiness.isReady) {
    const reason = readiness.blockingReasons[0] || "RESULT_NOT_READY_FOR_FINALIZATION";
    throw new Error(`${reason}: Finalization is blocked`);
  }

  // 5. Resolve Next Finalization Version
  const { data: prevFinalizations } = await supabaseAdmin
    .from("evaluation_result_finalizations")
    .select("finalization_version")
    .eq("project_id", params.projectId)
    .order("finalization_version", { ascending: false })
    .limit(1);

  const nextFinVersion = (prevFinalizations && prevFinalizations.length > 0)
    ? (prevFinalizations[0].finalization_version + 1)
    : 1;

  // 6. Insert Finalization Record
  const { data: fin, error: finErr } = await supabaseAdmin
    .from("evaluation_result_finalizations")
    .insert({
      institution_id: rv.institution_id,
      cycle_id: rv.cycle_id,
      project_id: rv.project_id,
      result_version_id: rv.id,
      finalization_version: nextFinVersion,
      decision_status: "FINALIZED",
      finalized_by: params.actorId,
      finalization_reason: params.finalizationReason || null,
      is_current: true
    })
    .select()
    .single();

  if (finErr || !fin) {
    throw new Error(`FINALIZATION_FAILED: ${finErr?.message || "Failed to finalize"}`);
  }

  // 7. Mark Older Finalizations as Superseded (Section 36, 37)
  await supabaseAdmin
    .from("evaluation_result_finalizations")
    .update({
      is_current: false,
      superseded_by_id: fin.id,
      superseded_at: new Date().toISOString()
    })
    .eq("project_id", params.projectId)
    .neq("id", fin.id);

  // 8. Insert Per-Student Official Finalization Records (Section 10, FIN06, FIN08, FIN09)
  const studentInserts = (rv.students || []).map((st: any) => {
    let officialStatus: "FINALIZED" | "ABSENT" | "WITHHELD" | "INCOMPLETE" = "FINALIZED";
    let officialTotal: number | null = st.rounded_total !== null ? Number(st.rounded_total) : null;
    let officialPct: number | null = st.normalized_percentage !== null ? Number(st.normalized_percentage) : null;

    if (st.result_status === "ABSENT") {
      officialStatus = "ABSENT";
      officialTotal = null;
      officialPct = null;
    } else if (st.result_status === "WITHHELD" || params.studentOverrides?.[st.roster_member_id] === "WITHHELD") {
      officialStatus = "WITHHELD";
      officialTotal = null;
      officialPct = null;
    } else if (st.result_status === "INCOMPLETE") {
      officialStatus = "INCOMPLETE";
      officialTotal = null;
      officialPct = null;
    }

    return {
      finalization_id: fin.id,
      result_student_id: st.id,
      roster_member_id: st.roster_member_id,
      student_id: st.student_id,
      official_status: officialStatus,
      official_total: officialTotal,
      official_percentage: officialPct,
      remarks: st.result_status !== "CALCULATED" ? st.result_status : null
    };
  });

  if (studentInserts.length > 0) {
    await supabaseAdmin.from("evaluation_result_finalization_students").insert(studentInserts);
  }

  await recordAuditEvent({
    actorId: params.actorId,
    action: "RESULT_FINALIZED",
    targetId: fin.id,
    details: { projectId: params.projectId, resultVersionId: rv.id, finalizationVersion: nextFinVersion }
  });

  return {
    success: true,
    finalizationId: fin.id,
    versionNumber: nextFinVersion
  };
}

// ====================================================================
// SECTION 5: CONTROLLED INSTITUTIONAL PUBLICATION (INSIDE AMS ONLY)
// ====================================================================

export async function publishFinalizedResult(params: {
  finalizationId: string;
  publicationNote?: string;
  actorId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<{ success: boolean; publicationId: string; versionNumber: number }> {
  // Authorization Guard (SEC05)
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN: Evaluator is not authorized to publish results");
  }

  // 1. Fetch Finalization
  const { data: fin, error: fErr } = await supabaseAdmin
    .from("evaluation_result_finalizations")
    .select("id, project_id, institution_id, cycle_id, result_version_id, is_current")
    .eq("id", params.finalizationId)
    .single();

  if (fErr || !fin) {
    throw new Error("FINALIZATION_NOT_FOUND: Finalization record not found");
  }

  if (params.actorContext?.institutionId && fin.institution_id !== params.actorContext.institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot publish result of another institution");
  }

  if (!fin.is_current) {
    throw new Error("FINALIZATION_SUPERSEDED: Cannot publish a superseded finalization version");
  }

  // 2. Check for Pending Corrections (PUB01, CON06)
  const { data: pendingEa } = await supabaseAdmin
    .from("evaluator_assignments")
    .select("id")
    .eq("project_id", fin.project_id)
    .in("evaluation_status", ["RETURNED", "DRAFT"]);

  if (pendingEa && pendingEa.length > 0) {
    throw new Error("CORRECTION_PENDING: Cannot publish result while an evaluation correction is pending");
  }

  // 3. Idempotency Check (PUB04, CON04)
  const { data: existingPub } = await supabaseAdmin
    .from("evaluation_result_publications")
    .select("id, publication_version, status")
    .eq("finalization_id", fin.id)
    .eq("status", "PUBLISHED")
    .maybeSingle();

  if (existingPub) {
    return {
      success: true,
      publicationId: existingPub.id,
      versionNumber: existingPub.publication_version
    };
  }

  // 4. Resolve Next Publication Version
  const { data: prevPubs } = await supabaseAdmin
    .from("evaluation_result_publications")
    .select("publication_version")
    .eq("project_id", fin.project_id)
    .order("publication_version", { ascending: false })
    .limit(1);

  const nextPubVersion = (prevPubs && prevPubs.length > 0)
    ? (prevPubs[0].publication_version + 1)
    : 1;

  // 5. Mark older publications as superseded
  await supabaseAdmin
    .from("evaluation_result_publications")
    .update({ is_current: false, status: "SUPERSEDED" })
    .eq("project_id", fin.project_id)
    .eq("is_current", true);

  // 6. Insert Publication Record
  const { data: pub, error: pErr } = await supabaseAdmin
    .from("evaluation_result_publications")
    .insert({
      institution_id: fin.institution_id,
      cycle_id: fin.cycle_id,
      project_id: fin.project_id,
      finalization_id: fin.id,
      publication_version: nextPubVersion,
      status: "PUBLISHED",
      published_by: params.actorId,
      publication_note: params.publicationNote || null,
      is_current: true
    })
    .select()
    .single();

  if (pErr || !pub) {
    throw new Error(`PUBLICATION_FAILED: ${pErr?.message || "Failed to publish"}`);
  }

  await recordAuditEvent({
    actorId: params.actorId,
    action: "RESULT_INSTITUTIONALLY_PUBLISHED",
    targetId: pub.id,
    details: { projectId: fin.project_id, finalizationId: fin.id, publicationVersion: nextPubVersion }
  });

  // AUTO13: Notify students of official result publication (never leaks marks)
  try {
    const { notifyResultReleased } = await import("./notifications/automatic-academic-notifications");
    const { data: proj } = await supabaseAdmin
      .from("academic_project_assignments")
      .select("id, project_id_code, team_id, teams(team_members(user_id)), academic_period_id")
      .eq("id", fin.project_id)
      .maybeSingle();

    if (proj) {
      const studentEmails = (proj.teams?.team_members || []).map((m: any) => m.user_id).filter(Boolean);
      await notifyResultReleased({
        projectId: fin.project_id,
        projectCode: proj.project_id_code || fin.project_id,
        studentEmails,
        isPublished: true,
        cycleId: proj.academic_period_id
      });
    }
  } catch (err: any) {
    console.warn("[publishFinalizedResult] Result notification warning:", err.message);
  }

  return {
    success: true,
    publicationId: pub.id,
    versionNumber: nextPubVersion
  };
}

export async function withdrawPublication(params: {
  publicationId: string;
  reason: string;
  actorId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<void> {
  if (!params.reason || params.reason.trim().length === 0) {
    throw new Error("WITHDRAWAL_REASON_REQUIRED: A specific reason is required to withdraw a publication");
  }

  const { data: pub, error: pErr } = await supabaseAdmin
    .from("evaluation_result_publications")
    .select("id, institution_id, status")
    .eq("id", params.publicationId)
    .single();

  if (pErr || !pub) {
    throw new Error("PUBLICATION_NOT_FOUND: Publication record not found");
  }

  if (params.actorContext?.institutionId && pub.institution_id !== params.actorContext.institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot withdraw publication of another institution");
  }

  const { error: upErr } = await supabaseAdmin
    .from("evaluation_result_publications")
    .update({
      status: "WITHDRAWN",
      withdrawal_reason: params.reason.trim(),
      withdrawn_by: params.actorId,
      withdrawn_at: new Date().toISOString(),
      is_current: false
    })
    .eq("id", params.publicationId);

  if (upErr) throw new Error(`WITHDRAWAL_FAILED: ${upErr.message}`);

  await recordAuditEvent({
    actorId: params.actorId,
    action: "PUBLICATION_WITHDRAWN",
    targetId: params.publicationId,
    details: { reason: params.reason }
  });
}

// ====================================================================
// SECTION 6: RESULT VERSION COMPARISON
// ====================================================================

export async function compareResultVersions(projectId: string, versionA: number, versionB: number) {
  const { data: versions } = await supabaseAdmin
    .from("evaluation_result_versions")
    .select(`
      id, version_number, maximum_marks, raw_total, normalized_percentage, calculated_at,
      components:evaluation_result_components(component_id, component_type, raw_score, normalized_contribution),
      students:evaluation_result_students(roster_member_id, student_id, result_status, raw_total, rounded_total, normalized_percentage)
    `)
    .eq("project_id", projectId)
    .in("version_number", [versionA, versionB]);

  const vA = (versions || []).find((v: any) => v.version_number === versionA);
  const vB = (versions || []).find((v: any) => v.version_number === versionB);

  return {
    versionA: vA || null,
    versionB: vB || null,
    totalDiff: (vA && vB) ? Number(vB.raw_total || 0) - Number(vA.raw_total || 0) : null
  };
}

export async function getModerationConfigs(institutionId: string, cycleId?: string) {
  let query = supabaseAdmin
    .from("evaluation_moderation_configs")
    .select("*, rules:evaluation_moderation_rules(*)")
    .eq("institution_id", institutionId);

  if (cycleId) {
    query = query.eq("cycle_id", cycleId);
  }

  const { data, error } = await query.order("version_number", { ascending: false });
  if (error) throw new Error(`GET_MODERATION_CONFIGS_FAILED: ${error.message}`);
  return data || [];
}

export async function getModerationCases(filters: {
  institutionId?: string;
  cycleId?: string;
  projectId?: string;
  resultVersionId?: string;
  status?: string;
}) {
  let query = supabaseAdmin
    .from("evaluation_moderation_cases")
    .select("*, rule:evaluation_moderation_rules(*)");

  if (filters.institutionId) query = query.eq("institution_id", filters.institutionId);
  if (filters.cycleId) query = query.eq("cycle_id", filters.cycleId);
  if (filters.projectId) query = query.eq("project_id", filters.projectId);
  if (filters.resultVersionId) query = query.eq("result_version_id", filters.resultVersionId);
  if (filters.status) query = query.eq("status", filters.status);

  const { data, error } = await query.order("opened_at", { ascending: false });
  if (error) throw new Error(`GET_MODERATION_CASES_FAILED: ${error.message}`);
  return data || [];
}

export async function compareResultVersionsById(v1Id: string, v2Id: string) {
  const { data: versions } = await supabaseAdmin
    .from("evaluation_result_versions")
    .select(`
      id, project_id, version_number, maximum_marks, raw_total, normalized_percentage, calculated_at,
      components:evaluation_result_components(component_id, component_type, raw_score, normalized_contribution),
      students:evaluation_result_students(roster_member_id, student_id, result_status, raw_total, rounded_total, normalized_percentage)
    `)
    .in("id", [v1Id, v2Id]);

  const vA = (versions || []).find((v: any) => v.id === v1Id);
  const vB = (versions || []).find((v: any) => v.id === v2Id);

  return {
    versionA: vA || null,
    versionB: vB || null,
    totalDiff: (vA && vB) ? Number(vB.raw_total || 0) - Number(vA.raw_total || 0) : null
  };
}
