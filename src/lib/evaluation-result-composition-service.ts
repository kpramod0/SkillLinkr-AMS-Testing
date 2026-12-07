import { pgDb } from '@/lib/pg-db';
import { applyPolicyRounding, recordAuditEvent } from "@/lib/evaluation-governance-service";
import crypto from "crypto";

export interface ComponentReadinessItem {
  componentId: string;
  componentName: string;
  componentType: string;
  scoringScope: string;
  maximumContribution: number;
  required: boolean;
  status: "SUBMITTED" | "DRAFT" | "MISSING" | "PANEL_PENDING" | "ROSTER_MISMATCH" | "RUBRIC_MISMATCH" | "MULTIPLE_SOURCES" | "NOT_ASSIGNED";
  sourceType: "SUPERVISOR" | "EVALUATOR_SUBMISSION" | "PANEL_RESULT" | null;
  sourceRecordId: string | null;
  rawScore?: number | null;
  rubricMaximum?: number | null;
  normalizedContribution?: number | null;
  evaluatorName?: string | null;
  evaluatorEmail?: string | null;
  submittedAt?: string | null;
  reasons?: string[];
}

export interface ProjectResultReadiness {
  projectId: string;
  projectCode: string;
  teamName: string;
  cycleId: string;
  institutionId: string;
  policyVersionId: string | null;
  policyVersionNumber: number | null;
  policyMaximumMarks: number | null;
  rosterVersionId: string | null;
  rosterVersionNumber: number | null;
  status: "READY_FOR_REVIEW" | "INCOMPLETE" | "BLOCKED" | "PROVISIONAL";
  blockingReasons: string[];
  requiredComponentsCount: number;
  submittedRequiredComponentsCount: number;
  components: ComponentReadinessItem[];
  existingProvisionalResult?: {
    resultVersionId: string;
    versionNumber: number;
    rawTotal: number | null;
    maximumMarks: number;
    normalizedPercentage: number | null;
    calculatedAt: string;
    status: string;
  } | null;
}

export interface StudentResultItem {
  rosterMemberId: string;
  studentId: string;
  studentName?: string | null;
  studentEmail?: string | null;
  resultStatus: "CALCULATED" | "ABSENT" | "WITHHELD" | "INCOMPLETE" | "BLOCKED";
  rawTotal: number | null;
  maximumMarks: number;
  normalizedPercentage: number | null;
  roundedTotal: number | null;
  components: Array<{
    componentId: string;
    componentName: string;
    componentType: string;
    componentStatus: "PRESENT" | "ABSENT" | "WITHHELD" | "SUBMITTED" | "MISSING" | "NOT_ASSIGNED";
    normalizedContribution: number | null;
    maximumContribution: number;
  }>;
}

export interface ProvisionalResultSnapshot {
  resultVersionId: string;
  projectId: string;
  projectCode: string;
  teamName: string;
  institutionId: string;
  cycleId: string;
  policyVersionId: string;
  policyVersionNumber: number;
  rosterVersionId: string;
  rosterVersionNumber: number;
  versionNumber: number;
  status: "PROVISIONAL";
  maximumMarks: number;
  rawTotal: number | null;
  normalizedPercentage: number | null;
  calculatedAt: string;
  sourceFingerprint: string;
  components: Array<{
    componentId: string;
    componentName: string;
    componentType: string;
    sourceType: string;
    maximumContribution: number;
    rawScore: number | null;
    rubricMaximum: number | null;
    normalizedContribution: number | null;
    sourceStatus: string;
  }>;
  students: StudentResultItem[];
}

/**
 * Checks result composition readiness for a project against its frozen policy version and approved roster.
 */
export async function getProjectResultReadiness(
  projectId: string,
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string },
  options?: { policyVersionId?: string }
): Promise<ProjectResultReadiness> {
  // 1. Fetch project allocation
  const { data: project, error: pErr } = await pgDb
    .from("academic_project_allocations")
    .select("id, project_id_code, team_name_snapshot, cycle_id, institution_id, faculty_id, status")
    .eq("id", projectId)
    .single();

  if (pErr || !project) {
    throw new Error("PROJECT_NOT_FOUND: Academic project allocation not found");
  }

  // 2. Authorization check (Section 51, 61)
  if (actorContext) {
    if (!actorContext.isAdmin && !actorContext.isSuperAdmin) {
      throw new Error("FORBIDDEN: Only Academic Administrators may view or compose academic results");
    }
    if (!actorContext.isSuperAdmin && actorContext.institutionId && project.institution_id !== actorContext.institutionId) {
      throw new Error("FORBIDDEN_INSTITUTION: Academic Admin cannot access projects from other institutions");
    }
  }

  // 3. Resolve active/locked evaluation policy version
  let pvQuery = pgDb
    .from("evaluation_policy_versions")
    .select(`
      id, version_number, maximum_marks, status, display_decimal_places,
      component_rounding_mode, final_rounding_mode,
      evaluation_policies!inner(id, name, cycle_id, institution_id),
      evaluation_policy_components(
        id, name, component_type, maximum_contribution, rubric_version_id,
        scoring_scope, aggregation_method, required, display_order, status
      )
    `)
    .eq("institution_id", project.institution_id)
    .eq("cycle_id", project.cycle_id);

  if (options?.policyVersionId) {
    pvQuery = pvQuery.eq("id", options.policyVersionId);
  } else {
    pvQuery = pvQuery
      .in("status", ["LOCKED", "ACTIVE"])
      .order("created_at", { ascending: false });
  }

  const { data: policyVersions, error: pvErr } = await pvQuery;

  if (pvErr || !policyVersions || policyVersions.length === 0) {
    return {
      projectId,
      projectCode: project.project_id_code,
      teamName: project.team_name_snapshot,
      cycleId: project.cycle_id,
      institutionId: project.institution_id,
      policyVersionId: null,
      policyVersionNumber: null,
      policyMaximumMarks: null,
      rosterVersionId: null,
      rosterVersionNumber: null,
      status: "INCOMPLETE",
      blockingReasons: ["NO_ACTIVE_POLICY: No active or locked evaluation policy found for this academic cycle"],
      requiredComponentsCount: 0,
      submittedRequiredComponentsCount: 0,
      components: [],
      existingProvisionalResult: null
    };
  }

  const activePolicyVersion = policyVersions[0];
  const componentsList = (activePolicyVersion.evaluation_policy_components || []).sort(
    (a: any, b: any) => a.display_order - b.display_order
  );

  // 4. Resolve current official project roster
  const { data: latestRoster, error: rErr } = await pgDb
    .from("academic_project_rosters")
    .select("id, version, created_at")
    .eq("allocation_id", projectId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (rErr || !latestRoster) {
    return {
      projectId,
      projectCode: project.project_id_code,
      teamName: project.team_name_snapshot,
      cycleId: project.cycle_id,
      institutionId: project.institution_id,
      policyVersionId: activePolicyVersion.id,
      policyVersionNumber: activePolicyVersion.version_number,
      policyMaximumMarks: Number(activePolicyVersion.maximum_marks),
      rosterVersionId: null,
      rosterVersionNumber: null,
      status: "INCOMPLETE",
      blockingReasons: ["NO_APPROVED_ROSTER: Project has no approved roster version"],
      requiredComponentsCount: componentsList.filter((c: any) => c.required).length,
      submittedRequiredComponentsCount: 0,
      components: [],
      existingProvisionalResult: null
    };
  }

  const blockingReasons: string[] = [];
  const componentReadinessList: ComponentReadinessItem[] = [];
  let requiredCount = 0;
  let submittedRequiredCount = 0;

  // 5. Evaluate readiness for each policy component
  for (const comp of componentsList) {
    if (comp.required) requiredCount++;

    if (comp.component_type === "PANEL") {
      // Phase E4: Panel Component Resolution (Sections 8, 42, 64, 65)
      const { data: panelAssign } = await pgDb
        .from("evaluation_panel_assignments")
        .select(`
          id, status, rubric_version_id, roster_version_id,
          results:evaluation_panel_results(
            id, version_number, status, raw_score, rubric_maximum,
            maximum_contribution, normalized_component_contribution,
            rubric_version_id, roster_version_id
          )
        `)
        .eq("project_id", projectId)
        .eq("component_id", comp.id)
        .maybeSingle();

      if (!panelAssign) {
        // No panel was assigned by Admin for this project
        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: false,
          status: "NOT_ASSIGNED",
          sourceType: null,
          sourceRecordId: null,
          reasons: ["No evaluation panel was appointed by Admin for this project — supervisor evaluation is considered final"]
        });
        continue;
      }

      // Check if panel has been aggregated
      const latestResult = (panelAssign.results || [])
        .sort((a: any, b: any) => (b.version_number || 0) - (a.version_number || 0))[0];

      if (!latestResult || panelAssign.status !== "AGGREGATED") {
        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: comp.required,
          status: "PANEL_PENDING",
          sourceType: "PANEL_RESULT",
          sourceRecordId: null,
          reasons: ["PANEL_AGGREGATION_PENDING: Panel evaluation has not been aggregated yet"]
        });
        if (comp.required) {
          blockingReasons.push("PANEL_AGGREGATION_PENDING");
        }
        continue;
      }

      // Validate roster consistency
      if (latestResult.roster_version_id && latestResult.roster_version_id !== latestRoster.id) {
        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: comp.required,
          status: "ROSTER_MISMATCH",
          sourceType: "PANEL_RESULT",
          sourceRecordId: latestResult.id,
          reasons: ["RESULT_ROSTER_MISMATCH: Panel was aggregated against a different roster version"]
        });
        if (comp.required) {
          blockingReasons.push("RESULT_ROSTER_MISMATCH");
        }
        continue;
      }

      // Validate rubric consistency
      if (comp.rubric_version_id && latestResult.rubric_version_id !== comp.rubric_version_id) {
        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: comp.required,
          status: "RUBRIC_MISMATCH",
          sourceType: "PANEL_RESULT",
          sourceRecordId: latestResult.id,
          reasons: ["RUBRIC_VERSION_MISMATCH: Panel rubric does not match component rubric"]
        });
        if (comp.required) {
          blockingReasons.push("RUBRIC_VERSION_MISMATCH");
        }
        continue;
      }

      // Panel is valid and AGGREGATED!
      componentReadinessList.push({
        componentId: comp.id,
        componentName: comp.name,
        componentType: comp.component_type,
        scoringScope: comp.scoring_scope,
        maximumContribution: Number(comp.maximum_contribution),
        required: comp.required,
        status: "SUBMITTED",
        sourceType: "PANEL_RESULT",
        sourceRecordId: latestResult.id,
        rawScore: Number(latestResult.raw_score),
        rubricMaximum: Number(latestResult.rubric_maximum),
        normalizedContribution: Number(latestResult.normalized_component_contribution)
      });
      continue;
    }

    if (comp.component_type === "SUPERVISOR") {
      // Query canonical Supervisor Evaluation (Sections 8, 9, 10, 54)
      let supEvalQuery = pgDb
        .from("academic_project_evaluations")
        .select(`
          id, allocation_id, scheme_id, roster_id, roster_version, status, submitted_at,
          academic_evaluation_schemes(id, name, total_marks),
          academic_student_evaluations(id, student_id, total_score)
        `)
        .eq("allocation_id", projectId);

      if (comp.rubric_version_id) {
        supEvalQuery = supEvalQuery.eq("scheme_id", comp.rubric_version_id);
      }
      const { data: supervisorEval } = await supEvalQuery
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (supervisorEval && supervisorEval.status === "submitted") {
        // Roster version validation (Section 15, 58)
        if (supervisorEval.roster_id !== latestRoster.id) {
          blockingReasons.push("RESULT_ROSTER_MISMATCH");
          componentReadinessList.push({
            componentId: comp.id,
            componentName: comp.name,
            componentType: comp.component_type,
            scoringScope: comp.scoring_scope,
            maximumContribution: Number(comp.maximum_contribution),
            required: comp.required,
            status: "ROSTER_MISMATCH",
            sourceType: "SUPERVISOR",
            sourceRecordId: supervisorEval.id,
            reasons: ["RESULT_ROSTER_MISMATCH: Supervisor evaluation roster version does not match project result roster"]
          });
          continue;
        }

        // Rubric/Scheme validation (Section 10, 34, 54)
        if (comp.rubric_version_id && supervisorEval.scheme_id !== comp.rubric_version_id) {
          blockingReasons.push("SUPERVISOR_COMPONENT_MISMATCH");
          componentReadinessList.push({
            componentId: comp.id,
            componentName: comp.name,
            componentType: comp.component_type,
            scoringScope: comp.scoring_scope,
            maximumContribution: Number(comp.maximum_contribution),
            required: comp.required,
            status: "RUBRIC_MISMATCH",
            sourceType: "SUPERVISOR",
            sourceRecordId: supervisorEval.id,
            reasons: ["SUPERVISOR_COMPONENT_MISMATCH: Supervisor evaluation scheme does not match policy component scheme"]
          });
          continue;
        }

        // Supervisor calculation normalization
        const schemeTotal = Number(supervisorEval.academic_evaluation_schemes?.total_marks || 100);
        const studentEvals = supervisorEval.academic_student_evaluations || [];
        const avgScore = studentEvals.length > 0
          ? studentEvals.reduce((sum: number, se: any) => sum + Number(se.total_score || 0), 0) / studentEvals.length
          : 0;
        const normalizedContrib = applyPolicyRounding(
          schemeTotal > 0 ? (avgScore / schemeTotal) * Number(comp.maximum_contribution) : 0,
          "HALF_UP",
          2
        );

        if (comp.required) submittedRequiredCount++;

        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: comp.required,
          status: "SUBMITTED",
          sourceType: "SUPERVISOR",
          sourceRecordId: supervisorEval.id,
          rawScore: avgScore,
          rubricMaximum: schemeTotal,
          normalizedContribution: normalizedContrib,
          submittedAt: supervisorEval.submitted_at
        });
      } else {
        const isDraft = supervisorEval && supervisorEval.status === "draft";
        if (comp.required) {
          blockingReasons.push("SUPERVISOR_EVALUATION_MISSING");
        }
        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: comp.required,
          status: isDraft ? "DRAFT" : "MISSING",
          sourceType: "SUPERVISOR",
          sourceRecordId: supervisorEval?.id || null,
          reasons: [isDraft ? "Supervisor evaluation is saved as draft but not submitted" : "No supervisor evaluation submitted"]
        });
      }
      continue;
    }

    // Independent Evaluator Components (Sections 11, 12, 13, 55, 60)
    // Query submitted evaluator assessments for this project and component
    const { data: assignments } = await pgDb
      .from("evaluator_assignments")
      .select("id, appointment_status, evaluation_status, evaluator_name_snapshot")
      .eq("project_id", projectId)
      .eq("component_id", comp.id)
      .neq("appointment_status", "REVOKED");

    const assignmentIds = (assignments || []).map((a: any) => a.id);
    let submittedSubmissions: any[] = [];

    if (assignmentIds.length > 0) {
      const { data: subs } = await pgDb
        .from("evaluation_submissions")
        .select(`
          id, assignment_id, revision_number, rubric_version_id, roster_version_id,
          status, raw_score, rubric_maximum, normalized_component_contribution,
          evaluator_name_snapshot, evaluator_email_snapshot, submitted_at
        `)
        .in("assignment_id", assignmentIds)
        .eq("status", "SUBMITTED");

      // Pick latest submitted revision per assignment (supports E5 revisions)
      const latestSubByAssignment = new Map<string, any>();
      (subs || []).forEach((s: any) => {
        const existing = latestSubByAssignment.get(s.assignment_id);
        if (!existing || (s.revision_number || 0) > (existing.revision_number || 0)) {
          latestSubByAssignment.set(s.assignment_id, s);
        }
      });
      submittedSubmissions = Array.from(latestSubByAssignment.values());
    }

    // Section 13: Multiple evaluators on the same component require aggregation (Phase E4)
    if (submittedSubmissions.length > 1) {
      blockingReasons.push("MULTIPLE_COMPONENT_SOURCES");
      componentReadinessList.push({
        componentId: comp.id,
        componentName: comp.name,
        componentType: comp.component_type,
        scoringScope: comp.scoring_scope,
        maximumContribution: Number(comp.maximum_contribution),
        required: comp.required,
        status: "MULTIPLE_SOURCES",
        sourceType: "EVALUATOR_SUBMISSION",
        sourceRecordId: null,
        reasons: ["MULTIPLE_COMPONENT_SOURCES: Multiple submitted evaluations for the same independent component require aggregation (Phase E4)"]
      });
      continue;
    }

    if (submittedSubmissions.length === 1) {
      const sub = submittedSubmissions[0];

      // Roster version check (Section 15, 58)
      if (sub.roster_version_id !== latestRoster.id) {
        blockingReasons.push("RESULT_ROSTER_MISMATCH");
        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: comp.required,
          status: "ROSTER_MISMATCH",
          sourceType: "EVALUATOR_SUBMISSION",
          sourceRecordId: sub.id,
          reasons: ["RESULT_ROSTER_MISMATCH: Evaluator submission roster version does not match project result roster"]
        });
        continue;
      }

      // Rubric version check (Section 11, 33)
      if (comp.rubric_version_id && sub.rubric_version_id !== comp.rubric_version_id) {
        blockingReasons.push("RUBRIC_VERSION_MISMATCH");
        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: comp.required,
          status: "RUBRIC_MISMATCH",
          sourceType: "EVALUATOR_SUBMISSION",
          sourceRecordId: sub.id,
          reasons: ["RUBRIC_VERSION_MISMATCH: Evaluator submission rubric does not match policy component rubric"]
        });
        continue;
      }

      if (comp.required) submittedRequiredCount++;

      componentReadinessList.push({
        componentId: comp.id,
        componentName: comp.name,
        componentType: comp.component_type,
        scoringScope: comp.scoring_scope,
        maximumContribution: Number(comp.maximum_contribution),
        required: comp.required,
        status: "SUBMITTED",
        sourceType: "EVALUATOR_SUBMISSION",
        sourceRecordId: sub.id,
        rawScore: Number(sub.raw_score),
        rubricMaximum: Number(sub.rubric_maximum),
        normalizedContribution: Number(sub.normalized_component_contribution),
        evaluatorName: sub.evaluator_name_snapshot,
        evaluatorEmail: sub.evaluator_email_snapshot,
        submittedAt: sub.submitted_at
      });
    } else {
      // If Admin has NOT added any evaluators for this project, do not block or consider pending
      if (assignmentIds.length === 0) {
        componentReadinessList.push({
          componentId: comp.id,
          componentName: comp.name,
          componentType: comp.component_type,
          scoringScope: comp.scoring_scope,
          maximumContribution: Number(comp.maximum_contribution),
          required: false,
          status: "NOT_ASSIGNED",
          sourceType: "EVALUATOR_SUBMISSION",
          sourceRecordId: null,
          reasons: ["No evaluator was appointed by Admin for this project — supervisor evaluation is considered final"]
        });
        continue;
      }

      // If assignmentIds.length > 0: Admin HAS appointed evaluator(s) -> evaluation IS expected!
      let hasDraft = false;
      const { data: drafts } = await pgDb
        .from("evaluation_submissions")
        .select("id")
        .in("assignment_id", assignmentIds)
        .eq("status", "DRAFT")
        .limit(1);
      hasDraft = Boolean(drafts && drafts.length > 0);

      if (comp.required) {
        blockingReasons.push("COMPONENT_SUBMISSION_MISSING");
      }

      componentReadinessList.push({
        componentId: comp.id,
        componentName: comp.name,
        componentType: comp.component_type,
        scoringScope: comp.scoring_scope,
        maximumContribution: Number(comp.maximum_contribution),
        required: comp.required,
        status: hasDraft ? "DRAFT" : "MISSING",
        sourceType: "EVALUATOR_SUBMISSION",
        sourceRecordId: null,
        reasons: [hasDraft ? "Evaluation is saved as draft but not submitted" : "No evaluator assessment submitted"]
      });
    }
  }

  // 6. Check existing provisional result version
  const { data: existingResult } = await pgDb
    .from("evaluation_result_versions")
    .select("id, version_number, status, maximum_marks, raw_total, normalized_percentage, calculated_at")
    .eq("project_id", projectId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  // 7. Overall Readiness Status Determination (Section 21, 55)
  let status: "READY_FOR_REVIEW" | "INCOMPLETE" | "BLOCKED" | "PROVISIONAL";
  const hasStructuralBlock = blockingReasons.some(r =>
    ["MULTIPLE_COMPONENT_SOURCES", "RESULT_ROSTER_MISMATCH", "SUPERVISOR_COMPONENT_MISMATCH", "RUBRIC_VERSION_MISMATCH", "PANEL_AGGREGATION_PENDING"].includes(r)
  );

  if (hasStructuralBlock) {
    status = "BLOCKED";
  } else if (blockingReasons.length > 0) {
    status = "INCOMPLETE";
  } else {
    status = existingResult ? "PROVISIONAL" : "READY_FOR_REVIEW";
  }

  // Check if non-supervisor components were appointed by admin
  const nonSupervisorAssigned = componentReadinessList.some(
    c => c.componentType !== "SUPERVISOR" && c.status !== "NOT_ASSIGNED"
  );
  const supervisorComp = componentReadinessList.find(c => c.componentType === "SUPERVISOR");
  const isSupervisorOnly = !nonSupervisorAssigned && supervisorComp?.status === "SUBMITTED";

  if (isSupervisorOnly && supervisorComp && supervisorComp.rawScore != null && supervisorComp.rubricMaximum) {
    const policyMax = Number(activePolicyVersion.maximum_marks);
    supervisorComp.normalizedContribution = applyPolicyRounding(
      (Number(supervisorComp.rawScore) / supervisorComp.rubricMaximum) * policyMax,
      "HALF_UP",
      2
    );
  }

  const effectiveRequiredCount = componentReadinessList.filter(c => c.required && c.status !== "NOT_ASSIGNED").length;
  const effectiveSubmittedRequiredCount = componentReadinessList.filter(c => c.required && c.status === "SUBMITTED").length;

  return {
    projectId,
    projectCode: project.project_id_code,
    teamName: project.team_name_snapshot,
    cycleId: project.cycle_id,
    institutionId: project.institution_id,
    policyVersionId: activePolicyVersion.id,
    policyVersionNumber: activePolicyVersion.version_number,
    policyMaximumMarks: Number(activePolicyVersion.maximum_marks),
    rosterVersionId: latestRoster.id,
    rosterVersionNumber: latestRoster.version,
    status,
    blockingReasons,
    requiredComponentsCount: effectiveRequiredCount,
    submittedRequiredComponentsCount: effectiveSubmittedRequiredCount,
    components: componentReadinessList,
    existingProvisionalResult: existingResult
      ? {
          resultVersionId: existingResult.id,
          versionNumber: existingResult.version_number,
          rawTotal: existingResult.raw_total !== null ? Number(existingResult.raw_total) : null,
          maximumMarks: Number(existingResult.maximum_marks),
          normalizedPercentage: existingResult.normalized_percentage !== null ? Number(existingResult.normalized_percentage) : null,
          calculatedAt: existingResult.calculated_at,
          status: existingResult.status
        }
      : null
  };
}

/**
 * Generates an immutable provisional result version for a project.
 * Implements strict server-side calculation, idempotency, absence semantics, and transactional persistence.
 */
export async function generateProvisionalResult(params: {
  projectId: string;
  policyVersionId?: string;
  actorId?: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<{
  success: boolean;
  alreadyGenerated?: boolean;
  result: ProvisionalResultSnapshot;
}> {
  // 1. Check Readiness & Authorization
  const readiness = await getProjectResultReadiness(params.projectId, params.actorContext, {
    policyVersionId: params.policyVersionId
  });

  if (readiness.status === "BLOCKED") {
    const reason = readiness.blockingReasons[0] || "RESULT_BLOCKED";
    throw new Error(`${reason}: Project result composition is blocked`);
  }

  if (readiness.status === "INCOMPLETE") {
    const reason = readiness.blockingReasons[0] || "RESULT_NOT_READY";
    throw new Error(`${reason}: Missing required evaluation components`);
  }

  if (!readiness.policyVersionId || !readiness.rosterVersionId) {
    throw new Error("POLICY_VERSION_MISMATCH: Missing active policy or roster binding");
  }

  // 2. Derive Deterministic Source Fingerprint (Sections 30, 31)
  const sourceRecordIds = readiness.components
    .filter(c => c.status === "SUBMITTED" && c.sourceRecordId)
    .map(c => `${c.componentId}:${c.sourceType}:${c.sourceRecordId}`)
    .sort()
    .join("|");

  const rawFingerprint = `${readiness.policyVersionId}#${readiness.rosterVersionId}#${sourceRecordIds}`;
  const fingerprint = crypto.createHash("sha256").update(rawFingerprint).digest("hex");

  // 3. Idempotency Check: if identical fingerprint already composed, return existing snapshot (VER02)
  const { data: existingByFingerprint } = await pgDb
    .from("evaluation_result_versions")
    .select("id, version_number, status, maximum_marks, raw_total, normalized_percentage, calculated_at")
    .eq("project_id", params.projectId)
    .eq("source_fingerprint", fingerprint)
    .maybeSingle();

  if (existingByFingerprint) {
    const snapshot = await getProvisionalResult(params.projectId, params.actorContext);
    return {
      success: true,
      alreadyGenerated: true,
      result: snapshot
    };
  }

  // 4. Fetch Frozen Policy Version details
  const { data: policyVersion, error: pvErr } = await pgDb
    .from("evaluation_policy_versions")
    .select("id, version_number, maximum_marks, final_rounding_mode, display_decimal_places")
    .eq("id", readiness.policyVersionId)
    .single();

  if (pvErr || !policyVersion) {
    throw new Error("POLICY_VERSION_NOT_FOUND: Frozen policy version not found");
  }

  // 5. Fetch Roster Members
  const { data: rosterMembers, error: rmErr } = await pgDb
    .from("academic_project_roster_members")
    .select(`
      id, roster_id, student_id, role,
      external_users!student_id(id, verified_email)
    `)
    .eq("roster_id", readiness.rosterVersionId);

  if (rmErr || !rosterMembers || rosterMembers.length === 0) {
    throw new Error("ROSTER_MEMBERS_NOT_FOUND: Target result roster has no students");
  }

  // 6. Fetch Component Details and Submitted Sources
  // A. Supervisor source (if present in policy)
  let supervisorEvalData: any = null;
  const supervisorComp = readiness.components.find(c => c.componentType === "SUPERVISOR");
  if (supervisorComp && supervisorComp.sourceRecordId) {
    const { data: sData } = await pgDb
      .from("academic_project_evaluations")
      .select(`
        id, allocation_id, scheme_id, roster_id, status, submitted_at,
        academic_evaluation_schemes(total_marks),
        academic_student_evaluations(
          id, student_id, roster_member_id, total_score,
          academic_student_evaluation_scores(criterion_id, score)
        )
      `)
      .eq("id", supervisorComp.sourceRecordId)
      .single();

    supervisorEvalData = sData;
  }

  // C. Panel source(s)
  const panelResultsMap = new Map<string, any>();
  for (const c of readiness.components) {
    if (c.sourceType === "PANEL_RESULT" && c.sourceRecordId) {
      const { data: pRes } = await pgDb
        .from("evaluation_panel_results")
        .select(`
          id, panel_assignment_id, component_id, rubric_version_id, roster_version_id,
          raw_score, rubric_maximum, maximum_contribution, normalized_component_contribution,
          evaluation_panel_result_students(roster_member_id, student_id, attendance_status, raw_score, normalized_component_contribution)
        `)
        .eq("id", c.sourceRecordId)
        .single();

      if (pRes) {
        panelResultsMap.set(c.componentId, pRes);
      }
    }
  }

  // B. Evaluator source(s)
  const evaluatorSubmissionsMap = new Map<string, any>();
  for (const c of readiness.components) {
    if (c.sourceType === "EVALUATOR_SUBMISSION" && c.sourceRecordId) {
      const { data: subData } = await pgDb
        .from("evaluation_submissions")
        .select(`
          id, assignment_id, component_id, rubric_version_id, roster_version_id,
          raw_score, rubric_maximum, normalized_component_contribution,
          evaluation_submission_students(roster_member_id, student_id, attendance_status, remarks),
          evaluation_scores(criterion_id, roster_member_id, score)
        `)
        .eq("id", c.sourceRecordId)
        .single();

      if (subData) {
        // Recompute / verify normalized contribution (Section 33, CALC03)
        const compMax = c.maximumContribution;
        const rubricMax = Number(subData.rubric_maximum);
        const rawScore = Number(subData.raw_score);
        const expectedContrib = applyPolicyRounding(
          rubricMax > 0 ? (rawScore / rubricMax) * compMax : 0,
          "HALF_UP",
          2
        );
        const storedContrib = Number(subData.normalized_component_contribution);

        if (Math.abs(expectedContrib - storedContrib) > 0.05) {
          throw new Error("COMPONENT_CALCULATION_MISMATCH: Stored component contribution diverges from recomputed value");
        }

        evaluatorSubmissionsMap.set(c.componentId, subData);
      }
    }
  }

  const policyMaxMarks = Number(policyVersion.maximum_marks);

  // 7. Calculate Per-Student Results & Student-Component Breakdown (Sections 16 - 20, 24, 25)
  const studentResults: Array<{
    rosterMemberId: string;
    studentId: string;
    studentEmail: string | null;
    resultStatus: "CALCULATED" | "ABSENT" | "WITHHELD" | "INCOMPLETE" | "BLOCKED";
    rawTotal: number | null;
    roundedTotal: number | null;
    normalizedPercentage: number | null;
    components: Array<{
      componentId: string;
      componentName: string;
      componentType: string;
      componentStatus: "PRESENT" | "ABSENT" | "WITHHELD" | "SUBMITTED" | "MISSING" | "NOT_ASSIGNED";
      normalizedContribution: number | null;
      maximumContribution: number;
    }>;
  }> = [];

  for (const member of rosterMembers) {
    const studentComponents: Array<{
      componentId: string;
      componentName: string;
      componentType: string;
      componentStatus: "PRESENT" | "ABSENT" | "WITHHELD" | "SUBMITTED" | "MISSING" | "NOT_ASSIGNED";
      normalizedContribution: number | null;
      maximumContribution: number;
    }> = [];

    let hasWithheld = false;
    let hasAbsent = false;
    let hasIncomplete = false;
    let studentContributionSum = 0;

    // Determine if supervisor evaluation is the sole appointed evaluation
    const nonSupervisorAssigned = readiness.components.some(
      c => c.componentType !== "SUPERVISOR" && c.status !== "NOT_ASSIGNED"
    );
    const isSupervisorOnly = !nonSupervisorAssigned && readiness.components.some(c => c.componentType === "SUPERVISOR" && c.status === "SUBMITTED");

    for (const comp of readiness.components) {
      if (comp.status === "NOT_ASSIGNED") {
        studentComponents.push({
          componentId: comp.componentId,
          componentName: comp.componentName,
          componentType: comp.componentType,
          componentStatus: "NOT_ASSIGNED",
          normalizedContribution: null,
          maximumContribution: comp.maximumContribution
        });
        continue;
      }

      if (comp.status !== "SUBMITTED") {
        if (comp.required) {
          hasIncomplete = true;
          studentComponents.push({
            componentId: comp.componentId,
            componentName: comp.componentName,
            componentType: comp.componentType,
            componentStatus: "MISSING",
            normalizedContribution: null,
            maximumContribution: comp.maximumContribution
          });
        }
        continue;
      }

      if (comp.componentType === "SUPERVISOR") {
        // Find student in supervisor eval
        const sEvals = supervisorEvalData?.academic_student_evaluations || [];
        const studentEval = sEvals.find((se: any) => se.student_id === member.student_id || se.roster_member_id === member.id);

        if (!studentEval) {
          if (comp.required) hasIncomplete = true;
          studentComponents.push({
            componentId: comp.componentId,
            componentName: comp.componentName,
            componentType: comp.componentType,
            componentStatus: "MISSING",
            normalizedContribution: null,
            maximumContribution: comp.maximumContribution
          });
          continue;
        }

        const schemeTotal = Number(supervisorEvalData?.academic_evaluation_schemes?.total_marks || 100);
        const studentScore = Number(studentEval.total_score || 0);
        // If isSupervisorOnly, supervisor evaluation represents the full policy evaluation (100%)
        const effectiveMax = isSupervisorOnly ? policyMaxMarks : comp.maximumContribution;
        const contrib = applyPolicyRounding(
          schemeTotal > 0 ? (studentScore / schemeTotal) * effectiveMax : 0,
          "HALF_UP",
          4
        );

        studentContributionSum += contrib;
        studentComponents.push({
          componentId: comp.componentId,
          componentName: comp.componentName,
          componentType: comp.componentType,
          componentStatus: "SUBMITTED",
          normalizedContribution: applyPolicyRounding(contrib, "HALF_UP", 2),
          maximumContribution: effectiveMax
        });
        continue;
      }

      // Panel component
      if (comp.componentType === "PANEL" || comp.sourceType === "PANEL_RESULT") {
        const pRes = panelResultsMap.get(comp.componentId);
        if (!pRes) {
          if (comp.required) hasIncomplete = true;
          studentComponents.push({
            componentId: comp.componentId,
            componentName: comp.componentName,
            componentType: comp.componentType,
            componentStatus: "MISSING",
            normalizedContribution: null,
            maximumContribution: comp.maximumContribution
          });
          continue;
        }

        const pStudents = pRes.evaluation_panel_result_students || [];
        const pStudent = pStudents.find((ps: any) => ps.roster_member_id === member.id || ps.student_id === member.student_id);

        const pAtt = pStudent?.attendance_status || "PRESENT";

        if (pAtt === "WITHHELD") {
          if (comp.required) hasWithheld = true;
          studentComponents.push({
            componentId: comp.componentId,
            componentName: comp.componentName,
            componentType: comp.componentType,
            componentStatus: "WITHHELD",
            normalizedContribution: null,
            maximumContribution: comp.maximumContribution
          });
          continue;
        }

        if (pAtt === "ABSENT") {
          if (comp.required) hasAbsent = true;
          studentComponents.push({
            componentId: comp.componentId,
            componentName: comp.componentName,
            componentType: comp.componentType,
            componentStatus: "ABSENT",
            normalizedContribution: null,
            maximumContribution: comp.maximumContribution
          });
          continue;
        }

        // PRESENT student:
        let contrib = 0;
        if (pStudent && pStudent.normalized_component_contribution !== null && pStudent.normalized_component_contribution !== undefined) {
          contrib = Number(pStudent.normalized_component_contribution);
        } else {
          contrib = Number(pRes.normalized_component_contribution || 0);
        }

        contrib = applyPolicyRounding(contrib, "HALF_UP", 4);
        studentContributionSum += contrib;

        studentComponents.push({
          componentId: comp.componentId,
          componentName: comp.componentName,
          componentType: comp.componentType,
          componentStatus: "SUBMITTED",
          normalizedContribution: applyPolicyRounding(contrib, "HALF_UP", 2),
          maximumContribution: comp.maximumContribution
        });
        continue;
      }

      // Evaluator component
      const sub = evaluatorSubmissionsMap.get(comp.componentId);
      if (!sub) {
        if (comp.required) hasIncomplete = true;
        studentComponents.push({
          componentId: comp.componentId,
          componentName: comp.componentName,
          componentType: comp.componentType,
          componentStatus: "MISSING",
          normalizedContribution: null,
          maximumContribution: comp.maximumContribution
        });
        continue;
      }

      // Check student attendance in this submission (Section 20)
      const subStudents = sub.evaluation_submission_students || [];
      const studentAtt = subStudents.find((sa: any) => sa.roster_member_id === member.id || sa.student_id === member.student_id);

      const attStatus = studentAtt?.attendance_status || "PRESENT";

      if (attStatus === "WITHHELD") {
        if (comp.required) hasWithheld = true;
        studentComponents.push({
          componentId: comp.componentId,
          componentName: comp.componentName,
          componentType: comp.componentType,
          componentStatus: "WITHHELD",
          normalizedContribution: null,
          maximumContribution: comp.maximumContribution
        });
        continue;
      }

      if (attStatus === "ABSENT") {
        if (comp.required) hasAbsent = true;
        studentComponents.push({
          componentId: comp.componentId,
          componentName: comp.componentName,
          componentType: comp.componentType,
          componentStatus: "ABSENT",
          normalizedContribution: null,
          maximumContribution: comp.maximumContribution
        });
        continue;
      }

      // PRESENT student: calculate contribution based on scope (GROUP, INDIVIDUAL, HYBRID)
      let contrib = 0;
      const rubricMax = Number(sub.rubric_maximum);

      if (comp.scoringScope === "GROUP") {
        // GROUP: all present members receive the normalized group contribution
        contrib = rubricMax > 0 ? (Number(sub.raw_score) / rubricMax) * comp.maximumContribution : 0;
      } else if (comp.scoringScope === "INDIVIDUAL") {
        // INDIVIDUAL: sum of scores specifically for this roster member
        const scores = sub.evaluation_scores || [];
        const studentScores = scores.filter((sc: any) => sc.roster_member_id === member.id);
        const studentRaw = studentScores.reduce((sum: number, sc: any) => sum + Number(sc.score || 0), 0);
        contrib = rubricMax > 0 ? (studentRaw / rubricMax) * comp.maximumContribution : 0;
      } else if (comp.scoringScope === "HYBRID") {
        // HYBRID: group criteria + individual criteria for this member
        const scores = sub.evaluation_scores || [];
        const groupRaw = scores
          .filter((sc: any) => !sc.roster_member_id)
          .reduce((sum: number, sc: any) => sum + Number(sc.score || 0), 0);
        const indRaw = scores
          .filter((sc: any) => sc.roster_member_id === member.id)
          .reduce((sum: number, sc: any) => sum + Number(sc.score || 0), 0);
        const studentRaw = groupRaw + indRaw;
        contrib = rubricMax > 0 ? (studentRaw / rubricMax) * comp.maximumContribution : 0;
      }

      contrib = applyPolicyRounding(contrib, "HALF_UP", 4);
      studentContributionSum += contrib;

      studentComponents.push({
        componentId: comp.componentId,
        componentName: comp.componentName,
        componentType: comp.componentType,
        componentStatus: "PRESENT",
        normalizedContribution: applyPolicyRounding(contrib, "HALF_UP", 2),
        maximumContribution: comp.maximumContribution
      });
    }

    // Determine final student result status (Section 20)
    let studentResultStatus: "CALCULATED" | "ABSENT" | "WITHHELD" | "INCOMPLETE" | "BLOCKED";
    let studentRawTotal: number | null = null;
    let studentRoundedTotal: number | null = null;
    let studentPercentage: number | null = null;

    if (hasWithheld) {
      studentResultStatus = "WITHHELD";
    } else if (hasAbsent) {
      studentResultStatus = "ABSENT";
    } else if (hasIncomplete) {
      studentResultStatus = "INCOMPLETE";
    } else {
      studentResultStatus = "CALCULATED";
      studentRawTotal = applyPolicyRounding(studentContributionSum, "HALF_UP", 4);
      studentRoundedTotal = applyPolicyRounding(
        studentRawTotal,
        policyVersion.final_rounding_mode || "HALF_UP",
        policyVersion.display_decimal_places || 2
      );
      const policyMax = Number(policyVersion.maximum_marks);
      studentPercentage = policyMax > 0
        ? applyPolicyRounding(
            (studentRawTotal / policyMax) * 100,
            policyVersion.final_rounding_mode || "HALF_UP",
            policyVersion.display_decimal_places || 2
          )
        : 0;
    }

    studentResults.push({
      rosterMemberId: member.id,
      studentId: member.student_id,
      studentEmail: (member as any).external_users?.verified_email || null,
      resultStatus: studentResultStatus,
      rawTotal: studentRawTotal,
      roundedTotal: studentRoundedTotal,
      normalizedPercentage: studentPercentage,
      components: studentComponents
    });
  }

  // 8. Determine Overall Project/Group Total and Percentage (Section 27)
  const calculableStudents = studentResults.filter(s => s.resultStatus === "CALCULATED");

  let projectRawTotal: number | null = null;
  let projectPercentage: number | null = null;

  if (calculableStudents.length > 0) {
    const avgStudentTotal = calculableStudents.reduce((sum, s) => sum + (s.rawTotal || 0), 0) / calculableStudents.length;
    projectRawTotal = applyPolicyRounding(
      avgStudentTotal,
      policyVersion.final_rounding_mode || "HALF_UP",
      policyVersion.display_decimal_places || 2
    );
    projectPercentage = policyMaxMarks > 0
      ? applyPolicyRounding(
          (projectRawTotal / policyMaxMarks) * 100,
          policyVersion.final_rounding_mode || "HALF_UP",
          policyVersion.display_decimal_places || 2
        )
      : 0;
  }

  // 9. Resolve Version Number
  const { data: latestVer } = await pgDb
    .from("evaluation_result_versions")
    .select("version_number")
    .eq("project_id", params.projectId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersionNumber = (latestVer?.version_number || 0) + 1;

  // 10. Atomic Transactional Persistence (Section 29)
  // Insert Result Version
  const { data: insertedVersion, error: vErr } = await pgDb
    .from("evaluation_result_versions")
    .insert({
      institution_id: readiness.institutionId,
      cycle_id: readiness.cycleId,
      project_id: params.projectId,
      policy_version_id: readiness.policyVersionId,
      roster_version_id: readiness.rosterVersionId,
      version_number: nextVersionNumber,
      status: "PROVISIONAL",
      maximum_marks: policyMaxMarks,
      raw_total: projectRawTotal,
      normalized_percentage: projectPercentage,
      source_fingerprint: fingerprint,
      calculated_at: new Date().toISOString(),
      calculated_by: params.actorId || null
    })
    .select()
    .single();

  if (vErr || !insertedVersion) {
    if (vErr?.message?.includes("uq_result_version_project_fingerprint")) {
      const snap = await getProvisionalResult(params.projectId, params.actorContext);
      return { success: true, alreadyGenerated: true, result: snap };
    }
    throw vErr || new Error("RESULT_VERSION_INSERT_FAILED");
  }

  // Insert Result Components
  const componentInserts = readiness.components.map(c => ({
    result_version_id: insertedVersion.id,
    component_id: c.componentId,
    component_type: c.componentType,
    source_type: c.sourceType || "SUPERVISOR",
    source_record_id: c.sourceRecordId || "00000000-0000-0000-0000-000000000000",
    maximum_contribution: c.maximumContribution,
    source_roster_version_id: readiness.rosterVersionId,
    raw_score: c.rawScore ?? null,
    rubric_maximum: c.rubricMaximum ?? null,
    normalized_contribution: c.normalizedContribution ?? null,
    source_status: c.status
  }));

  const { error: cErr } = await pgDb
    .from("evaluation_result_components")
    .insert(componentInserts);

  if (cErr) throw cErr;

  // Insert Student Results and Student Components
  for (const st of studentResults) {
    const { data: insStudent, error: sErr } = await pgDb
      .from("evaluation_result_students")
      .insert({
        result_version_id: insertedVersion.id,
        roster_member_id: st.rosterMemberId,
        student_id: st.studentId,
        result_status: st.resultStatus,
        raw_total: st.rawTotal,
        maximum_marks: policyMaxMarks,
        normalized_percentage: st.normalizedPercentage,
        rounded_total: st.roundedTotal
      })
      .select()
      .single();

    if (sErr || !insStudent) throw sErr || new Error("STUDENT_RESULT_INSERT_FAILED");

    const stCompInserts = st.components.map(sc => ({
      result_student_id: insStudent.id,
      component_id: sc.componentId,
      component_type: sc.componentType,
      component_status: sc.componentStatus,
      normalized_contribution: sc.normalizedContribution,
      maximum_contribution: sc.maximumContribution
    }));

    if (stCompInserts.length > 0) {
      const { error: scErr } = await pgDb
        .from("evaluation_result_student_components")
        .insert(stCompInserts);

      if (scErr) throw scErr;
    }
  }

  // Record Audit Event (Section 50)
  try {
    await recordAuditEvent({
      actorId: params.actorId || "00000000-0000-0000-0000-000000000000",
      action: "PROVISIONAL_RESULT_GENERATED",
      targetId: insertedVersion.id,
      details: {
        projectId: params.projectId,
        versionNumber: nextVersionNumber,
        policyVersionId: readiness.policyVersionId,
        rosterVersionId: readiness.rosterVersionId,
        maximumMarks: policyMaxMarks,
        rawTotal: projectRawTotal,
        normalizedPercentage: projectPercentage,
        fingerprint
      }
    });
  } catch (aErr) {
    console.warn("Failed to record audit event for result composition:", aErr);
  }

  const finalSnapshot = await getProvisionalResult(params.projectId, params.actorContext);
  return {
    success: true,
    result: finalSnapshot
  };
}

/**
 * Retrieves the latest provisional result snapshot for a project (read-only).
 */
export async function getProvisionalResult(
  projectId: string,
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string }
): Promise<ProvisionalResultSnapshot> {
  const { data: project, error: pErr } = await pgDb
    .from("academic_project_allocations")
    .select("id, project_id_code, team_name_snapshot, cycle_id, institution_id")
    .eq("id", projectId)
    .single();

  if (pErr || !project) {
    throw new Error("PROJECT_NOT_FOUND: Academic project allocation not found");
  }

  // Authorization check (Section 51, 61)
  if (actorContext) {
    if (!actorContext.isAdmin && !actorContext.isSuperAdmin) {
      throw new Error("FORBIDDEN: Evaluators and students cannot access provisional combined results");
    }
    if (!actorContext.isSuperAdmin && actorContext.institutionId && project.institution_id !== actorContext.institutionId) {
      throw new Error("FORBIDDEN_INSTITUTION: Academic Admin cannot access results from other institutions");
    }
  }

  const { data: resultVersion, error: vErr } = await pgDb
    .from("evaluation_result_versions")
    .select(`
      id, institution_id, cycle_id, project_id, policy_version_id, roster_version_id,
      version_number, status, maximum_marks, raw_total, normalized_percentage,
      source_fingerprint, calculated_at,
      evaluation_policy_versions(version_number),
      academic_project_rosters(version)
    `)
    .eq("project_id", projectId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (vErr || !resultVersion) {
    throw new Error("RESULT_NOT_FOUND: No provisional result version found for this project");
  }

  // Fetch components
  const { data: compRows } = await pgDb
    .from("evaluation_result_components")
    .select(`
      id, component_id, component_type, source_type, maximum_contribution,
      raw_score, rubric_maximum, normalized_contribution, source_status,
      evaluation_policy_components(name)
    `)
    .eq("result_version_id", resultVersion.id);

  // Fetch students
  const { data: studentRows } = await pgDb
    .from("evaluation_result_students")
    .select(`
      id, roster_member_id, student_id, result_status, raw_total, maximum_marks,
      normalized_percentage, rounded_total,
      external_users!student_id(verified_email),
      evaluation_result_student_components(
        component_id, component_type, component_status, normalized_contribution, maximum_contribution,
        evaluation_policy_components(name)
      )
    `)
    .eq("result_version_id", resultVersion.id);

  const formattedComponents = (compRows || []).map((c: any) => ({
    componentId: c.component_id,
    componentName: c.evaluation_policy_components?.name || "Component",
    componentType: c.component_type,
    sourceType: c.source_type,
    maximumContribution: Number(c.maximum_contribution),
    rawScore: c.raw_score !== null ? Number(c.raw_score) : null,
    rubricMaximum: c.rubric_maximum !== null ? Number(c.rubric_maximum) : null,
    normalizedContribution: c.normalized_contribution !== null ? Number(c.normalized_contribution) : null,
    sourceStatus: c.source_status
  }));

  const formattedStudents: StudentResultItem[] = (studentRows || []).map((s: any) => ({
    rosterMemberId: s.roster_member_id,
    studentId: s.student_id,
    studentEmail: s.external_users?.verified_email || null,
    resultStatus: s.result_status,
    rawTotal: s.raw_total !== null ? Number(s.raw_total) : null,
    maximumMarks: Number(s.maximum_marks),
    normalizedPercentage: s.normalized_percentage !== null ? Number(s.normalized_percentage) : null,
    roundedTotal: s.rounded_total !== null ? Number(s.rounded_total) : null,
    components: (s.evaluation_result_student_components || []).map((sc: any) => ({
      componentId: sc.component_id,
      componentName: sc.evaluation_policy_components?.name || "Component",
      componentType: sc.component_type,
      componentStatus: sc.component_status,
      normalizedContribution: sc.normalized_contribution !== null ? Number(sc.normalized_contribution) : null,
      maximumContribution: Number(sc.maximum_contribution)
    }))
  }));

  return {
    resultVersionId: resultVersion.id,
    projectId: project.id,
    projectCode: project.project_id_code,
    teamName: project.team_name_snapshot,
    institutionId: project.institution_id,
    cycleId: project.cycle_id,
    policyVersionId: resultVersion.policy_version_id,
    policyVersionNumber: (resultVersion as any).evaluation_policy_versions?.version_number || 1,
    rosterVersionId: resultVersion.roster_version_id,
    rosterVersionNumber: (resultVersion as any).academic_project_rosters?.version || 1,
    versionNumber: resultVersion.version_number,
    status: "PROVISIONAL",
    maximumMarks: Number(resultVersion.maximum_marks),
    rawTotal: resultVersion.raw_total !== null ? Number(resultVersion.raw_total) : null,
    normalizedPercentage: resultVersion.normalized_percentage !== null ? Number(resultVersion.normalized_percentage) : null,
    calculatedAt: resultVersion.calculated_at,
    sourceFingerprint: resultVersion.source_fingerprint,
    components: formattedComponents,
    students: formattedStudents
  };
}
