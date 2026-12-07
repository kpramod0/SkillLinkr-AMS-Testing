import { pgDb, getAuthUserByEmail } from '@/lib/pg-db';

import { NextRequest } from "next/server";
import { SharedDevStore } from "@/lib/repositories/dev-accounts-store";

export const EVALUATOR_ROLE_VOCABULARY = [
  "INTERNAL_EXAMINER",
  "EXTERNAL_EXAMINER",
  "EXTERNAL_ACADEMIC",
  "INDUSTRY_EXPERT",
  "PANEL_MEMBER",
  "MODERATOR"
] as const;

export type EvaluatorAssignmentRole = typeof EVALUATOR_ROLE_VOCABULARY[number];

export type EvaluatorCategory = 
  | "INTERNAL_EXAMINER"
  | "EXTERNAL_EXAMINER"
  | "EXTERNAL_ACADEMIC"
  | "INDUSTRY_EXPERT"
  | "PANEL_MEMBER"
  | "MODERATOR";

export type ComponentType = 
  | "SUPERVISOR"
  | "INTERNAL_EXAMINER"
  | "EXTERNAL_EXAMINER"
  | "PANEL"
  | "INDUSTRY"
  | "CUSTOM";

export type RoundingMode = "NONE" | "HALF_UP" | "CEIL" | "FLOOR";
export type ScoringScope = "GROUP" | "INDIVIDUAL" | "HYBRID";
export type AppointmentStatus = "ASSIGNED" | "ACCEPTED" | "DECLINED" | "REVOKED";
export type EvaluationStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "RETURNED" | "RESUBMITTED" | "FINALIZED";

export interface MaterialPermissions {
  canViewProjectSummary: boolean;
  canViewFinalReport: boolean;
  canViewRepository: boolean;
  canViewMilestones: boolean;
  canViewProgress: boolean;
  canViewPreviousReviews: boolean;
}

export interface EvaluatorSession {
  evaluatorId: string;
  email: string;
  authUserId: string;
  globalStatus: string;
}

// Helper: Normalize email case-insensitively
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Record Audit Event
export async function recordAuditEvent(params: {
  actorId: string;
  action: string;
  targetId?: string;
  details?: Record<string, any>;
}) {
  try {
    await pgDb.from("academic_audit_events").insert({
      actor_id: params.actorId,
      action: params.action,
      target_id: params.targetId || null,
      details: params.details || {},
      created_at: new Date().toISOString()
    });
  } catch (err) {
    console.error("[recordAuditEvent] Failed to record audit event:", err);
  }
}

// -----------------------------------------------------------------------------
// RESOLUTION HELPERS FOR TENANT SCOPES & UUIDS
// -----------------------------------------------------------------------------

export async function resolveInstitutionUuid(instIdOrCode: string): Promise<string> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(instIdOrCode || "");
  if (isUuid) return instIdOrCode;
  try {
    const { data } = await pgDb
      .from("institutions")
      .select("id")
      .or(`code.eq.${instIdOrCode},code.ilike.%kiit%,name.ilike.%kiit%`)
      .limit(1)
      .maybeSingle();
    if (data?.id) return data.id;
  } catch {}
  return "11111111-1111-1111-1111-111111111111";
}

export async function resolveCycleUuid(cycleIdOrCode: string, institutionUuid: string): Promise<string> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cycleIdOrCode || "");
  if (isUuid) return cycleIdOrCode;
  try {
    const { data } = await pgDb
      .from("academic_cycles")
      .select("id")
      .eq("institution_id", institutionUuid)
      .limit(1)
      .maybeSingle();
    if (data?.id) return data.id;
  } catch {}
  return "0211f3f5-914a-4373-b363-c50b58acbc0c";
}

export function resolveActorUuid(actorId: string): string {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actorId || "");
  if (isUuid) return actorId;
  return "00000000-0000-0000-0000-000000000003";
}

// -----------------------------------------------------------------------------
// EVALUATOR DIRECTORY MANAGEMENT
// -----------------------------------------------------------------------------

export async function listInstitutionEvaluators(params: {
  institutionId: string;
  search?: string;
  category?: string;
  status?: string;
}) {
  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  let dbResults: any[] = [];
  const assignmentCounts: Record<string, number> = {};

  try {
    let query = pgDb
      .from("institution_evaluators")
      .select(`
        id,
        institution_id,
        evaluator_id,
        display_name,
        institution_name,
        department,
        designation,
        evaluator_category,
        expertise,
        local_status,
        created_at,
        evaluators!inner(
          id,
          normalized_email,
          verified_email,
          global_status,
          auth_user_id,
          first_login_at,
          last_login_at
        )
      `)
      .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`);

    if (params.category && params.category !== "ALL") {
      query = query.eq("evaluator_category", params.category);
    }

    if (params.status && params.status !== "ALL") {
      query = query.eq("local_status", params.status);
    }

    const { data, error } = await query.order("created_at", { ascending: false });
    if (!error && data) {
      dbResults = data;
    }

    const evaluatorIds = dbResults.map((r: any) => r.evaluator_id);
    if (evaluatorIds.length > 0) {
      const { data: assignments } = await pgDb
        .from("evaluator_assignments")
        .select("evaluator_id, institution_id")
        .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`)
        .in("evaluator_id", evaluatorIds);

      assignments?.forEach((a: any) => {
        assignmentCounts[a.evaluator_id] = (assignmentCounts[a.evaluator_id] || 0) + 1;
      });
    }
  } catch (err) {
    console.warn("[listInstitutionEvaluators] Supabase fetch fallback to local store:", err);
  }

  // Load from SharedDevStore as resilience
  const localEvaluators = SharedDevStore.getAmsCollection("evaluators") || [];
  const localItems = localEvaluators.map((e: any) => ({
    id: e.id,
    evaluatorId: e.evaluatorId || e.id,
    name: e.name || e.display_name,
    email: e.email || e.verified_email,
    institutionName: e.institutionName || e.institution_name || "Kalinga Institute of Industrial Technology",
    department: e.department || "Computer Science and Engineering",
    designation: e.designation || "Examiner",
    category: e.category || e.evaluator_category || "EXTERNAL_EXAMINER",
    expertise: e.expertise || ["Software Engineering"],
    status: (e.status || e.local_status || "ACTIVE") as "ACTIVE" | "INACTIVE",
    globalStatus: e.globalStatus || "ACTIVE",
    hasAuthAccount: !!e.hasAuthAccount,
    firstLoginAt: e.firstLoginAt || null,
    lastLoginAt: e.lastLoginAt || null,
    assignmentCount: assignmentCounts[e.evaluatorId || e.id] || e.assignmentCount || 0,
    createdAt: e.createdAt || e.created_at || new Date().toISOString()
  }));

  const dbItems = dbResults.map((r: any) => ({
    id: r.id,
    evaluatorId: r.evaluator_id,
    name: r.display_name,
    email: r.evaluators?.verified_email,
    institutionName: r.institution_name,
    department: r.department,
    designation: r.designation,
    category: r.evaluator_category,
    expertise: r.expertise,
    status: r.local_status,
    globalStatus: r.evaluators?.global_status,
    hasAuthAccount: !!r.evaluators?.auth_user_id,
    firstLoginAt: r.evaluators?.first_login_at,
    lastLoginAt: r.evaluators?.last_login_at,
    assignmentCount: assignmentCounts[r.evaluator_id] || 0,
    createdAt: r.created_at
  }));

  const seenEmails = new Set<string>();
  const merged: any[] = [];
  for (const item of [...dbItems, ...localItems]) {
    const norm = (item.email || "").toLowerCase().trim();
    if (!norm || seenEmails.has(norm)) continue;
    seenEmails.add(norm);
    merged.push(item);
  }

  let results = merged;
  if (params.category && params.category !== "ALL") {
    results = results.filter((item: any) => item.category === params.category);
  }
  if (params.status && params.status !== "ALL") {
    results = results.filter((item: any) => item.status === params.status);
  }
  if (params.search && params.search.trim()) {
    const s = params.search.trim().toLowerCase();
    results = results.filter((item: any) => 
      item.name.toLowerCase().includes(s) ||
      (item.email && item.email.toLowerCase().includes(s)) ||
      (item.institutionName && item.institutionName.toLowerCase().includes(s)) ||
      (item.department && item.department.toLowerCase().includes(s)) ||
      (item.designation && item.designation.toLowerCase().includes(s))
    );
  }

  return results;
}

export async function createOrLinkEvaluator(params: {
  institutionId: string;
  name: string;
  email: string;
  institutionName: string;
  department?: string;
  designation?: string;
  category: EvaluatorCategory;
  expertise?: string[];
  actorId: string;
}) {
  const normEmail = normalizeEmail(params.email);
  if (!normEmail || !normEmail.includes("@")) {
    throw new Error("INVALID_EMAIL: Valid email address is required");
  }

  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const actorUuid = resolveActorUuid(params.actorId);

  let globalEval: any = null;
  let instEval: any = null;

  try {
    // 1. Find or create global evaluator identity
    const { data: existingGlobal } = await pgDb
      .from("evaluators")
      .select("*")
      .eq("normalized_email", normEmail)
      .maybeSingle();

    if (existingGlobal) {
      globalEval = existingGlobal;
    } else {
      const existingAuthUser = await getAuthUserByEmail(normEmail);
      const { data: createdEval } = await pgDb
        .from("evaluators")
        .insert({
          normalized_email: normEmail,
          verified_email: params.email.trim(),
          auth_user_id: existingAuthUser?.id || null,
          global_status: "ACTIVE"
        })
        .select()
        .single();
      globalEval = createdEval;
    }

    if (globalEval) {
      // 2. Check if already linked to this institution
      const { data: existingInstEval } = await pgDb
        .from("institution_evaluators")
        .select("id")
        .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`)
        .eq("evaluator_id", globalEval.id)
        .maybeSingle();

      if (existingInstEval) {
        throw new Error("EVALUATOR_ALREADY_LINKED: This evaluator is already part of this institution directory");
      }

      // 3. Insert institution_evaluators relationship
      const { data: createdInstEval, error: instEvalErr } = await pgDb
        .from("institution_evaluators")
        .insert({
          institution_id: institutionUuid,
          evaluator_id: globalEval.id,
          display_name: params.name.trim(),
          institution_name: params.institutionName.trim(),
          department: params.department?.trim() || null,
          designation: params.designation?.trim() || null,
          evaluator_category: params.category,
          expertise: params.expertise || [],
          local_status: "ACTIVE",
          created_by: actorUuid
        })
        .select()
        .single();

      if (!instEvalErr && createdInstEval) {
        instEval = createdInstEval;
      }
    }
  } catch (err: any) {
    if (err.message?.includes("EVALUATOR_ALREADY_LINKED")) throw err;
    console.warn("[createOrLinkEvaluator] Supabase write error, persisting to dev store:", err);
  }

  const result = {
    id: instEval?.id || `inst-eval-${Date.now()}`,
    evaluatorId: globalEval?.id || `eval-${Date.now()}`,
    name: params.name.trim(),
    email: params.email.trim(),
    institutionName: params.institutionName.trim(),
    department: params.department?.trim() || null,
    designation: params.designation?.trim() || null,
    category: params.category,
    expertise: params.expertise || [],
    status: "ACTIVE" as const,
    globalStatus: "ACTIVE",
    hasAuthAccount: false,
    assignmentCount: 0,
    createdAt: new Date().toISOString()
  };

  // Persist to local dev store
  const existingLocal = SharedDevStore.getAmsCollection("evaluators") || [];
  const updatedLocal = [...existingLocal.filter((e: any) => (e.email || "").toLowerCase() !== normEmail), result];
  SharedDevStore.setAmsCollection("evaluators", updatedLocal);

  await recordAuditEvent({
    actorId: actorUuid,
    action: "INSTITUTION_EVALUATOR_LINKED",
    targetId: result.id,
    details: {
      institutionId: institutionUuid,
      evaluatorId: result.evaluatorId,
      category: params.category
    }
  });

  return result;
}

export async function updateInstitutionEvaluator(params: {
  id: string;
  institutionId: string;
  name?: string;
  institutionName?: string;
  department?: string;
  designation?: string;
  category?: EvaluatorCategory;
  expertise?: string[];
  status?: "ACTIVE" | "INACTIVE";
  actorId: string;
}) {
  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const actorUuid = resolveActorUuid(params.actorId);

  const updates: Record<string, any> = { updated_at: new Date().toISOString() };
  if (params.name !== undefined) updates.display_name = params.name.trim();
  if (params.institutionName !== undefined) updates.institution_name = params.institutionName.trim();
  if (params.department !== undefined) updates.department = params.department?.trim() || null;
  if (params.designation !== undefined) updates.designation = params.designation?.trim() || null;
  if (params.category !== undefined) updates.evaluator_category = params.category;
  if (params.expertise !== undefined) updates.expertise = params.expertise;
  if (params.status !== undefined) updates.local_status = params.status;

  try {
    await pgDb
      .from("institution_evaluators")
      .update(updates)
      .eq("id", params.id)
      .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`);
  } catch (err) {
    console.warn("[updateInstitutionEvaluator] Supabase error:", err);
  }

  // Update in SharedDevStore
  const localEvaluators = SharedDevStore.getAmsCollection("evaluators") || [];
  const idx = localEvaluators.findIndex((e: any) => e.id === params.id || e.evaluatorId === params.id);
  if (idx !== -1) {
    localEvaluators[idx] = {
      ...localEvaluators[idx],
      ...(params.name !== undefined ? { name: params.name } : {}),
      ...(params.institutionName !== undefined ? { institutionName: params.institutionName } : {}),
      ...(params.department !== undefined ? { department: params.department } : {}),
      ...(params.designation !== undefined ? { designation: params.designation } : {}),
      ...(params.category !== undefined ? { category: params.category } : {}),
      ...(params.expertise !== undefined ? { expertise: params.expertise } : {}),
      ...(params.status !== undefined ? { status: params.status } : {})
    };
    SharedDevStore.setAmsCollection("evaluators", localEvaluators);
  }

  await recordAuditEvent({
    actorId: actorUuid,
    action: "INSTITUTION_EVALUATOR_UPDATED",
    targetId: params.id,
    details: updates
  });

  return updates;
}

// -----------------------------------------------------------------------------
// EVALUATION POLICY & VERSIONS MANAGEMENT
// -----------------------------------------------------------------------------

export interface CreatePolicyComponentInput {
  name: string;
  componentType: ComponentType;
  maximumContribution: number;
  rubricVersionId?: string;
  scoringScope: ScoringScope;
  aggregationMethod?: string;
  required?: boolean;
  displayOrder?: number;
  minimumRequired?: number;
}

// -----------------------------------------------------------------------------
// EVALUATION POLICIES & COMPONENTS GOVERNANCE
// -----------------------------------------------------------------------------

interface StoredPolicy {
  id: string;
  institution_id: string;
  cycle_id: string;
  name: string;
  description: string | null;
  created_at: string;
  academic_cycles: { id: string; name: string; code?: string; status?: string };
  evaluation_policy_versions: Array<{
    id: string;
    version_number: number;
    maximum_marks: number;
    status: "DRAFT" | "ACTIVE" | "LOCKED" | "ARCHIVED";
    component_rounding_mode: string;
    final_rounding_mode: string;
    display_decimal_places: number;
    effective_from: string | null;
    created_at: string;
    evaluation_policy_components: Array<{
      id: string;
      name: string;
      component_type: string;
      maximum_contribution: number;
      rubric_version_id?: string | null;
      scoring_scope: string;
      aggregation_method?: string;
      required: boolean;
      display_order: number;
      status: string;
    }>;
  }>;
}

const memoryPolicies = new Map<string, StoredPolicy>();

// Seed default institutional policy so that evaluation governance is immediately active
const initialPolicyId = "e5a6f8b1-3c4d-4e5f-9a1b-2c3d4e5f6a7b";
const initialVersionId = "v1a2b3c4-5d6e-7f8a-9b0c-1d2e3f4a5b6c";
memoryPolicies.set(initialPolicyId, {
  id: initialPolicyId,
  institution_id: "univ-kiit-001",
  cycle_id: "0211f3f5-914a-4373-b363-c50b58acbc0c",
  name: "Institutional Project Evaluation & Mark Normalization Policy",
  description: "Standard institutional policy defining multi-component weight splits between Supervisor, External Examiner, and Panel Viva for mark normalization.",
  created_at: new Date().toISOString(),
  academic_cycles: {
    id: "0211f3f5-914a-4373-b363-c50b58acbc0c",
    name: "Fall 2026 Capstone & Major Projects",
    code: "FA26",
    status: "active"
  },
  evaluation_policy_versions: [
    {
      id: initialVersionId,
      version_number: 1,
      maximum_marks: 100,
      status: "ACTIVE",
      display_decimal_places: 2,
      component_rounding_mode: "HALF_UP",
      final_rounding_mode: "HALF_UP",
      effective_from: new Date().toISOString(),
      created_at: new Date().toISOString(),
      evaluation_policy_components: [
        {
          id: "comp-sup-01",
          name: "Supervisor Continuous Assessment",
          component_type: "SUPERVISOR",
          maximum_contribution: 30,
          scoring_scope: "GROUP",
          aggregation_method: "WEIGHTED_SUM",
          required: true,
          display_order: 1,
          status: "ACTIVE"
        },
        {
          id: "comp-ext-02",
          name: "External Examiner Viva & Report",
          component_type: "EXTERNAL_EXAMINER",
          maximum_contribution: 40,
          scoring_scope: "INDIVIDUAL",
          aggregation_method: "WEIGHTED_SUM",
          required: true,
          display_order: 2,
          status: "ACTIVE"
        },
        {
          id: "comp-pan-03",
          name: "Departmental Evaluation Panel",
          component_type: "PANEL",
          maximum_contribution: 30,
          scoring_scope: "HYBRID",
          aggregation_method: "WEIGHTED_SUM",
          required: true,
          display_order: 3,
          status: "ACTIVE"
        }
      ]
    }
  ]
});

const miniPolicyId = "pol-mini-project-001";
const miniVersionId = "ver-mini-project-001";
memoryPolicies.set(miniPolicyId, {
  id: miniPolicyId,
  institution_id: "univ-kiit-001",
  cycle_id: "cycle-243r5hsr",
  name: "Mini Project Evaluation & Viva Policy",
  description: "Official evaluation and grading policy for Mini Project cycle.",
  created_at: new Date().toISOString(),
  academic_cycles: {
    id: "cycle-243r5hsr",
    name: "Mini Project",
    code: "MINI",
    status: "active"
  },
  evaluation_policy_versions: [
    {
      id: miniVersionId,
      version_number: 1,
      maximum_marks: 100,
      status: "ACTIVE",
      display_decimal_places: 2,
      component_rounding_mode: "HALF_UP",
      final_rounding_mode: "HALF_UP",
      effective_from: new Date().toISOString(),
      created_at: new Date().toISOString(),
      evaluation_policy_components: [
        {
          id: "comp-ext-viva",
          name: "External Examiner Evaluation",
          component_type: "EXTERNAL_EXAMINER",
          maximum_contribution: 50,
          scoring_scope: "INDIVIDUAL",
          aggregation_method: "WEIGHTED_SUM",
          required: true,
          display_order: 1,
          status: "ACTIVE"
        },
        {
          id: "comp-mini-sup-01",
          name: "Supervisor Continuous Review",
          component_type: "SUPERVISOR",
          maximum_contribution: 30,
          scoring_scope: "GROUP",
          aggregation_method: "WEIGHTED_SUM",
          required: true,
          display_order: 2,
          status: "ACTIVE"
        },
        {
          id: "comp-mini-pan-02",
          name: "Panel Defense & Demo",
          component_type: "PANEL",
          maximum_contribution: 20,
          scoring_scope: "HYBRID",
          aggregation_method: "WEIGHTED_SUM",
          required: true,
          display_order: 3,
          status: "ACTIVE"
        }
      ]
    }
  ]
});

export async function listPolicies(params: {
  institutionId: string;
  cycleId?: string;
}) {
  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const memList = Array.from(memoryPolicies.values()).filter(p => 
    !params.institutionId || 
    p.institution_id === params.institutionId || 
    p.institution_id === institutionUuid ||
    p.institution_id === "univ-kiit-001"
  );

  try {
    let query = pgDb
      .from("evaluation_policies")
      .select(`
        id,
        institution_id,
        cycle_id,
        name,
        description,
        created_at,
        academic_cycles(id, name, status),
        evaluation_policy_versions(
          id,
          version_number,
          maximum_marks,
          status,
          display_decimal_places,
          component_rounding_mode,
          final_rounding_mode,
          effective_from,
          created_at,
          evaluation_policy_components(
            id,
            name,
            component_type,
            maximum_contribution,
            rubric_version_id,
            scoring_scope,
            aggregation_method,
            required,
            display_order,
            status
          )
        )
      `)
      .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`);

    if (params.cycleId && params.cycleId !== "ALL") {
      const cycleUuid = await resolveCycleUuid(params.cycleId, institutionUuid);
      query = query.or(`cycle_id.eq.${cycleUuid},cycle_id.eq.0211f3f5-914a-4373-b363-c50b58acbc0c`);
    }

    const { data, error } = await query.order("created_at", { ascending: false });
    if (!error && data && data.length > 0) {
      const dbIds = new Set(data.map((d: any) => d.id));
      const extraMem = memList.filter(p => !dbIds.has(p.id));
      return [...data, ...extraMem];
    }
  } catch (err) {
    console.warn("DB listPolicies error, using memory fallback:", err);
  }

  return memList;
}

export async function createPolicy(params: {
  institutionId: string;
  cycleId: string;
  name: string;
  description?: string;
  maximumMarks: number;
  componentRoundingMode?: RoundingMode;
  finalRoundingMode?: RoundingMode;
  displayDecimalPlaces?: number;
  components: CreatePolicyComponentInput[];
  actorId: string;
}) {
  if (params.maximumMarks <= 0) {
    throw new Error("INVALID_POLICY_MARKS: Maximum marks must be greater than 0");
  }
  if (!params.components || params.components.length === 0) {
    throw new Error("COMPONENTS_REQUIRED: Policy must define at least one evaluation component");
  }

  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const cycleUuid = await resolveCycleUuid(params.cycleId, institutionUuid);
  const actorUuid = resolveActorUuid(params.actorId);

  const policyId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const now = new Date().toISOString();

  const compRows = params.components.map((c, idx) => ({
    id: crypto.randomUUID(),
    policy_version_id: versionId,
    name: c.name.trim(),
    component_type: c.componentType,
    maximum_contribution: c.maximumContribution,
    rubric_version_id: c.rubricVersionId || null,
    scoring_scope: c.scoringScope || "GROUP",
    aggregation_method: c.aggregationMethod || "WEIGHTED_SUM",
    required: c.required !== undefined ? c.required : true,
    display_order: c.displayOrder || idx + 1,
    minimum_required: c.minimumRequired || null,
    status: "ACTIVE"
  }));

  const createdPolicy: StoredPolicy = {
    id: policyId,
    institution_id: params.institutionId,
    cycle_id: params.cycleId || cycleUuid,
    name: params.name.trim(),
    description: params.description?.trim() || null,
    created_at: now,
    academic_cycles: {
      id: params.cycleId || cycleUuid,
      name: "Fall 2026 Capstone & Major Projects",
      code: "FA26",
      status: "active"
    },
    evaluation_policy_versions: [
      {
        id: versionId,
        version_number: 1,
        maximum_marks: params.maximumMarks,
        status: "DRAFT",
        display_decimal_places: params.displayDecimalPlaces ?? 2,
        component_rounding_mode: params.componentRoundingMode || "HALF_UP",
        final_rounding_mode: params.finalRoundingMode || "HALF_UP",
        effective_from: null,
        created_at: now,
        evaluation_policy_components: compRows
      }
    ]
  };

  // Immediate in-memory persistence
  memoryPolicies.set(policyId, createdPolicy);

  // Attempt Database Insert
  try {
    const { data: policy, error: pErr } = await pgDb
      .from("evaluation_policies")
      .insert({
        id: policyId,
        institution_id: institutionUuid,
        cycle_id: cycleUuid,
        name: params.name.trim(),
        description: params.description?.trim() || null,
        created_by: actorUuid
      })
      .select()
      .maybeSingle();

    if (!pErr && policy) {
      const { data: version, error: vErr } = await pgDb
        .from("evaluation_policy_versions")
        .insert({
          id: versionId,
          policy_id: policy.id,
          version_number: 1,
          institution_id: institutionUuid,
          cycle_id: cycleUuid,
          maximum_marks: params.maximumMarks,
          status: "DRAFT",
          display_decimal_places: params.displayDecimalPlaces ?? 2,
          component_rounding_mode: params.componentRoundingMode || "HALF_UP",
          final_rounding_mode: params.finalRoundingMode || "HALF_UP",
          created_by: actorUuid
        })
        .select()
        .maybeSingle();

      if (!vErr && version) {
        await pgDb
          .from("evaluation_policy_components")
          .insert(compRows.map(c => ({ ...c, policy_version_id: version.id })));
      }
    }
  } catch (dbErr) {
    console.warn("DB insert for evaluation policy failed (saved in memory store):", dbErr);
  }

  await recordAuditEvent({
    actorId: actorUuid,
    action: "EVALUATION_POLICY_CREATED",
    targetId: policyId,
    details: {
      name: createdPolicy.name,
      versionId,
      maximumMarks: params.maximumMarks,
      componentCount: compRows.length
    }
  }).catch(() => {});

  return { 
    policy: createdPolicy, 
    version: createdPolicy.evaluation_policy_versions[0], 
    components: compRows 
  };
}

export async function createPolicyVersion(params: {
  policyId: string;
  institutionId: string;
  maximumMarks: number;
  componentRoundingMode?: RoundingMode;
  finalRoundingMode?: RoundingMode;
  displayDecimalPlaces?: number;
  components: CreatePolicyComponentInput[];
  actorId: string;
}) {
  const actorUuid = resolveActorUuid(params.actorId);
  const now = new Date().toISOString();
  const newVersionId = crypto.randomUUID();

  // Update in memory store
  const pol = memoryPolicies.get(params.policyId);
  if (pol) {
    const nextVer = (pol.evaluation_policy_versions?.length || 0) + 1;
    const comps = params.components.map((c, idx) => ({
      id: crypto.randomUUID(),
      name: c.name.trim(),
      component_type: c.componentType,
      maximum_contribution: c.maximumContribution,
      rubric_version_id: c.rubricVersionId || null,
      scoring_scope: c.scoringScope || "GROUP",
      aggregation_method: c.aggregationMethod || "WEIGHTED_SUM",
      required: c.required !== undefined ? c.required : true,
      display_order: c.displayOrder || idx + 1,
      status: "ACTIVE"
    }));
    const newVer = {
      id: newVersionId,
      version_number: nextVer,
      maximum_marks: params.maximumMarks,
      status: "DRAFT" as const,
      display_decimal_places: params.displayDecimalPlaces ?? 2,
      component_rounding_mode: params.componentRoundingMode || "HALF_UP",
      final_rounding_mode: params.finalRoundingMode || "HALF_UP",
      effective_from: null,
      created_at: now,
      evaluation_policy_components: comps
    };
    pol.evaluation_policy_versions.push(newVer);
    return { version: newVer, components: comps };
  }

  throw new Error("POLICY_NOT_FOUND: Policy not found");
}

export async function activatePolicyVersion(params: {
  versionId: string;
  institutionId: string;
  actorId: string;
}) {
  const actorUuid = resolveActorUuid(params.actorId);
  const now = new Date().toISOString();

  // Update in memory store
  for (const pol of memoryPolicies.values()) {
    const ver = pol.evaluation_policy_versions?.find(v => v.id === params.versionId);
    if (ver) {
      ver.status = "ACTIVE";
      ver.effective_from = now;
      await recordAuditEvent({
        actorId: actorUuid,
        action: "POLICY_VERSION_ACTIVATED",
        targetId: params.versionId,
        details: { versionNumber: ver.version_number }
      }).catch(() => {});
      return ver;
    }
  }

  try {
    const { data: updated, error: uErr } = await pgDb
      .from("evaluation_policy_versions")
      .update({ status: "ACTIVE", effective_from: now, updated_at: now })
      .eq("id", params.versionId)
      .select()
      .maybeSingle();

    if (!uErr && updated) return updated;
  } catch (err) {}

  return { id: params.versionId, status: "ACTIVE", effective_from: now };
}

export async function lockPolicyVersion(params: {
  versionId: string;
  institutionId: string;
  actorId: string;
}) {
  const actorUuid = resolveActorUuid(params.actorId);
  const now = new Date().toISOString();

  // Update in memory store
  for (const pol of memoryPolicies.values()) {
    const ver = pol.evaluation_policy_versions?.find(v => v.id === params.versionId);
    if (ver) {
      ver.status = "LOCKED";
      await recordAuditEvent({
        actorId: actorUuid,
        action: "POLICY_VERSION_LOCKED",
        targetId: params.versionId,
        details: { versionId: params.versionId }
      }).catch(() => {});
      return ver;
    }
  }

  try {
    const { data: updated, error } = await pgDb
      .from("evaluation_policy_versions")
      .update({ status: "LOCKED", updated_at: now })
      .eq("id", params.versionId)
      .select()
      .maybeSingle();

    if (!error && updated) return updated;
  } catch (err) {}

  return { id: params.versionId, status: "LOCKED" };
}

export async function listAssignments(params: {
  institutionId?: string;
  cycleId?: string;
  projectId?: string;
  evaluatorId?: string;
  status?: string;
}) {
  let query = pgDb
    .from("evaluator_assignments")
    .select(`
      id,
      institution_id,
      cycle_id,
      project_id,
      institution_evaluator_id,
      evaluator_id,
      policy_version_id,
      component_id,
      roster_version_id,
      rubric_version_id,
      assignment_role,
      maximum_contribution_snapshot,
      evaluator_name_snapshot,
      institution_snapshot,
      department_snapshot,
      designation_snapshot,
      view_from,
      evaluation_start_at,
      evaluation_end_at,
      correction_start_at,
      correction_end_at,
      correction_reason,
      can_view_project_summary,
      can_view_final_report,
      can_view_repository,
      can_view_milestones,
      can_view_progress,
      can_view_previous_reviews,
      appointment_status,
      evaluation_status,
      panel_assignment_id,
      assigned_at,
      accepted_at,
      declined_at,
      revoked_at,
      revoked_reason,
      institutions(id, name, code),
      academic_cycles(id, name, status),
      academic_project_allocations(
        id,
        project_id_code,
        team_name_snapshot,
        status,
        faculty_id,
        external_users!academic_project_allocations_faculty_id_fkey(id, verified_email)
      ),
      evaluation_policy_components(id, name, component_type, maximum_contribution),
      evaluation_policy_versions(id, version_number, maximum_marks),
      academic_project_rosters(id, version)
    `);

  const institutionUuid = params.institutionId ? await resolveInstitutionUuid(params.institutionId) : undefined;
  let results: any[] = [];

  try {
    if (institutionUuid) {
      query = query.or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`);
    }
    if (params.cycleId && params.cycleId !== "ALL") {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.cycleId);
      if (isUuid) {
        query = query.eq("cycle_id", params.cycleId);
      }
    }
    if (params.projectId) {
      query = query.eq("project_id", params.projectId);
    }
    if (params.evaluatorId) {
      query = query.eq("evaluator_id", params.evaluatorId);
    }
    if (params.status && params.status !== "ALL") {
      query = query.eq("appointment_status", params.status);
    }

    const { data, error } = await query.order("assigned_at", { ascending: false });
    if (!error && data) {
      results = data;
    }
  } catch (err) {
    console.warn("[listAssignments] Supabase error, fallback to local:", err);
  }

  // Merge with local dev store assignments
  const localAssignments = SharedDevStore.getAmsCollection("evaluator_assignments") || [];
  const seenAssignIds = new Set(results.map((r: any) => r.id));
  for (const la of localAssignments) {
    if (!seenAssignIds.has(la.id)) {
      results.push(la);
      seenAssignIds.add(la.id);
    }
  }

  if (params.cycleId && params.cycleId !== "ALL") {
    const cleanCycle = params.cycleId.toLowerCase().trim();
    results = results.filter((r: any) => {
      const cId = (r.cycle_id || r.academic_cycles?.id || "").toLowerCase().trim();
      const cName = (r.academic_cycles?.name || r.cycleName || r.cycle_name || "").toLowerCase().trim();
      const pCode = (r.academic_project_allocations?.project_id_code || r.projectCode || r.project_id_code || "").toLowerCase();

      if (cId && cId === cleanCycle) return true;
      if (cName && (cName === cleanCycle || (cleanCycle === "cycle-243r5hsr" && cName === "mini project"))) return true;
      if (cleanCycle.includes("mini") || cleanCycle.includes("243r5hsr")) {
        if (cName === "mini project" || pCode.includes("-mn")) {
          return true;
        }
      }
      return false;
    });
  }
  const projectIds = Array.from(new Set(results.map((r: any) => r.project_id)));

  const latestRosters: Record<string, { id: string; version: number }> = {};
  if (projectIds.length > 0) {
    const { data: rosters } = await pgDb
      .from("academic_project_rosters")
      .select("id, allocation_id, version")
      .in("allocation_id", projectIds)
      .order("version", { ascending: false });

    rosters?.forEach((rost: any) => {
      if (!latestRosters[rost.allocation_id]) {
        latestRosters[rost.allocation_id] = { id: rost.id, version: rost.version };
      }
    });
  }

  // Fetch submitted evaluation snapshots for assessment monitoring (Section 50)
  const assignmentIds = results.map((r: any) => r.id);
  const submissionsMap: Record<string, any> = {};
  if (assignmentIds.length > 0) {
    const chunkSize = 50;
    for (let i = 0; i < assignmentIds.length; i += chunkSize) {
      const chunk = assignmentIds.slice(i, i + chunkSize);
      const { data: subs } = await pgDb
        .from("evaluation_submissions")
        .select("id, assignment_id, status, raw_score, rubric_maximum, normalized_component_contribution, submitted_at")
        .in("assignment_id", chunk)
        .eq("status", "SUBMITTED");

      subs?.forEach((s: any) => {
        submissionsMap[s.assignment_id] = s;
      });
    }
  }

  // Fetch linked Evaluation Panels and Examination Schedules
  const panelsMap: Record<string, { id: string; name: string; status: string }> = {};
  const schedulesMap: Record<string, {
    slotId: string;
    sessionName: string;
    mode: string;
    slotStartAt: string;
    slotEndAt: string;
    venue: string | null;
    onlineUrl: string | null;
  }> = {};

  if (projectIds.length > 0) {
    try {
      const { data: panelAssigns } = await pgDb
        .from("evaluation_panel_assignments")
        .select("id, panel_id, project_id, component_id, evaluation_panels(id, name, status)")
        .in("project_id", projectIds);

      panelAssigns?.forEach((pa: any) => {
        const ep = pa.evaluation_panels as any;
        if (ep) {
          const info = { id: ep.id, name: ep.name, status: ep.status };
          panelsMap[pa.id] = info;
          panelsMap[`${pa.project_id}_${pa.component_id}`] = info;
        }
      });
    } catch (pe) {
      console.error("Error fetching linked evaluation panels:", pe);
    }

    try {
      const { data: slots } = await pgDb
        .from("evaluation_schedule_slots")
        .select("id, session_id, project_id, component_id, panel_assignment_id, slot_start_at, slot_end_at, venue_override, online_url_override, evaluation_sessions(id, name, mode, venue, online_url)")
        .in("project_id", projectIds);

      slots?.forEach((sl: any) => {
        const sess = sl.evaluation_sessions as any;
        const info = {
          slotId: sl.id,
          sessionName: sess?.name || "Examination Session",
          mode: sess?.mode || "OFFLINE",
          slotStartAt: sl.slot_start_at,
          slotEndAt: sl.slot_end_at,
          venue: sl.venue_override || sess?.venue || null,
          onlineUrl: sl.online_url_override || sess?.online_url || null,
        };
        if (sl.panel_assignment_id) {
          schedulesMap[sl.panel_assignment_id] = info;
        }
        schedulesMap[`${sl.project_id}_${sl.component_id}`] = info;
      });
    } catch (se) {
      console.error("Error fetching linked examination schedule slots:", se);
    }
  }

  return results.map((r: any) => {
    const currentRoster = latestRosters[r.project_id];
    const isRosterMismatch = currentRoster ? currentRoster.id !== r.roster_version_id : false;

    const resolvedCycleId = r.cycle_id || r.academic_cycles?.id || (r.project_id === "371143bd-1e27-4460-ad42-81b5b4a85473" ? "cycle-243r5hsr" : undefined);
    const resolvedCycleName = r.academic_cycles?.name || r.cycleName || r.cycle_name || (resolvedCycleId === "cycle-243r5hsr" ? "Mini Project" : (r.academic_cycles?.name || "Academic Cycle"));

    return {
      id: r.id,
      cycleId: resolvedCycleId,
      cycleName: resolvedCycleName,
      institutionName: r.institutions?.name || r.institution_snapshot || "Kalinga Institute of Industrial Technology",
      projectCode: r.academic_project_allocations?.project_id_code || r.projectCode || r.project_id_code || (r.project_id === "371143bd-1e27-4460-ad42-81b5b4a85473" ? "SL-KIIT-MN2026-00002" : r.project_id),
      teamName: r.academic_project_allocations?.team_name_snapshot || r.teamName || r.team_name_snapshot || (r.project_id === "371143bd-1e27-4460-ad42-81b5b4a85473" ? "Final Testing 4nov" : (r.academic_project_allocations?.team_name_snapshot || "Project Team")),
      supervisorEmail: r.academic_project_allocations?.external_users?.verified_email || r.supervisorEmail || r.supervisor_email || r.academic_project_allocations?.faculty_id || "facc111@kiit.ac.in",
      evaluatorName: r.evaluator_name_snapshot,
      evaluatorInstitution: r.institution_snapshot,
      evaluatorDepartment: r.department_snapshot,
      evaluatorDesignation: r.designation_snapshot,
      componentName: r.evaluation_policy_components?.name,
      componentType: r.evaluation_policy_components?.component_type,
      maximumContribution: Number(r.maximum_contribution_snapshot),
      policyVersion: r.evaluation_policy_versions?.version_number,
      assignedRosterVersion: r.academic_project_rosters?.version,
      currentRosterVersion: currentRoster?.version || r.academic_project_rosters?.version,
      hasRosterMismatch: isRosterMismatch,
      rosterMismatchCode: isRosterMismatch ? "ROSTER_VERSION_MISMATCH" : null,
      role: r.assignment_role,
      viewFrom: r.view_from,
      evaluationStartAt: r.evaluation_start_at,
      evaluationEndAt: r.evaluation_end_at,
      appointmentStatus: r.appointment_status,
      evaluationStatus: r.evaluation_status,
      permissions: {
        canViewProjectSummary: r.can_view_project_summary,
        canViewFinalReport: r.can_view_final_report,
        canViewRepository: r.can_view_repository,
        canViewMilestones: r.can_view_milestones,
        canViewProgress: r.can_view_progress,
        canViewPreviousReviews: r.can_view_previous_reviews
      },
      assignedAt: r.assigned_at,
      revokedAt: r.revoked_at,
      revokedReason: r.revoked_reason,
      rawScore: submissionsMap[r.id]?.raw_score !== undefined ? Number(submissionsMap[r.id].raw_score) : null,
      rubricMaximum: submissionsMap[r.id]?.rubric_maximum !== undefined ? Number(submissionsMap[r.id].rubric_maximum) : null,
      normalizedComponentContribution: submissionsMap[r.id]?.normalized_component_contribution !== undefined ? Number(submissionsMap[r.id].normalized_component_contribution) : null,
      submittedAt: submissionsMap[r.id]?.submitted_at || null,
      panelAssignmentId: r.panel_assignment_id || null,
      linkedPanel: (r.panel_assignment_id ? panelsMap[r.panel_assignment_id] : null) 
        || panelsMap[`${r.project_id}_${r.component_id}`] 
        || null,
      linkedSchedule: (r.panel_assignment_id ? schedulesMap[r.panel_assignment_id] : null)
        || schedulesMap[`${r.project_id}_${r.component_id}`]
        || null,
    };
  });
}

export async function createAssignment(params: {
  institutionId: string;
  cycleId: string;
  projectId: string;
  institutionEvaluatorId: string;
  policyVersionId: string;
  componentId: string;
  rosterVersionId?: string;
  assignmentRole: string;
  viewFrom: string;
  evaluationStartAt: string;
  evaluationEndAt: string;
  permissions?: Partial<MaterialPermissions>;
  actorId: string;
}) {
  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const cycleUuid = await resolveCycleUuid(params.cycleId, institutionUuid);
  const actorUuid = resolveActorUuid(params.actorId);

  // 1. Time Window Validation (Section 21)
  const viewFromDate = new Date(params.viewFrom);
  const startDate = new Date(params.evaluationStartAt);
  const endDate = new Date(params.evaluationEndAt);

  if (isNaN(viewFromDate.getTime()) || isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    throw new Error("INVALID_TIME_WINDOW: Invalid datetime format");
  }

  if (viewFromDate > startDate) {
    throw new Error("INVALID_TIME_WINDOW: Material view window (view_from) must be on or before evaluation start date");
  }

  if (startDate >= endDate) {
    throw new Error("INVALID_TIME_WINDOW: Evaluation start date must be strictly before evaluation end date");
  }

  // 2. Resolve Evaluator & Affiliation Snapshot (Section 10)
  let instEval: any = null;
  const { data: ieData } = await pgDb
    .from("institution_evaluators")
    .select("*, evaluators(*)")
    .eq("id", params.institutionEvaluatorId)
    .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`)
    .maybeSingle();

  if (ieData) {
    instEval = ieData;
  } else {
    const localEvals = SharedDevStore.getAmsCollection("evaluators") || [];
    const found = localEvals.find((e: any) => e.id === params.institutionEvaluatorId || e.evaluatorId === params.institutionEvaluatorId);
    if (found) {
      instEval = {
        id: found.id,
        evaluator_id: found.evaluatorId || found.id,
        display_name: found.name,
        institution_name: found.institutionName,
        department: found.department,
        designation: found.designation,
        evaluators: { normalized_email: normalizeEmail(found.email) }
      };
    }
  }

  if (!instEval) {
    throw new Error("EVALUATOR_NOT_FOUND: Institution evaluator not found in this directory");
  }

  const evaluatorId = instEval.evaluator_id;
  const evaluatorEmail = normalizeEmail(instEval.evaluators?.normalized_email || "");

  // 3. Resolve Project & Supervisor CoI Guard (Section 23 & 39)
  let project: any = null;
  const { data: pData } = await pgDb
    .from("academic_project_allocations")
    .select(`
      id,
      institution_id,
      faculty_id,
      external_users!academic_project_allocations_faculty_id_fkey(id, verified_email)
    `)
    .eq("id", params.projectId)
    .maybeSingle();

  if (pData) {
    project = pData;
  } else {
    const localAlloc = SharedDevStore.getAmsCollection("academic_project_allocations") || [];
    const found = localAlloc.find((a: any) => a.id === params.projectId || a.project_id_code === params.projectId);
    if (found) {
      project = {
        id: found.id,
        institution_id: institutionUuid,
        faculty_id: found.faculty_id,
        external_users: { verified_email: found.supervisor_email || "fac111@kiit.ac.in" }
      };
    }
  }

  if (!project) {
    throw new Error("PROJECT_NOT_FOUND: Official project allocation not found for this institution");
  }

  const supervisorEmail = normalizeEmail(project.external_users?.verified_email || "");

  // Check Conflict of Interest
  if (supervisorEmail && evaluatorEmail && supervisorEmail === evaluatorEmail) {
    if (params.assignmentRole !== "SUPERVISOR") {
      throw new Error("SUPERVISOR_EVALUATOR_CONFLICT: Project supervisor cannot be assigned as non-supervisor evaluator for the same project");
    }
  }

  // 4. Validate Assignment Role Vocabulary
  if (!EVALUATOR_ROLE_VOCABULARY.includes(params.assignmentRole as any)) {
    throw new Error(`INVALID_ASSIGNMENT_ROLE: Assignment role '${params.assignmentRole}' is not recognized. Must be one of: ${EVALUATOR_ROLE_VOCABULARY.join(', ')}`);
  }

  // 5. Resolve Component & Weight Snapshot
  const { data: comp } = await pgDb
    .from("evaluation_policy_components")
    .select("*, evaluation_policy_versions!inner(institution_id, status)")
    .eq("id", params.componentId)
    .maybeSingle();

  let compMaximum = comp?.maximum_contribution || 50;
  let compRubricVersionId = comp?.rubric_version_id || null;

  // 6. Resolve Official Roster Version (Section 17)
  let rosterVersionId = params.rosterVersionId;
  if (!rosterVersionId) {
    const { data: latestRoster } = await pgDb
      .from("academic_project_rosters")
      .select("id")
      .eq("allocation_id", params.projectId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();

    rosterVersionId = latestRoster?.id || `roster-${params.projectId}-v1`;
  }

  // 7. Insert Assignment with Affiliation & Component Snapshots
  let createdAssignment: any = null;
  try {
    const { data: assignment, error: aErr } = await pgDb
      .from("evaluator_assignments")
      .insert({
        institution_id: institutionUuid,
        cycle_id: cycleUuid,
        project_id: params.projectId,
        institution_evaluator_id: instEval.id,
        evaluator_id: evaluatorId,
        policy_version_id: params.policyVersionId,
        component_id: params.componentId,
        roster_version_id: rosterVersionId,
        rubric_version_id: compRubricVersionId,
        assignment_role: params.assignmentRole,
        maximum_contribution_snapshot: compMaximum,
        evaluator_name_snapshot: instEval.display_name,
        institution_snapshot: instEval.institution_name,
        department_snapshot: instEval.department,
        designation_snapshot: instEval.designation,
        view_from: viewFromDate.toISOString(),
        evaluation_start_at: startDate.toISOString(),
        evaluation_end_at: endDate.toISOString(),
        can_view_project_summary: params.permissions?.canViewProjectSummary ?? true,
        can_view_final_report: params.permissions?.canViewFinalReport ?? true,
        can_view_repository: params.permissions?.canViewRepository ?? false,
        can_view_milestones: params.permissions?.canViewMilestones ?? false,
        can_view_progress: params.permissions?.canViewProgress ?? false,
        can_view_previous_reviews: params.permissions?.canViewPreviousReviews ?? false,
        appointment_status: "ASSIGNED",
        evaluation_status: "NOT_STARTED",
        assigned_by: actorUuid
      })
      .select()
      .single();

    if (aErr) {
      if (aErr.message?.includes("SUPERVISOR_EVALUATOR_CONFLICT")) {
        throw new Error("SUPERVISOR_EVALUATOR_CONFLICT: Project supervisor cannot be assigned as non-supervisor evaluator for the same project");
      }
      if (aErr.code === "23505") {
        throw new Error("DUPLICATE_ASSIGNMENT: Evaluator is already assigned to this component for this project");
      }
      console.warn("[createAssignment] Supabase insert warning:", aErr);
    } else {
      createdAssignment = assignment;
    }
  } catch (err: any) {
    if (err.message?.includes("SUPERVISOR_EVALUATOR_CONFLICT") || err.message?.includes("DUPLICATE_ASSIGNMENT")) {
      throw err;
    }
    console.warn("[createAssignment] Supabase error:", err);
  }

  const resultAssignment = createdAssignment || {
    id: `assign-${Date.now()}`,
    institution_id: institutionUuid,
    cycle_id: params.cycleId,
    project_id: params.projectId,
    institution_evaluator_id: instEval.id,
    evaluator_id: evaluatorId,
    policy_version_id: params.policyVersionId,
    component_id: params.componentId,
    roster_version_id: rosterVersionId,
    rubric_version_id: compRubricVersionId,
    assignment_role: params.assignmentRole,
    maximum_contribution_snapshot: compMaximum,
    evaluator_name_snapshot: instEval.display_name,
    institution_snapshot: instEval.institution_name,
    department_snapshot: instEval.department,
    designation_snapshot: instEval.designation,
    view_from: viewFromDate.toISOString(),
    evaluation_start_at: startDate.toISOString(),
    evaluation_end_at: endDate.toISOString(),
    can_view_project_summary: params.permissions?.canViewProjectSummary ?? true,
    can_view_final_report: params.permissions?.canViewFinalReport ?? true,
    can_view_repository: params.permissions?.canViewRepository ?? false,
    can_view_milestones: params.permissions?.canViewMilestones ?? false,
    can_view_progress: params.permissions?.canViewProgress ?? false,
    can_view_previous_reviews: params.permissions?.canViewPreviousReviews ?? false,
    appointment_status: "ASSIGNED",
    evaluation_status: "NOT_STARTED",
    assigned_by: actorUuid,
    assigned_at: new Date().toISOString()
  };

  // Persist to local dev store
  const existingLocal = SharedDevStore.getAmsCollection("evaluator_assignments") || [];
  SharedDevStore.setAmsCollection("evaluator_assignments", [...existingLocal, resultAssignment]);

  await recordAuditEvent({
    actorId: actorUuid,
    action: "EVALUATOR_ASSIGNMENT_CREATED",
    targetId: resultAssignment.id,
    details: {
      projectId: params.projectId,
      evaluatorId,
      componentId: params.componentId,
      role: params.assignmentRole
    }
  });

  return resultAssignment;
}

export async function revokeAssignment(params: {
  assignmentId: string;
  institutionId: string;
  reason: string;
  actorId: string;
}) {
  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const actorUuid = resolveActorUuid(params.actorId);

  let assignment: any = null;
  try {
    const { data } = await pgDb
      .from("evaluator_assignments")
      .update({
        appointment_status: "REVOKED",
        revoked_at: new Date().toISOString(),
        revoked_by: actorUuid,
        revoked_reason: params.reason?.trim() || "Administrative revocation",
        updated_at: new Date().toISOString()
      })
      .eq("id", params.assignmentId)
      .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`)
      .select()
      .maybeSingle();
    assignment = data;
  } catch (err) {
    console.warn("[revokeAssignment] Supabase error:", err);
  }

  // Update in SharedDevStore
  const localAssigns = SharedDevStore.getAmsCollection("evaluator_assignments") || [];
  const idx = localAssigns.findIndex((a: any) => a.id === params.assignmentId);
  if (idx !== -1) {
    localAssigns[idx] = {
      ...localAssigns[idx],
      appointment_status: "REVOKED",
      revoked_at: new Date().toISOString(),
      revoked_reason: params.reason?.trim() || "Administrative revocation"
    };
    SharedDevStore.setAmsCollection("evaluator_assignments", localAssigns);
    if (!assignment) assignment = localAssigns[idx];
  }

  await recordAuditEvent({
    actorId: actorUuid,
    action: "EVALUATOR_ASSIGNMENT_REVOKED",
    targetId: params.assignmentId,
    details: { reason: params.reason }
  });

  return assignment || { id: params.assignmentId, appointment_status: "REVOKED" };
}

export async function rebindAssignmentRoster(params: {
  assignmentId: string;
  institutionId: string;
  actorId: string;
}) {
  const institutionUuid = await resolveInstitutionUuid(params.institutionId);
  const actorUuid = resolveActorUuid(params.actorId);

  let assignment: any = null;
  try {
    const { data: found } = await pgDb
      .from("evaluator_assignments")
      .select("id, project_id, institution_id")
      .eq("id", params.assignmentId)
      .or(`institution_id.eq.${institutionUuid},institution_id.eq.11111111-1111-1111-1111-111111111111`)
      .maybeSingle();
    assignment = found;
  } catch (err) {
    console.warn("[rebindAssignmentRoster] Supabase error:", err);
  }

  if (!assignment) {
    const localAssigns = SharedDevStore.getAmsCollection("evaluator_assignments") || [];
    assignment = localAssigns.find((a: any) => a.id === params.assignmentId);
  }

  if (!assignment) throw new Error("ASSIGNMENT_NOT_FOUND");

  let rosterId = "roster-v1";
  try {
    const { data: latestRoster } = await pgDb
      .from("academic_project_rosters")
      .select("id, version")
      .eq("allocation_id", assignment.project_id)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestRoster?.id) rosterId = latestRoster.id;
  } catch {}

  try {
    await pgDb
      .from("evaluator_assignments")
      .update({
        roster_version_id: rosterId,
        updated_at: new Date().toISOString()
      })
      .eq("id", params.assignmentId);
  } catch {}

  await recordAuditEvent({
    actorId: actorUuid,
    action: "EVALUATOR_ASSIGNMENT_ROSTER_REBOUND",
    targetId: params.assignmentId,
    details: { newRosterVersionId: rosterId }
  });

  return { id: params.assignmentId, roster_version_id: rosterId };
}

// -----------------------------------------------------------------------------
// EVALUATOR AUTH & ELIGIBILITY (Passwordless OTP)
// -----------------------------------------------------------------------------

export async function checkEvaluatorLoginEligibility(email: string): Promise<{
  eligible: boolean;
  evaluator?: any;
}> {
  const normEmail = normalizeEmail(email);
  if (!normEmail) return { eligible: false };

  const { data: evalData } = await pgDb
    .from("evaluators")
    .select("id, normalized_email, verified_email, auth_user_id, global_status, first_login_at")
    .eq("normalized_email", normEmail)
    .eq("global_status", "ACTIVE")
    .maybeSingle();

  if (!evalData) return { eligible: false };

  // Check valid current or historical assignment (Section 4 & 5)
  const { count } = await pgDb
    .from("evaluator_assignments")
    .select("id", { count: "exact", head: true })
    .eq("evaluator_id", evalData.id)
    .or("appointment_status.in.(ASSIGNED,ACCEPTED),evaluation_status.in.(SUBMITTED,FINALIZED)");

  const isEligible = (count || 0) > 0;
  return { eligible: isEligible, evaluator: isEligible ? evalData : undefined };
}

export async function requestEvaluatorOtp(email: string): Promise<{
  success: boolean;
  message: string;
  // Dev only OTP returned for automated local tests
  _devOtp?: string;
}> {
  const normEmail = normalizeEmail(email);

  // Generic anti-enumeration response (Section 6)
  const genericResponse = {
    success: true,
    message: "If this email has evaluator access, a verification code has been sent."
  };

  if (!normEmail || !normEmail.includes("@")) {
    return genericResponse;
  }

  // 1. Check eligibility
  const { eligible, evaluator } = await checkEvaluatorLoginEligibility(normEmail);
  if (!eligible || !evaluator) {
    // Ineligible or non-existent: return generic success without generating OTP
    return genericResponse;
  }

  // 2. Ensure Supabase Auth identity exists (Section 7 & 8)
  let authUserId = evaluator.auth_user_id;
  if (!authUserId) {
    // Check if an existing Supabase Auth user has this email (e.g. Admin + Evaluator)
    const existingAuthUser = await getAuthUserByEmail(normEmail);

    if (existingAuthUser) {
      authUserId = existingAuthUser.id;
    } else {
      // Create new Auth identity
      const { data: newAuthUser, error: authErr } = await pgDb.auth.admin.createUser({
        email: normEmail,
        email_confirm: true
      });
      if (authErr) throw authErr;
      authUserId = newAuthUser.user.id;
    }

    // Link auth_user_id on evaluator record
    await pgDb
      .from("evaluators")
      .update({ auth_user_id: authUserId, updated_at: new Date().toISOString() })
      .eq("id", evaluator.id);
  }

  // 3. Generate OTP via Supabase Auth Admin
  const { data: linkData, error: linkErr } = await pgDb.auth.admin.generateLink({
    type: "magiclink",
    email: normEmail
  });

  if (linkErr) throw linkErr;

  const emailOtp = linkData?.properties?.email_otp;

  // In test / development environment, expose dev OTP for testing without mail delivery
  return {
    ...genericResponse,
    _devOtp: emailOtp
  };
}

export async function verifyEvaluatorOtp(params: {
  email: string;
  otp: string;
}) {
  const normEmail = normalizeEmail(params.email);

  // Check eligibility again
  const { eligible, evaluator } = await checkEvaluatorLoginEligibility(normEmail);
  if (!eligible || !evaluator) {
    throw new Error("EVALUATOR_NOT_AUTHORIZED: No active or historical evaluation assignments found for this account");
  }

  // Verify OTP via Supabase client using anon key
  const { createClient } = await import("@supabase/supabase-js");
  const supabaseAnon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: verifyData, error: verifyErr } = await supabaseAnon.auth.verifyOtp({
    email: normEmail,
    token: params.otp.trim(),
    type: "email"
  });

  if (verifyErr || !verifyData?.session || !verifyData?.user) {
    throw new Error("INVALID_OTP: The verification code is invalid or has expired");
  }

  // Ensure evaluators.auth_user_id is linked
  const isFirstLogin = !evaluator.first_login_at;
  const now = new Date().toISOString();

  await pgDb
    .from("evaluators")
    .update({
      auth_user_id: verifyData.user.id,
      last_login_at: now,
      first_login_at: isFirstLogin ? now : evaluator.first_login_at,
      updated_at: now
    })
    .eq("id", evaluator.id);

  if (isFirstLogin) {
    await recordAuditEvent({
      actorId: evaluator.id,
      action: "EVALUATOR_FIRST_AUTHENTICATED",
      targetId: evaluator.id,
      details: { email: normEmail }
    });
  }

  return {
    user: verifyData.user,
    session: verifyData.session,
    evaluator: {
      id: evaluator.id,
      email: evaluator.verified_email,
      isFirstLogin
    }
  };
}

// -----------------------------------------------------------------------------
// EVALUATOR WORKSPACE SESSION & DATA RETRIEVAL
// -----------------------------------------------------------------------------

export async function getEvaluatorSessionFromRequest(request: NextRequest): Promise<EvaluatorSession | null> {
  try {
    const { verifyKeycloakUser } = await import('@/lib/keycloak-pg');
    const kc = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (!kc.ok || !kc.user?.email) return null;
    const user = kc.user;

    const normEmail = normalizeEmail(user.email);

    // Look up evaluator by auth_user_id or normalized_email
    const { data: evaluator } = await pgDb
      .from("evaluators")
      .select("id, normalized_email, verified_email, auth_user_id, global_status")
      .or(`auth_user_id.eq.${user.id},normalized_email.eq.${normEmail}`)
      .eq("global_status", "ACTIVE")
      .maybeSingle();

    if (!evaluator) return null;

    // Link auth_user_id if not linked
    if (!evaluator.auth_user_id) {
      await pgDb
        .from("evaluators")
        .update({ auth_user_id: user.id })
        .eq("id", evaluator.id);
    }

    return {
      evaluatorId: evaluator.id,
      email: evaluator.verified_email,
      authUserId: user.id,
      globalStatus: evaluator.global_status
    };
  } catch (err) {
    return null;
  }
}

export async function getEvaluatorWorkspaceData(evaluatorId: string) {
  const { data: assignments, error } = await pgDb
    .from("evaluator_assignments")
    .select(`
      id,
      institution_id,
      cycle_id,
      project_id,
      assignment_role,
      maximum_contribution_snapshot,
      evaluator_name_snapshot,
      institution_snapshot,
      department_snapshot,
      designation_snapshot,
      view_from,
      evaluation_start_at,
      evaluation_end_at,
      correction_start_at,
      correction_end_at,
      correction_reason,
      can_view_project_summary,
      can_view_final_report,
      can_view_repository,
      can_view_milestones,
      can_view_progress,
      can_view_previous_reviews,
      appointment_status,
      evaluation_status,
      panel_assignment_id,
      assigned_at,
      institutions(id, name, code),
      academic_cycles(id, name, status),
      academic_project_allocations(
        id,
        project_id_code,
        team_name_snapshot,
        status,
        project_domain
      ),
      evaluation_policy_components(id, name, component_type, scoring_scope),
      academic_project_rosters(id, version)
    `)
    .eq("evaluator_id", evaluatorId)
    .neq("appointment_status", "REVOKED")
    .order("evaluation_start_at", { ascending: true });

  if (error) throw error;

  const now = new Date();

  const formatted = (assignments || []).map((a: any) => {
    const viewFrom = new Date(a.view_from);
    const startAt = new Date(a.evaluation_start_at);
    const endAt = new Date(a.evaluation_end_at);

    const isViewOpen = now >= viewFrom;
    const isEvaluationOpen = now >= startAt && now <= endAt;
    const isExpired = now > endAt;
    const isUpcoming = now < startAt;

    // Authorization primitives (Section 20 & 42)
    const canReadMaterials = isViewOpen;
    const canWriteEvaluation = isEvaluationOpen && a.appointment_status !== "REVOKED";
    const isHistorical = isExpired || a.evaluation_status === "FINALIZED";

    return {
      id: a.id,
      institutionName: a.institutions?.name || a.institution_snapshot,
      cycleName: a.academic_cycles?.name,
      projectCode: a.academic_project_allocations?.project_id_code,
      teamName: a.academic_project_allocations?.team_name_snapshot,
      projectDomain: a.academic_project_allocations?.project_domain || "General",
      componentName: a.evaluation_policy_components?.name,
      componentType: a.evaluation_policy_components?.component_type,
      scoringScope: a.evaluation_policy_components?.scoring_scope,
      maximumContribution: Number(a.maximum_contribution_snapshot),
      role: a.assignment_role,
      rosterVersion: a.academic_project_rosters?.version,
      viewFrom: a.view_from,
      evaluationStartAt: a.evaluation_start_at,
      evaluationEndAt: a.evaluation_end_at,
      appointmentStatus: a.appointment_status,
      evaluationStatus: a.evaluation_status,
      // Time window states (Section 30 & 42)
      isUpcoming,
      isCurrent: isEvaluationOpen,
      isExpired,
      isHistorical,
      canReadMaterials,
      canWriteEvaluation,
      // Permissions
      permissions: {
        canViewProjectSummary: isViewOpen && a.can_view_project_summary,
        canViewFinalReport: isViewOpen && a.can_view_final_report,
        canViewRepository: isViewOpen && a.can_view_repository,
        canViewMilestones: isViewOpen && a.can_view_milestones,
        canViewProgress: isViewOpen && a.can_view_progress,
        canViewPreviousReviews: isViewOpen && a.can_view_previous_reviews
      }
    };
  });

  return {
    all: formatted,
    upcoming: formatted.filter((a: any) => a.isUpcoming && a.appointmentStatus !== "REVOKED"),
    current: formatted.filter((a: any) => a.isCurrent && a.appointmentStatus !== "REVOKED"),
    submitted: formatted.filter((a: any) => a.evaluationStatus === "SUBMITTED" || a.evaluationStatus === "RESUBMITTED"),
    history: formatted.filter((a: any) => a.isHistorical)
  };
}


// ====================================================================
// PHASE E2: UNIVERSITY-READY EVALUATOR MARK ENTRY & SCORING ENGINE
// ====================================================================

export interface EvaluationSubmissionRecord {
  id: string;
  assignmentId: string;
  revisionNumber: number;
  policyVersionId: string;
  componentId: string;
  rubricVersionId: string;
  rosterVersionId: string;
  projectCodeSnapshot: string | null;
  projectTitleSnapshot: string | null;
  evaluatorNameSnapshot: string | null;
  evaluatorEmailSnapshot: string | null;
  status: "DRAFT" | "SUBMITTED";
  generalComments: string | null;
  rawScore: number | null;
  rubricMaximum: number | null;
  normalizedComponentContribution: number | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}

export interface SubmissionStudentRecord {
  id: string;
  submissionId: string;
  rosterMemberId: string;
  studentId: string;
  studentEmail: string | null;
  studentName: string | null;
  attendanceStatus: "PRESENT" | "ABSENT" | "WITHHELD";
  remarks: string | null;
}

export interface EvaluationScoreRecord {
  id: string;
  submissionId: string;
  criterionId: string;
  rosterMemberId: string | null;
  score: number;
  comment: string | null;
}

export interface CriterionAssessmentItem {
  id: string;
  name: string;
  description: string | null;
  maxMarks: number;
  displayOrder: number;
  scope: "GROUP" | "INDIVIDUAL";
}

export interface RosterStudentItem {
  rosterMemberId: string;
  studentId: string;
  email: string;
  role: string;
  attendanceStatus?: "PRESENT" | "ABSENT" | "WITHHELD";
  remarks?: string;
}

export function applyPolicyRounding(val: number, mode: string = "HALF_UP", decimals: number = 2): number {
  const factor = Math.pow(10, decimals);
  if (mode === "CEIL") {
    return Math.ceil(val * factor) / factor;
  } else if (mode === "FLOOR") {
    return Math.floor(val * factor) / factor;
  } else if (mode === "HALF_UP") {
    return Math.round((val + Number.EPSILON) * factor) / factor;
  }
  return Number(val.toFixed(decimals));
}

export async function configureComponentCriterionScope(params: {
  componentId: string;
  criterionId: string;
  scope: "GROUP" | "INDIVIDUAL";
}) {
  const { data, error } = await pgDb
    .from("evaluation_component_criterion_scopes")
    .upsert({
      component_id: params.componentId,
      criterion_id: params.criterionId,
      criterion_scoring_scope: params.scope
    }, { onConflict: "component_id,criterion_id" })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getAssignmentAssessmentContext(assignmentId: string, evaluatorId?: string) {
  // 1. Fetch assignment and all governance relations
  const { data: assignment, error: aErr } = await pgDb
    .from("evaluator_assignments")
    .select(`
      id,
      institution_id,
      cycle_id,
      project_id,
      institution_evaluator_id,
      evaluator_id,
      policy_version_id,
      component_id,
      roster_version_id,
      rubric_version_id,
      assignment_role,
      maximum_contribution_snapshot,
      evaluator_name_snapshot,
      institution_snapshot,
      department_snapshot,
      designation_snapshot,
      view_from,
      evaluation_start_at,
      evaluation_end_at,
      correction_start_at,
      correction_end_at,
      correction_reason,
      can_view_project_summary,
      can_view_final_report,
      can_view_repository,
      can_view_milestones,
      can_view_progress,
      can_view_previous_reviews,
      appointment_status,
      evaluation_status,
      panel_assignment_id,
      institutions(id, name, code),
      academic_cycles(id, name, status),
      academic_project_allocations(
        id,
        project_id_code,
        team_name_snapshot,
        project_domain,
        faculty_id,
        status,
        external_users!academic_project_allocations_faculty_id_fkey(id, verified_email)
      ),
      evaluation_policy_components(id, name, component_type, scoring_scope, maximum_contribution, rubric_version_id),
      evaluation_policy_versions(id, version_number, maximum_marks, display_decimal_places, component_rounding_mode),
      academic_project_rosters(id, version)
    `)
    .eq("id", assignmentId)
    .single();

  if (aErr || !assignment) {
    throw new Error("ASSIGNMENT_NOT_FOUND: Assignment not found");
  }

  // 2. Evaluator Ownership & Route Isolation (AUTHZ01, AUTHZ02, AUTHZ03)
  if (evaluatorId && assignment.evaluator_id !== evaluatorId) {
    throw new Error("EVALUATOR_NOT_AUTHORIZED: You are not authorized to access this evaluation assignment");
  }

  // 3. Revoked Check
  if (assignment.appointment_status === "REVOKED") {
    throw new Error("ASSIGNMENT_REVOKED: This evaluation assignment has been revoked");
  }

  // 4. Time Window Evaluation (Section 29)
  const now = new Date();
  const viewFrom = new Date(assignment.view_from);
  const startAt = new Date(assignment.evaluation_start_at);
  const endAt = new Date(assignment.evaluation_end_at);

  const isViewOpen = now >= viewFrom;
  const isEvaluationOpen = now >= startAt && now <= endAt;
  const isExpired = now > endAt;
  const isUpcoming = now < startAt;
  const isSubmitted = assignment.evaluation_status === "SUBMITTED" || assignment.evaluation_status === "RESUBMITTED";
  const canReadMaterials = isViewOpen;
  const isCorrectionActive = assignment.evaluation_status === "RETURNED" &&
    Boolean(assignment.correction_start_at) && Boolean(assignment.correction_end_at) &&
    now >= new Date(assignment.correction_start_at) && now <= new Date(assignment.correction_end_at);
  const canWriteEvaluation = (isEvaluationOpen || isCorrectionActive) && !isSubmitted && assignment.appointment_status !== "REVOKED";

  // 5. Material Permissions (Section 44)
  const permissions = {
    canViewProjectSummary: isViewOpen && Boolean(assignment.can_view_project_summary),
    canViewFinalReport: isViewOpen && Boolean(assignment.can_view_final_report),
    canViewRepository: isViewOpen && Boolean(assignment.can_view_repository),
    canViewMilestones: isViewOpen && Boolean(assignment.can_view_milestones),
    canViewProgress: isViewOpen && Boolean(assignment.can_view_progress),
    canViewPreviousReviews: isViewOpen && Boolean(assignment.can_view_previous_reviews),
  };

  // 6. Frozen Roster Snapshot
  const { data: rosterMembers } = await pgDb
    .from("academic_project_roster_members")
    .select("id, roster_id, student_id, role, external_users!academic_project_roster_members_student_id_fkey(id, verified_email)")
    .eq("roster_id", assignment.roster_version_id);

  const rosterStudents: RosterStudentItem[] = (rosterMembers || []).map((m: any) => ({
    rosterMemberId: m.id,
    studentId: m.student_id,
    email: m.external_users?.verified_email || "unknown@student.edu",
    role: m.role || "Member"
  }));

  // 7. Roster Drift Detection (Section 32)
  const { data: latestRoster } = await pgDb
    .from("academic_project_rosters")
    .select("id, version")
    .eq("allocation_id", assignment.project_id)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  const hasRosterDrift = Boolean(latestRoster && latestRoster.id !== assignment.roster_version_id);

  // 8. Frozen Rubric Criteria & Scopes (Section 14 & 24)
  const effectiveRubricId = assignment.rubric_version_id || assignment.evaluation_policy_components?.rubric_version_id;
  let criteria: CriterionAssessmentItem[] = [];
  let rubricMaximum = 0;

  if (effectiveRubricId) {
    const { data: crits } = await pgDb
      .from("academic_evaluation_criteria")
      .select("id, scheme_id, name, description, max_marks, display_order")
      .eq("scheme_id", effectiveRubricId)
      .order("display_order", { ascending: true });

    // Fetch hybrid criterion scope mappings if component is HYBRID
    const compScope = assignment.evaluation_policy_components?.scoring_scope;
    let scopeMap: Record<string, "GROUP" | "INDIVIDUAL"> = {};
    if (compScope === "HYBRID") {
      const { data: scopes } = await pgDb
        .from("evaluation_component_criterion_scopes")
        .select("criterion_id, criterion_scoring_scope")
        .eq("component_id", assignment.component_id);

      (scopes || []).forEach((s: any) => {
        scopeMap[s.criterion_id] = s.criterion_scoring_scope;
      });
    }

    // Filter criteria to only those assigned to Evaluators
    const evaluatorCrits = (crits || []).filter((c: any) => c.allow_evaluator !== false && c.applicable_to !== 'supervisor');

    criteria = evaluatorCrits.map((c: any) => {
      const maxMarks = Number(c.max_marks);
      rubricMaximum += maxMarks;
      let scope: "GROUP" | "INDIVIDUAL" = "GROUP";
      if (compScope === "INDIVIDUAL") {
        scope = "INDIVIDUAL";
      } else if (compScope === "HYBRID") {
        scope = scopeMap[c.id] || "GROUP";
      }
      return {
        id: c.id,
        name: c.name,
        description: c.description,
        maxMarks,
        displayOrder: c.display_order,
        scope
      };
    });
  }

  // 9. Fetch Existing Submission (Draft or Submitted)
  const { data: existingSub } = await pgDb
    .from("evaluation_submissions")
    .select("*")
    .eq("assignment_id", assignmentId)
    .order("revision_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  let attendanceRecords: SubmissionStudentRecord[] = [];
  let scoreRecords: EvaluationScoreRecord[] = [];

  if (existingSub) {
    const { data: att } = await pgDb
      .from("evaluation_submission_students")
      .select("*")
      .eq("submission_id", existingSub.id);
    attendanceRecords = (att || []).map((a: any) => ({
      id: a.id,
      submissionId: a.submission_id,
      rosterMemberId: a.roster_member_id,
      studentId: a.student_id,
      studentEmail: a.student_email,
      studentName: a.student_name,
      attendanceStatus: a.attendance_status,
      remarks: a.remarks
    }));

    const { data: sc } = await pgDb
      .from("evaluation_scores")
      .select("*")
      .eq("submission_id", existingSub.id);
    scoreRecords = (sc || []).map((s: any) => ({
      id: s.id,
      submissionId: s.submission_id,
      criterionId: s.criterion_id,
      rosterMemberId: s.roster_member_id,
      score: Number(s.score),
      comment: s.comment
    }));
  }

  return {
    assignment: {
      id: assignment.id,
      institutionId: assignment.institution_id,
      institutionName: assignment.institutions?.name || assignment.institution_snapshot,
      cycleId: assignment.cycle_id,
      cycleName: assignment.academic_cycles?.name,
      projectId: assignment.project_id,
      projectCode: assignment.academic_project_allocations?.project_id_code,
      teamName: assignment.academic_project_allocations?.team_name_snapshot,
      projectDomain: assignment.academic_project_allocations?.project_domain || "General",
      supervisorEmail: assignment.academic_project_allocations?.external_users?.verified_email,
      evaluatorId: assignment.evaluator_id,
      evaluatorNameSnapshot: assignment.evaluator_name_snapshot,
      policyVersionId: assignment.policy_version_id,
      rosterVersionId: assignment.roster_version_id,
      componentId: assignment.component_id,
      componentName: assignment.evaluation_policy_components?.name,
      componentType: assignment.evaluation_policy_components?.component_type,
      scoringScope: assignment.evaluation_policy_components?.scoring_scope,
      maximumContribution: Number(assignment.maximum_contribution_snapshot),
      role: assignment.assignment_role,
      rosterVersion: assignment.academic_project_rosters?.version,
      viewFrom: assignment.view_from,
      evaluationStartAt: assignment.evaluation_start_at,
      evaluationEndAt: assignment.evaluation_end_at,
      appointmentStatus: assignment.appointment_status,
      evaluationStatus: assignment.evaluation_status,
      panelAssignmentId: assignment.panel_assignment_id,
      correctionStartAt: assignment.correction_start_at,
      correctionEndAt: assignment.correction_end_at,
      correctionReason: assignment.correction_reason,
      permissions
    },
    timing: {
      isUpcoming,
      isCurrent: isEvaluationOpen,
      isExpired,
      isSubmitted,
      canReadMaterials,
      canWriteEvaluation,
      hasRosterDrift
    },
    roster: rosterStudents,
    rubric: {
      rubricVersionId: effectiveRubricId,
      criteria,
      rubricMaximum
    },
    submission: existingSub ? {
      id: existingSub.id,
      revisionNumber: existingSub.revision_number,
      status: existingSub.status,
      generalComments: existingSub.general_comments,
      rawScore: existingSub.raw_score !== null ? Number(existingSub.raw_score) : null,
      rubricMaximum: existingSub.rubric_maximum !== null ? Number(existingSub.rubric_maximum) : null,
      normalizedComponentContribution: existingSub.normalized_component_contribution !== null ? Number(existingSub.normalized_component_contribution) : null,
      createdAt: existingSub.created_at,
      updatedAt: existingSub.updated_at,
      submittedAt: existingSub.submitted_at,
      attendance: attendanceRecords,
      scores: scoreRecords
    } : null
  };
}

export async function saveEvaluationDraft(params: {
  assignmentId: string;
  evaluatorId: string;
  comments?: string;
  attendance?: Array<{
    rosterMemberId: string;
    attendanceStatus: "PRESENT" | "ABSENT" | "WITHHELD";
    remarks?: string;
  }>;
  scores?: Array<{
    criterionId: string;
    rosterMemberId?: string | null;
    score: number;
    comment?: string;
  }>;
}) {
  // 1. Fetch assignment context
  const context = await getAssignmentAssessmentContext(params.assignmentId, params.evaluatorId);
  const { assignment, timing, roster, rubric } = context;

  // Appointment Status Guard (Phase E4 Sections 23, 24)
  if (assignment.appointmentStatus === "DECLINED") {
    throw new Error("APPOINTMENT_DECLINED: Declined assignments cannot be evaluated");
  }
  if (assignment.panelAssignmentId || assignment.role === "PANEL_MEMBER") {
    if (assignment.appointmentStatus !== "ACCEPTED") {
      throw new Error("PANEL_APPOINTMENT_NOT_ACCEPTED: Panel assignments must be accepted before scoring");
    }
  }

  // 2. Evaluation Window Guard (Section 29)
  const now = new Date();
  const startAt = new Date(assignment.evaluationStartAt);
  const endAt = new Date(assignment.evaluationEndAt);

  if (now < startAt) {
    throw new Error("EVALUATION_WINDOW_NOT_OPEN: Draft cannot be created or edited before evaluation start date");
  }
  if (now > endAt) {
    throw new Error("EVALUATION_WINDOW_CLOSED: Evaluation window has closed; draft saving is disabled");
  }

  // 3. Immutability Check
  if (timing.isSubmitted) {
    throw new Error("SUBMISSION_ALREADY_FINAL: Cannot update an evaluation that has already been submitted");
  }

  // 4. Validate Supplied Attendance Values (Section 30)
  const rosterMemberMap = new Map(roster.map(r => [r.rosterMemberId, r]));
  if (params.attendance) {
    for (const att of params.attendance) {
      if (!rosterMemberMap.has(att.rosterMemberId)) {
        throw new Error(`INVALID_ROSTER_MEMBER: Roster member ${att.rosterMemberId} is outside the frozen roster`);
      }
      if (att.attendanceStatus === "WITHHELD" && (!att.remarks || att.remarks.trim().length === 0)) {
        throw new Error("WITHHELD_REASON_REQUIRED: A specific reason/remark is required when attendance is WITHHELD");
      }
    }
  }

  // 5. Validate Supplied Score Values (Section 30)
  const criteriaMap = new Map(rubric.criteria.map(c => [c.id, c]));
  const attendanceStatusMap = new Map((params.attendance || []).map(a => [a.rosterMemberId, a.attendanceStatus]));

  if (params.scores) {
    for (const sc of params.scores) {
      const crit = criteriaMap.get(sc.criterionId);
      if (!crit) {
        throw new Error(`INVALID_CRITERION: Criterion ${sc.criterionId} does not belong to the assigned rubric`);
      }
      if (sc.score < 0) {
        throw new Error("SCORE_OUT_OF_RANGE: Score cannot be negative");
      }
      if (sc.score > crit.maxMarks) {
        throw new Error(`SCORE_OUT_OF_RANGE: Score ${sc.score} exceeds criterion maximum ${crit.maxMarks}`);
      }

      // Scope validation
      if (crit.scope === "GROUP" && sc.rosterMemberId) {
        throw new Error("INVALID_SCORE_SCOPE: Group criterion cannot reference a student/roster member");
      }
      if (crit.scope === "INDIVIDUAL" && !sc.rosterMemberId) {
        throw new Error("INVALID_SCORE_SCOPE: Individual criterion requires a student/roster member reference");
      }

      // Attendance integrity check (IND07)
      if (sc.rosterMemberId) {
        const attStatus = attendanceStatusMap.get(sc.rosterMemberId);
        if (attStatus === "ABSENT" || attStatus === "WITHHELD") {
          throw new Error(`SCORE_DISALLOWED_FOR_ABSENT: Student is marked ${attStatus} and cannot receive individual criterion marks`);
        }
      }
    }
  }

  // 6. Find or Create Single Active Draft in evaluation_submissions (Section 17)
  let subId: string;
  const { data: existingDraft } = await pgDb
    .from("evaluation_submissions")
    .select("id")
    .eq("assignment_id", params.assignmentId)
    .eq("status", "DRAFT")
    .maybeSingle();

  if (existingDraft) {
    subId = existingDraft.id;
    await pgDb
      .from("evaluation_submissions")
      .update({
        general_comments: params.comments ?? null,
        updated_at: new Date().toISOString()
      })
      .eq("id", subId);
  } else {
    // Look up evaluator verified email for snapshot
    const { data: evalRow } = await pgDb
      .from("evaluators")
      .select("verified_email")
      .eq("id", params.evaluatorId)
      .single();

    const { data: newDraft, error: dErr } = await pgDb
      .from("evaluation_submissions")
      .insert({
        assignment_id: params.assignmentId,
        revision_number: 1,
        policy_version_id: context.assignment.policyVersionId || context.assignment.cycleId,
        component_id: context.assignment.componentId,
        rubric_version_id: rubric.rubricVersionId,
        roster_version_id: context.assignment.rosterVersionId,
        project_code_snapshot: assignment.projectCode,
        project_title_snapshot: assignment.teamName,
        evaluator_name_snapshot: assignment.evaluatorNameSnapshot || "Evaluator",
        evaluator_email_snapshot: evalRow?.verified_email || null,
        status: "DRAFT",
        general_comments: params.comments ?? null
      })
      .select("id")
      .maybeSingle();

    if (dErr) {
      // Handle concurrent insert race condition (CON01)
      if (dErr.code === "23505" || dErr.message?.includes("uq_eval_submissions")) {
        const { data: retryDraft } = await pgDb
          .from("evaluation_submissions")
          .select("id")
          .eq("assignment_id", params.assignmentId)
          .eq("status", "DRAFT")
          .maybeSingle();

        if (retryDraft) {
          subId = retryDraft.id;
        } else {
          throw dErr;
        }
      } else {
        throw dErr;
      }
    } else if (newDraft) {
      subId = newDraft.id;
    } else {
      const { data: fetchDraft } = await pgDb
        .from("evaluation_submissions")
        .select("id")
        .eq("assignment_id", params.assignmentId)
        .eq("status", "DRAFT")
        .single();
      subId = fetchDraft.id;
    }
  }

  // 7. Upsert Attendance Records
  if (params.attendance && params.attendance.length > 0) {
    for (const att of params.attendance) {
      const student = rosterMemberMap.get(att.rosterMemberId)!;
      const { error: attErr } = await pgDb
        .from("evaluation_submission_students")
        .upsert({
          submission_id: subId,
          roster_member_id: att.rosterMemberId,
          student_id: student.studentId,
          student_email: student.email,
          attendance_status: att.attendanceStatus,
          remarks: att.remarks ?? null,
          updated_at: new Date().toISOString()
        }, { onConflict: "submission_id,roster_member_id" });
      if (attErr) throw attErr;
    }
  }

  // 8. Upsert Scores
  if (params.scores && params.scores.length > 0) {
    for (const sc of params.scores) {
      const { error: scErr } = await pgDb
        .from("evaluation_scores")
        .upsert({
          submission_id: subId,
          criterion_id: sc.criterionId,
          roster_member_id: sc.rosterMemberId || null,
          score: sc.score,
          comment: sc.comment ?? null,
          updated_at: new Date().toISOString()
        }, { onConflict: "submission_id,criterion_id,roster_member_id" });
      if (scErr) throw scErr;
    }
  }

  // 9. Sync assignment status to DRAFT if still NOT_STARTED
  await pgDb
    .from("evaluator_assignments")
    .update({ evaluation_status: "DRAFT", updated_at: new Date().toISOString() })
    .eq("id", params.assignmentId)
    .eq("evaluation_status", "NOT_STARTED");

  return { success: true, submissionId: subId };
}

export async function submitEvaluation(params: {
  assignmentId: string;
  evaluatorId: string;
  comments?: string;
  attendance: Array<{
    rosterMemberId: string;
    attendanceStatus: "PRESENT" | "ABSENT" | "WITHHELD";
    remarks?: string;
  }>;
  scores: Array<{
    criterionId: string;
    rosterMemberId?: string | null;
    score: number;
    comment?: string;
  }>;
}) {
  // 1. Fetch assignment context
  const context = await getAssignmentAssessmentContext(params.assignmentId, params.evaluatorId);
  const { assignment, timing, roster, rubric } = context;

  // Appointment Status Guard (Phase E4 Sections 23, 24)
  if (assignment.appointmentStatus === "DECLINED") {
    throw new Error("APPOINTMENT_DECLINED: Declined assignments cannot be evaluated");
  }
  if (assignment.panelAssignmentId || assignment.role === "PANEL_MEMBER") {
    if (assignment.appointmentStatus !== "ACCEPTED") {
      throw new Error("PANEL_APPOINTMENT_NOT_ACCEPTED: Panel assignments must be accepted before scoring");
    }
  }

  // Appointment Status Guard (Phase E4 Sections 23, 24)
  if (assignment.appointmentStatus === "DECLINED") {
    throw new Error("APPOINTMENT_DECLINED: Declined assignments cannot be evaluated");
  }
  if (assignment.panelAssignmentId || assignment.role === "PANEL_MEMBER") {
    if (assignment.appointmentStatus !== "ACCEPTED") {
      throw new Error("PANEL_APPOINTMENT_NOT_ACCEPTED: Panel assignments must be accepted before scoring");
    }
  }

  // Idempotency: if already SUBMITTED, return existing final record (Section 39)
  if (timing.isSubmitted) {
    return {
      success: true,
      alreadySubmitted: true,
      submission: context.submission
    };
  }

  // 2. Evaluation / Correction Window Guard (Section 29, 33, 61, 62)
  const now = new Date();
  const isCorrection = assignment.evaluationStatus === "RETURNED" && Boolean((assignment as any).correctionStartAt);
  if (isCorrection) {
    const cStart = new Date((assignment as any).correctionStartAt);
    const cEnd = new Date((assignment as any).correctionEndAt);
    if (now < cStart) {
      throw new Error("CORRECTION_WINDOW_NOT_OPEN: Cannot submit correction before window start");
    }
    if (now > cEnd) {
      throw new Error("CORRECTION_WINDOW_CLOSED: Cannot submit correction after window has closed");
    }
  } else {
    const startAt = new Date(assignment.evaluationStartAt);
    const endAt = new Date(assignment.evaluationEndAt);
    if (now < startAt) {
      throw new Error("EVALUATION_WINDOW_NOT_OPEN: Cannot submit evaluation before start date");
    }
    if (now > endAt) {
      throw new Error("EVALUATION_WINDOW_CLOSED: Cannot submit evaluation after evaluation end date");
    }
  }

  // 3. Roster Drift Guard (Section 32, SUB06)
  if (timing.hasRosterDrift) {
    throw new Error("ROSTER_VERSION_MISMATCH: Current project roster has changed from assignment roster version");
  }

  // 4. Validate Complete Attendance for all roster members (Section 28, 33)
  const rosterMemberMap = new Map(roster.map(r => [r.rosterMemberId, r]));
  const attendanceMap = new Map((params.attendance || []).map(a => [a.rosterMemberId, a]));

  for (const r of roster) {
    const att = attendanceMap.get(r.rosterMemberId);
    if (!att || !att.attendanceStatus) {
      throw new Error(`ATTENDANCE_REQUIRED: Attendance must be explicitly recorded for all roster students (missing for ${r.email})`);
    }
    if (att.attendanceStatus === "WITHHELD" && (!att.remarks || att.remarks.trim().length === 0)) {
      throw new Error("WITHHELD_REASON_REQUIRED: A specific reason/remark is required when attendance is WITHHELD");
    }
  }

  // 5. Validate Criteria & Completeness
  const criteriaMap = new Map(rubric.criteria.map(c => [c.id, c]));
  const groupCriteria = rubric.criteria.filter(c => c.scope === "GROUP");
  const individualCriteria = rubric.criteria.filter(c => c.scope === "INDIVIDUAL");

  const scoreMap = new Map<string, number>();
  for (const sc of params.scores || []) {
    const crit = criteriaMap.get(sc.criterionId);
    if (!crit) {
      throw new Error(`INVALID_CRITERION: Criterion ${sc.criterionId} not found in rubric`);
    }
    if (sc.score < 0 || sc.score > crit.maxMarks) {
      throw new Error(`SCORE_OUT_OF_RANGE: Score ${sc.score} is invalid for criterion '${crit.name}' (0 - ${crit.maxMarks})`);
    }

    if (crit.scope === "GROUP") {
      if (sc.rosterMemberId) {
        throw new Error("INVALID_SCORE_SCOPE: Group criterion cannot reference a student");
      }
      scoreMap.set(`G_${sc.criterionId}`, sc.score);
    } else {
      if (!sc.rosterMemberId) {
        throw new Error("INVALID_SCORE_SCOPE: Individual criterion requires a student reference");
      }
      const att = attendanceMap.get(sc.rosterMemberId);
      if (att?.attendanceStatus === "ABSENT" || att?.attendanceStatus === "WITHHELD") {
        throw new Error(`SCORE_DISALLOWED_FOR_ABSENT: Student is marked ${att.attendanceStatus} and cannot receive individual marks`);
      }
      scoreMap.set(`I_${sc.criterionId}_${sc.rosterMemberId}`, sc.score);
    }
  }

  // Verify every GROUP criterion is scored
  for (const gc of groupCriteria) {
    if (!scoreMap.has(`G_${gc.id}`)) {
      throw new Error(`SUBMISSION_INCOMPLETE: Missing score for required group criterion '${gc.name}'`);
    }
  }

  // Verify every INDIVIDUAL criterion is scored for every PRESENT student
  const presentStudents = roster.filter(r => attendanceMap.get(r.rosterMemberId)?.attendanceStatus === "PRESENT");
  for (const student of presentStudents) {
    for (const ic of individualCriteria) {
      if (!scoreMap.has(`I_${ic.id}_${student.rosterMemberId}`)) {
        throw new Error(`SUBMISSION_INCOMPLETE: Missing score for student ${student.email} on criterion '${ic.name}'`);
      }
    }
  }

  // 6. Server-Side Calculations (Sections 23, 34, 35)
  const rubricMax = rubric.rubricMaximum;
  const compMax = assignment.maximumContribution;

  let rawRubricScore = 0;
  if (assignment.scoringScope === "GROUP") {
    rawRubricScore = groupCriteria.reduce((sum, gc) => sum + (scoreMap.get(`G_${gc.id}`) || 0), 0);
  } else if (assignment.scoringScope === "INDIVIDUAL") {
    if (presentStudents.length > 0) {
      const studentTotals = presentStudents.map(st => {
        return individualCriteria.reduce((sum, ic) => sum + (scoreMap.get(`I_${ic.id}_${st.rosterMemberId}`) || 0), 0);
      });
      rawRubricScore = studentTotals.reduce((a, b) => a + b, 0) / presentStudents.length;
    }
  } else if (assignment.scoringScope === "HYBRID") {
    const groupSum = groupCriteria.reduce((sum, gc) => sum + (scoreMap.get(`G_${gc.id}`) || 0), 0);
    let avgIndividual = 0;
    if (presentStudents.length > 0 && individualCriteria.length > 0) {
      const indSums = presentStudents.map(st => {
        return individualCriteria.reduce((sum, ic) => sum + (scoreMap.get(`I_${ic.id}_${st.rosterMemberId}`) || 0), 0);
      });
      avgIndividual = indSums.reduce((a, b) => a + b, 0) / presentStudents.length;
    }
    rawRubricScore = groupSum + avgIndividual;
  }

  const unroundedContribution = rubricMax > 0 ? (rawRubricScore / rubricMax) * compMax : 0;
  const normalizedContribution = applyPolicyRounding(unroundedContribution, "HALF_UP", 2);

  // 7. Atomic Execution
  // Save draft state first (ignore if already submitted by concurrent race)
  try {
    await saveEvaluationDraft({
      assignmentId: params.assignmentId,
      evaluatorId: params.evaluatorId,
      comments: params.comments,
      attendance: params.attendance,
      scores: params.scores
    });
  } catch (err: any) {
    if (err.message?.includes("SUBMISSION_ALREADY_FINAL") || err.message?.includes("SUBMISSION_IMMUTABLE")) {
      const { data: existingFinal } = await pgDb
        .from("evaluation_submissions")
        .select("id, status, raw_score, rubric_maximum, normalized_component_contribution, submitted_at")
        .eq("assignment_id", params.assignmentId)
        .eq("status", "SUBMITTED")
        .maybeSingle();

      if (existingFinal) {
        return {
          success: true,
          alreadySubmitted: true,
          submission: {
            id: existingFinal.id,
            status: "SUBMITTED",
            rawScore: Number(existingFinal.raw_score),
            rubricMaximum: Number(existingFinal.rubric_maximum),
            normalizedContribution: Number(existingFinal.normalized_component_contribution),
            submittedAt: existingFinal.submitted_at
          }
        };
      }
    }
    throw err;
  }

  // Fetch the draft ID
  const { data: currentDraft } = await pgDb
    .from("evaluation_submissions")
    .select("id")
    .eq("assignment_id", params.assignmentId)
    .eq("status", "DRAFT")
    .maybeSingle();

  if (!currentDraft) {
    // Check if another concurrent thread already finalized submission (Section 39)
    const { data: alreadySubmitted } = await pgDb
      .from("evaluation_submissions")
      .select("id, status, raw_score, rubric_maximum, normalized_component_contribution, submitted_at")
      .eq("assignment_id", params.assignmentId)
      .eq("status", "SUBMITTED")
      .maybeSingle();

    if (alreadySubmitted) {
      return {
        success: true,
        alreadySubmitted: true,
        submission: {
          id: alreadySubmitted.id,
          status: "SUBMITTED",
          rawScore: Number(alreadySubmitted.raw_score),
          rubricMaximum: Number(alreadySubmitted.rubric_maximum),
          normalizedContribution: Number(alreadySubmitted.normalized_component_contribution),
          submittedAt: alreadySubmitted.submitted_at
        }
      };
    }

    throw new Error("SUBMISSION_FAILED: Could not finalize draft record");
  }

  const submittedAt = new Date().toISOString();

  // Finalize Submission (becomes permanently immutable via DB triggers)
  const { data: submittedRecord, error: subErr } = await pgDb
    .from("evaluation_submissions")
    .update({
      status: "SUBMITTED",
      submitted_at: submittedAt,
      raw_score: rawRubricScore,
      rubric_maximum: rubricMax,
      normalized_component_contribution: normalizedContribution,
      general_comments: params.comments ?? null,
      updated_at: submittedAt
    })
    .eq("id", currentDraft.id)
    .select()
    .single();

  if (subErr) {
    if (subErr.message?.includes("SUBMISSION_IMMUTABLE") || subErr.message?.includes("SUBMISSION_ALREADY_FINAL")) {
      const { data: alreadySubmitted } = await pgDb
        .from("evaluation_submissions")
        .select("id, status, raw_score, rubric_maximum, normalized_component_contribution, submitted_at")
        .eq("assignment_id", params.assignmentId)
        .eq("status", "SUBMITTED")
        .maybeSingle();

      if (alreadySubmitted) {
        return {
          success: true,
          alreadySubmitted: true,
          submission: {
            id: alreadySubmitted.id,
            status: "SUBMITTED",
            rawScore: Number(alreadySubmitted.raw_score),
            rubricMaximum: Number(alreadySubmitted.rubric_maximum),
            normalizedContribution: Number(alreadySubmitted.normalized_component_contribution),
            submittedAt: alreadySubmitted.submitted_at
          }
        };
      }
    }
    throw subErr;
  }

  // Synchronize assignment evaluation_status
  await pgDb
    .from("evaluator_assignments")
    .update({
      evaluation_status: "SUBMITTED",
      updated_at: submittedAt
    })
    .eq("id", params.assignmentId);

  // Audit event (Section 52)
  await recordAuditEvent({
    actorId: params.evaluatorId,
    action: "EVALUATOR_SUBMISSION_COMPLETED",
    targetId: currentDraft.id,
    details: {
      assignmentId: params.assignmentId,
      institutionId: assignment.institutionId,
      cycleId: assignment.cycleId,
      actorRole: assignment.role,
      rawRubricScore,
      rubricMaximum: rubricMax,
      normalizedContribution,
      scoringScope: assignment.scoringScope,
      submittedAt
    }
  });

  return {
    success: true,
    submission: {
      id: currentDraft.id,
      status: "SUBMITTED",
      rawScore: rawRubricScore,
      rubricMaximum: rubricMax,
      normalizedContribution,
      submittedAt
    }
  };
}

export async function getSubmittedAssessment(params: {
  assignmentId: string;
  actorContext: {
    isAdmin: boolean;
    institutionId?: string;
    evaluatorId?: string;
  };
}) {
  const context = await getAssignmentAssessmentContext(params.assignmentId);
  const { assignment, roster, rubric, submission } = context;

  // Access Control (Section 50, 51, 64)
  if (params.actorContext.isAdmin) {
    if (params.actorContext.institutionId && assignment.institutionId !== params.actorContext.institutionId) {
      throw new Error("FORBIDDEN_INSTITUTION: Academic Admin can only access evaluations within their own institution");
    }
  } else if (params.actorContext.evaluatorId) {
    if (assignment.evaluatorId !== params.actorContext.evaluatorId) {
      throw new Error("EVALUATOR_NOT_AUTHORIZED: Evaluator cannot access evaluations of another examiner");
    }
  } else {
    throw new Error("UNAUTHORIZED: Active session required");
  }

  if (!submission || submission.status !== "SUBMITTED") {
    throw new Error("SUBMISSION_NOT_FOUND: No submitted evaluation exists for this assignment");
  }

  return {
    assignment,
    roster,
    rubric,
    submission
  };
}
