// ====================================================================
// SKILLLINKR AMS — PHASE E6
// OBE OUTCOME MAPPING, ATTAINMENT ANALYTICS & ACCREDITATION SERVICE
// ====================================================================

import { pgDb } from '@/lib/pg-db';
import crypto from "crypto";

export interface AcademicProgramRecord {
  id: string;
  institution_id: string;
  department?: string | null;
  code: string;
  name: string;
  created_at: string;
}

export interface ObeFrameworkRecord {
  id: string;
  institution_id: string;
  program_id: string;
  regulation_identifier: string;
  name: string;
  description?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface ObeFrameworkVersionRecord {
  id: string;
  framework_id: string;
  version_number: number;
  status: "DRAFT" | "ACTIVE" | "LOCKED" | "ARCHIVED";
  effective_from?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface CourseOutcomeRecord {
  id: string;
  framework_version_id: string;
  module_id?: string | null;
  code: string;
  title: string;
  description?: string | null;
  display_order: number;
  status: string;
  created_at: string;
}

export interface ProgramOutcomeRecord {
  id: string;
  framework_version_id: string;
  code: string;
  title: string;
  description?: string | null;
  display_order: number;
  status: string;
  created_at: string;
}

export interface ProgramSpecificOutcomeRecord {
  id: string;
  framework_version_id: string;
  code: string;
  title: string;
  description?: string | null;
  display_order: number;
  status: string;
  created_at: string;
}

export interface AttainmentConfigRecord {
  id: string;
  institution_id: string;
  program_id: string;
  framework_version_id: string;
  version_number: number;
  status: "DRAFT" | "ACTIVE" | "LOCKED" | "ARCHIVED";
  source_gate: "FINALIZED" | "PUBLISHED";
  direct_method: "AVERAGE_SCORE_PERCENTAGE" | "STUDENT_TARGET_RATE";
  student_target_percentage: number;
  non_numeric_student_handling: "EXCLUDE_FROM_DENOMINATOR" | "COUNT_AS_NOT_ATTAINED";
  po_aggregation_method: "WEIGHTED_AVERAGE_BY_MAPPING_STRENGTH";
  created_by?: string | null;
  created_at: string;
  bands?: { level_code: string; label: string; minimum_value: number; display_order: number }[];
  targets?: { outcome_type: string; outcome_id: string; target_metric: number }[];
}

export interface AttainmentRunRecord {
  id: string;
  institution_id: string;
  program_id: string;
  cycle_id: string;
  framework_version_id: string;
  attainment_config_id: string;
  run_version: number;
  status: "CALCULATED" | "LOCKED" | "SUPERSEDED";
  source_gate: "FINALIZED" | "PUBLISHED";
  source_fingerprint: string;
  calculated_by?: string | null;
  calculated_at: string;
  created_at: string;
  coResults?: any[];
  poResults?: any[];
  psoResults?: any[];
  studentCoResults?: any[];
}

async function logObeAuditEvent(params: {
  institutionId: string;
  action: string;
  entityType: string;
  entityId: string;
  actorId?: string;
  details?: Record<string, any>;
}) {
  try {
    await pgDb.from("academic_audit_events").insert({
      institution_id: params.institutionId,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId,
      actor_id: params.actorId || null,
      details: params.details || {}
    });
  } catch (err) {
    console.warn("[OBE Audit Error]:", err);
  }
}

// --------------------------------------------------------------------
// 1. Program & Framework Management
// --------------------------------------------------------------------
export async function listAcademicPrograms(institutionId: string): Promise<AcademicProgramRecord[]> {
  const { data, error } = await pgDb
    .from("academic_programs")
    .select("*")
    .eq("institution_id", institutionId)
    .order("code", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }
  return data || [];
}

export async function createAcademicProgram(params: {
  institutionId: string;
  department?: string;
  code: string;
  name: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<AcademicProgramRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }
  if (params.actorContext?.institutionId && params.actorContext.institutionId !== params.institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot manage other institution programs");
  }

  const { data, error } = await pgDb
    .from("academic_programs")
    .insert({
      institution_id: params.institutionId,
      department: params.department || null,
      code: params.code.trim().toUpperCase(),
      name: params.name.trim()
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("DUPLICATE_PROGRAM_CODE: Program code already exists in this institution");
    }
    throw new Error(error.message);
  }

  return data;
}

export async function createObeFramework(params: {
  institutionId: string;
  programId: string;
  regulationIdentifier: string;
  name: string;
  description?: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string };
}): Promise<ObeFrameworkRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }
  if (params.actorContext?.institutionId && params.actorContext.institutionId !== params.institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot manage other institution frameworks");
  }

  const { data, error } = await pgDb
    .from("obe_frameworks")
    .insert({
      institution_id: params.institutionId,
      program_id: params.programId,
      regulation_identifier: params.regulationIdentifier.trim().toUpperCase(),
      name: params.name.trim(),
      description: params.description || null,
      created_by: params.actorContext?.userId || null
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("DUPLICATE_FRAMEWORK: Framework already exists for this program and regulation");
    }
    throw new Error(error.message);
  }

  await createObeFrameworkVersion({ frameworkId: data.id, actorContext: params.actorContext });

  await logObeAuditEvent({
    institutionId: params.institutionId,
    action: "OBE_FRAMEWORK_CREATED",
    entityType: "obe_frameworks",
    entityId: data.id,
    actorId: params.actorContext?.userId,
    details: { name: data.name, regulation: data.regulation_identifier }
  });

  return data;
}

export async function getObeFramework(frameworkId: string, institutionId?: string): Promise<ObeFrameworkRecord> {
  const { data, error } = await pgDb
    .from("obe_frameworks")
    .select("*, academic_programs(id, name, code, department), obe_framework_versions(*)")
    .eq("id", frameworkId)
    .single();

  if (error || !data) {
    throw new Error("OBE_FRAMEWORK_NOT_FOUND: Framework not found");
  }
  if (institutionId && data.institution_id !== institutionId) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot access other institution framework");
  }
  return data;
}

export async function createObeFrameworkVersion(params: {
  frameworkId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string };
}): Promise<ObeFrameworkVersionRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data: latest } = await pgDb
    .from("obe_framework_versions")
    .select("version_number")
    .eq("framework_id", params.frameworkId)
    .order("version_number", { ascending: false })
    .limit(1);

  const nextVer = latest && latest.length > 0 ? latest[0].version_number + 1 : 1;

  const { data, error } = await pgDb
    .from("obe_framework_versions")
    .insert({
      framework_id: params.frameworkId,
      version_number: nextVer,
      status: "DRAFT",
      created_by: params.actorContext?.userId || null
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);

  await pgDb.from("obe_correlation_scales").insert([
    { framework_version_id: data.id, value: 1, label: "LOW", numeric_weight: 1.0 },
    { framework_version_id: data.id, value: 2, label: "MEDIUM", numeric_weight: 2.0 },
    { framework_version_id: data.id, value: 3, label: "HIGH", numeric_weight: 3.0 }
  ]);

  return data;
}

export async function lockObeFrameworkVersion(
  frameworkVersionId: string,
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string }
): Promise<ObeFrameworkVersionRecord> {
  if (actorContext && !actorContext.isAdmin && !actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data: version, error: fetchErr } = await pgDb
    .from("obe_framework_versions")
    .select("*, obe_frameworks!inner(institution_id)")
    .eq("id", frameworkVersionId)
    .single();

  if (fetchErr || !version) throw new Error("OBE_FRAMEWORK_NOT_FOUND: Framework version not found");
  if (actorContext?.institutionId && actorContext.institutionId !== (version.obe_frameworks as any).institution_id) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot lock other institution framework");
  }

  const { data, error } = await pgDb
    .from("obe_framework_versions")
    .update({ status: "LOCKED" })
    .eq("id", frameworkVersionId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);

  await logObeAuditEvent({
    institutionId: (version.obe_frameworks as any).institution_id,
    action: "OBE_FRAMEWORK_LOCKED",
    entityType: "obe_framework_versions",
    entityId: frameworkVersionId,
    actorId: actorContext?.userId
  });

  return data;
}

export async function activateObeFrameworkVersion(
  frameworkVersionId: string,
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string }
): Promise<ObeFrameworkVersionRecord> {
  if (actorContext && !actorContext.isAdmin && !actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { count: coCount } = await pgDb
    .from("course_outcomes")
    .select("*", { count: "exact", head: true })
    .eq("framework_version_id", frameworkVersionId);

  if (!coCount || coCount === 0) {
    throw new Error("OBE_CONFIGURATION_INCOMPLETE: Framework must define at least one Course Outcome before activation");
  }

  const { data: version, error: fetchErr } = await pgDb
    .from("obe_framework_versions")
    .select("*, obe_frameworks!inner(institution_id, id)")
    .eq("id", frameworkVersionId)
    .single();

  if (fetchErr || !version) throw new Error("OBE_FRAMEWORK_NOT_FOUND: Framework version not found");
  if (actorContext?.institutionId && actorContext.institutionId !== (version.obe_frameworks as any).institution_id) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot activate other institution framework");
  }

  await pgDb
    .from("obe_framework_versions")
    .update({ status: "ARCHIVED" })
    .eq("framework_id", (version.obe_frameworks as any).id)
    .eq("status", "ACTIVE");

  const { data, error } = await pgDb
    .from("obe_framework_versions")
    .update({ status: "ACTIVE", effective_from: new Date().toISOString() })
    .eq("id", frameworkVersionId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);

  await logObeAuditEvent({
    institutionId: (version.obe_frameworks as any).institution_id,
    action: "OBE_FRAMEWORK_ACTIVATED",
    entityType: "obe_framework_versions",
    entityId: frameworkVersionId,
    actorId: actorContext?.userId
  });

  return data;
}

// --------------------------------------------------------------------
// 2. Outcomes Management (CO, PO, PSO)
// --------------------------------------------------------------------
export async function createCourseOutcome(params: {
  frameworkVersionId: string;
  moduleId?: string;
  code: string;
  title: string;
  description?: string;
  displayOrder?: number;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<CourseOutcomeRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data, error } = await pgDb
    .from("course_outcomes")
    .insert({
      framework_version_id: params.frameworkVersionId,
      module_id: params.moduleId || null,
      code: params.code.trim().toUpperCase(),
      title: params.title.trim(),
      description: params.description || null,
      display_order: params.displayOrder || 1
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("DUPLICATE_OUTCOME_CODE: Course Outcome code already exists in this framework version");
    }
    if (error.message.includes("OBE_FRAMEWORK_LOCKED")) {
      throw new Error("OBE_FRAMEWORK_LOCKED: Cannot add outcome to locked/archived framework");
    }
    throw new Error(error.message);
  }

  return data;
}

export async function createProgramOutcome(params: {
  frameworkVersionId: string;
  code: string;
  title: string;
  description?: string;
  displayOrder?: number;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<ProgramOutcomeRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data, error } = await pgDb
    .from("program_outcomes")
    .insert({
      framework_version_id: params.frameworkVersionId,
      code: params.code.trim().toUpperCase(),
      title: params.title.trim(),
      description: params.description || null,
      display_order: params.displayOrder || 1
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("DUPLICATE_OUTCOME_CODE: Program Outcome code already exists in this framework version");
    }
    if (error.message.includes("OBE_FRAMEWORK_LOCKED")) {
      throw new Error("OBE_FRAMEWORK_LOCKED: Cannot add outcome to locked/archived framework");
    }
    throw new Error(error.message);
  }

  return data;
}

export async function createProgramSpecificOutcome(params: {
  frameworkVersionId: string;
  code: string;
  title: string;
  description?: string;
  displayOrder?: number;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<ProgramSpecificOutcomeRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data, error } = await pgDb
    .from("program_specific_outcomes")
    .insert({
      framework_version_id: params.frameworkVersionId,
      code: params.code.trim().toUpperCase(),
      title: params.title.trim(),
      description: params.description || null,
      display_order: params.displayOrder || 1
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("DUPLICATE_OUTCOME_CODE: PSO code already exists in this framework version");
    }
    if (error.message.includes("OBE_FRAMEWORK_LOCKED")) {
      throw new Error("OBE_FRAMEWORK_LOCKED: Cannot add outcome to locked/archived framework");
    }
    throw new Error(error.message);
  }

  return data;
}

// --------------------------------------------------------------------
// 3. Mappings (Criterion->CO, CO->PO, CO->PSO)
// --------------------------------------------------------------------
export async function configureCorrelationScale(params: {
  frameworkVersionId: string;
  value: number;
  label: string;
  numericWeight: number;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}) {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data, error } = await pgDb
    .from("obe_correlation_scales")
    .upsert({
      framework_version_id: params.frameworkVersionId,
      value: params.value,
      label: params.label.trim(),
      numeric_weight: params.numericWeight
    }, { onConflict: "framework_version_id,value" })
    .select("*")
    .single();

  if (error) {
    if (error.message.includes("OBE_FRAMEWORK_LOCKED")) {
      throw new Error("OBE_FRAMEWORK_LOCKED: Cannot modify correlation scale of locked framework");
    }
    throw new Error(error.message);
  }
  return data;
}

export async function configureCriterionCoMappings(params: {
  frameworkVersionId: string;
  mappings: {
    policyVersionId?: string;
    componentId?: string;
    rubricVersionId?: string;
    criterionId: string;
    courseOutcomeId: string;
    mappingWeight: number;
  }[];
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<{ count: number }> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const critWeights: Record<string, number> = {};
  for (const m of params.mappings) {
    if (m.mappingWeight <= 0 || m.mappingWeight > 1.0) {
      throw new Error("INVALID_MAPPING_WEIGHT: Mapping weight must be strictly > 0 and <= 1.0");
    }
    critWeights[m.criterionId] = (critWeights[m.criterionId] || 0) + m.mappingWeight;
  }

  for (const [critId, totalWeight] of Object.entries(critWeights)) {
    if (Math.round(totalWeight * 10000) / 10000 > 1.0) {
      throw new Error("INVALID_MAPPING_WEIGHT: Sum of mapping weights for criterion " + critId + " exceeds 1.0");
    }
  }

  const inserts = params.mappings.map(m => ({
    framework_version_id: params.frameworkVersionId,
    policy_version_id: m.policyVersionId || null,
    component_id: m.componentId || null,
    rubric_version_id: m.rubricVersionId || null,
    criterion_id: m.criterionId,
    course_outcome_id: m.courseOutcomeId,
    mapping_weight: m.mappingWeight
  }));

  const { error } = await pgDb
    .from("obe_criterion_co_mappings")
    .upsert(inserts, { onConflict: "framework_version_id,criterion_id,course_outcome_id" });

  if (error) {
    if (error.message.includes("OBE_FRAMEWORK_LOCKED")) {
      throw new Error("OBE_FRAMEWORK_LOCKED: Cannot modify mappings of locked framework");
    }
    throw new Error(error.message);
  }

  return { count: inserts.length };
}

export async function configureCoPoMappings(params: {
  frameworkVersionId: string;
  mappings: {
    courseOutcomeId: string;
    programOutcomeId: string;
    mappingStrength: number;
  }[];
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<{ count: number }> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data: scales } = await pgDb
    .from("obe_correlation_scales")
    .select("value")
    .eq("framework_version_id", params.frameworkVersionId);

  const allowedValues = new Set((scales || []).map((s: any) => s.value));

  for (const m of params.mappings) {
    if (!allowedValues.has(m.mappingStrength)) {
      throw new Error("INVALID_CORRELATION_STRENGTH: Strength " + m.mappingStrength + " is not in configured correlation scale");
    }
  }

  const inserts = params.mappings.map(m => ({
    framework_version_id: params.frameworkVersionId,
    course_outcome_id: m.courseOutcomeId,
    program_outcome_id: m.programOutcomeId,
    mapping_strength: m.mappingStrength
  }));

  const { error } = await pgDb
    .from("obe_co_po_mappings")
    .upsert(inserts, { onConflict: "framework_version_id,course_outcome_id,program_outcome_id" });

  if (error) {
    if (error.message.includes("OBE_FRAMEWORK_LOCKED")) {
      throw new Error("OBE_FRAMEWORK_LOCKED: Cannot modify mappings of locked framework");
    }
    throw new Error(error.message);
  }

  return { count: inserts.length };
}

export async function configureCoPsoMappings(params: {
  frameworkVersionId: string;
  mappings: {
    courseOutcomeId: string;
    programSpecificOutcomeId: string;
    mappingStrength: number;
  }[];
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<{ count: number }> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data: scales } = await pgDb
    .from("obe_correlation_scales")
    .select("value")
    .eq("framework_version_id", params.frameworkVersionId);

  const allowedValues = new Set((scales || []).map((s: any) => s.value));

  for (const m of params.mappings) {
    if (!allowedValues.has(m.mappingStrength)) {
      throw new Error("INVALID_CORRELATION_STRENGTH: Strength " + m.mappingStrength + " is not in configured correlation scale");
    }
  }

  const inserts = params.mappings.map(m => ({
    framework_version_id: params.frameworkVersionId,
    course_outcome_id: m.courseOutcomeId,
    program_specific_outcome_id: m.programSpecificOutcomeId,
    mapping_strength: m.mappingStrength
  }));

  const { error } = await pgDb
    .from("obe_co_pso_mappings")
    .upsert(inserts, { onConflict: "framework_version_id,course_outcome_id,program_specific_outcome_id" });

  if (error) {
    if (error.message.includes("OBE_FRAMEWORK_LOCKED")) {
      throw new Error("OBE_FRAMEWORK_LOCKED: Cannot modify mappings of locked framework");
    }
    throw new Error(error.message);
  }

  return { count: inserts.length };
}

// --------------------------------------------------------------------
// 4. Attainment Methodology & Configuration
// --------------------------------------------------------------------
export async function createAttainmentConfig(params: {
  institutionId: string;
  programId: string;
  frameworkVersionId: string;
  sourceGate?: "FINALIZED" | "PUBLISHED";
  directMethod?: "AVERAGE_SCORE_PERCENTAGE" | "STUDENT_TARGET_RATE";
  studentTargetPercentage?: number;
  nonNumericStudentHandling?: "EXCLUDE_FROM_DENOMINATOR" | "COUNT_AS_NOT_ATTAINED";
  poAggregationMethod?: "WEIGHTED_AVERAGE_BY_MAPPING_STRENGTH";
  bands?: { levelCode: string; label: string; minimumValue: number; displayOrder?: number }[];
  targets?: { outcomeType: "COURSE_OUTCOME" | "PROGRAM_OUTCOME" | "PROGRAM_SPECIFIC_OUTCOME"; outcomeId: string; targetMetric: number }[];
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string };
}): Promise<AttainmentConfigRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const bands = params.bands || [
    { levelCode: "Level 1", label: "Marginal Attainment", minimumValue: 50.0, displayOrder: 1 },
    { levelCode: "Level 2", label: "Moderate Attainment", minimumValue: 65.0, displayOrder: 2 },
    { levelCode: "Level 3", label: "Substantial Attainment", minimumValue: 80.0, displayOrder: 3 }
  ];

  for (let i = 0; i < bands.length; i++) {
    for (let j = i + 1; j < bands.length; j++) {
      if (bands[i].minimumValue === bands[j].minimumValue) {
        throw new Error("ATTAINMENT_BANDS_INVALID: Attainment level minimum values must not overlap");
      }
    }
  }

  const { data: latest } = await pgDb
    .from("obe_attainment_configs")
    .select("version_number")
    .eq("framework_version_id", params.frameworkVersionId)
    .order("version_number", { ascending: false })
    .limit(1);

  const nextVer = latest && latest.length > 0 ? latest[0].version_number + 1 : 1;

  const { data, error } = await pgDb
    .from("obe_attainment_configs")
    .insert({
      institution_id: params.institutionId,
      program_id: params.programId,
      framework_version_id: params.frameworkVersionId,
      version_number: nextVer,
      status: "ACTIVE",
      source_gate: params.sourceGate || "FINALIZED",
      direct_method: params.directMethod || "AVERAGE_SCORE_PERCENTAGE",
      student_target_percentage: params.studentTargetPercentage !== undefined ? params.studentTargetPercentage : 60.0,
      non_numeric_student_handling: params.nonNumericStudentHandling || "EXCLUDE_FROM_DENOMINATOR",
      po_aggregation_method: params.poAggregationMethod || "WEIGHTED_AVERAGE_BY_MAPPING_STRENGTH",
      created_by: params.actorContext?.userId || null
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);

  const bandInserts = bands.map((b, idx) => ({
    attainment_config_id: data.id,
    level_code: b.levelCode,
    label: b.label,
    minimum_value: b.minimumValue,
    display_order: b.displayOrder !== undefined ? b.displayOrder : idx + 1
  }));
  await pgDb.from("obe_attainment_level_bands").insert(bandInserts);

  if (params.targets && params.targets.length > 0) {
    const targetInserts = params.targets.map(t => ({
      attainment_config_id: data.id,
      outcome_type: t.outcomeType,
      outcome_id: t.outcomeId,
      target_metric: t.targetMetric
    }));
    await pgDb.from("obe_outcome_targets").insert(targetInserts);
  }

  return { ...data, bands: bandInserts, targets: params.targets || [] };
}

// --------------------------------------------------------------------
// 5. Attainment Readiness & Calculation Engine
// --------------------------------------------------------------------
export async function getAttainmentReadiness(params: {
  institutionId: string;
  programId: string;
  cycleId: string;
  frameworkVersionId: string;
  attainmentConfigId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string };
}): Promise<{
  isReady: boolean;
  status: "READY" | "BLOCKED";
  blockingReasons: string[];
  finalizedCount: number;
  publishedCount: number;
  unmappedCriteriaCount: number;
}> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const blockingReasons: string[] = [];

  const { data: config } = await pgDb
    .from("obe_attainment_configs")
    .select("*")
    .eq("id", params.attainmentConfigId)
    .single();

  if (!config) {
    return {
      isReady: false,
      status: "BLOCKED",
      blockingReasons: ["OBE_CONFIGURATION_NOT_FOUND"],
      finalizedCount: 0,
      publishedCount: 0,
      unmappedCriteriaCount: 0
    };
  }

  const { data: finalizations } = await pgDb
    .from("evaluation_result_finalizations")
    .select("id, project_id, result_version_id, decision_status, is_current")
    .eq("cycle_id", params.cycleId)
    .eq("institution_id", params.institutionId)
    .eq("is_current", true)
    .eq("decision_status", "FINALIZED");

  const { data: publications } = await pgDb
    .from("evaluation_result_publications")
    .select("id, project_id, finalization_id, status")
    .eq("cycle_id", params.cycleId)
    .eq("institution_id", params.institutionId)
    .eq("status", "PUBLISHED");

  const finalizedCount = finalizations?.length || 0;
  const publishedCount = publications?.length || 0;

  if (config.source_gate === "PUBLISHED" && publishedCount === 0) {
    blockingReasons.push("RESULT_NOT_PUBLISHED: No published official results available for this cycle");
  } else if (config.source_gate === "FINALIZED" && finalizedCount === 0) {
    blockingReasons.push("RESULT_NOT_FINALIZED: No finalized official results available for this cycle");
  }

  const { data: mappings } = await pgDb
    .from("obe_criterion_co_mappings")
    .select("criterion_id")
    .eq("framework_version_id", params.frameworkVersionId);

  const mappedCritCount = mappings?.length || 0;
  if (mappedCritCount === 0) {
    blockingReasons.push("CRITERION_MAPPING_INCOMPLETE: No rubric criteria mapped to Course Outcomes in framework");
  }

  const isReady = blockingReasons.length === 0;
  return {
    isReady,
    status: isReady ? "READY" : "BLOCKED",
    blockingReasons,
    finalizedCount,
    publishedCount,
    unmappedCriteriaCount: 0
  };
}

export async function calculateAttainmentRun(params: {
  institutionId: string;
  programId: string;
  cycleId: string;
  frameworkVersionId: string;
  attainmentConfigId: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string };
}): Promise<AttainmentRunRecord> {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data: config, error: cfgErr } = await pgDb
    .from("obe_attainment_configs")
    .select("*, obe_attainment_level_bands(*), obe_outcome_targets(*)")
    .eq("id", params.attainmentConfigId)
    .single();

  if (cfgErr || !config) throw new Error("OBE_CONFIGURATION_NOT_FOUND");

  let eligibleResultVersions: { id: string; project_id: string; version_number: number }[] = [];

  if (config.source_gate === "PUBLISHED") {
    const { data: pubs } = await pgDb
      .from("evaluation_result_publications")
      .select("project_id, evaluation_result_finalizations!inner(result_version_id, is_current, decision_status)")
      .eq("cycle_id", params.cycleId)
      .eq("institution_id", params.institutionId)
      .eq("status", "PUBLISHED");

    if (!pubs || pubs.length === 0) {
      throw new Error("RESULT_NOT_PUBLISHED: Source gate requires published results");
    }

    eligibleResultVersions = pubs.map((p: any) => ({
      id: (p.evaluation_result_finalizations as any).result_version_id,
      project_id: p.project_id,
      version_number: 1
    }));
  } else {
    const { data: fins } = await pgDb
      .from("evaluation_result_finalizations")
      .select("project_id, result_version_id, is_current, decision_status")
      .eq("cycle_id", params.cycleId)
      .eq("institution_id", params.institutionId)
      .eq("is_current", true)
      .eq("decision_status", "FINALIZED");

    if (!fins || fins.length === 0) {
      throw new Error("RESULT_NOT_FINALIZED: Source gate requires finalized results");
    }

    eligibleResultVersions = fins.map((f: any) => ({
      id: f.result_version_id,
      project_id: f.project_id,
      version_number: 1
    }));
  }

  const { data: cos } = await pgDb
    .from("course_outcomes")
    .select("*")
    .eq("framework_version_id", params.frameworkVersionId)
    .order("display_order", { ascending: true });

  const { data: pos } = await pgDb
    .from("program_outcomes")
    .select("*")
    .eq("framework_version_id", params.frameworkVersionId)
    .order("display_order", { ascending: true });

  const { data: psos } = await pgDb
    .from("program_specific_outcomes")
    .select("*")
    .eq("framework_version_id", params.frameworkVersionId)
    .order("display_order", { ascending: true });

  const { data: critMappings } = await pgDb
    .from("obe_criterion_co_mappings")
    .select("*")
    .eq("framework_version_id", params.frameworkVersionId);

  const { data: coPoMappings } = await pgDb
    .from("obe_co_po_mappings")
    .select("*")
    .eq("framework_version_id", params.frameworkVersionId);

  const { data: coPsoMappings } = await pgDb
    .from("obe_co_pso_mappings")
    .select("*")
    .eq("framework_version_id", params.frameworkVersionId);

  if (!cos || cos.length === 0) {
    throw new Error("OBE_CONFIGURATION_INCOMPLETE: No Course Outcomes in framework");
  }
  if (!critMappings || critMappings.length === 0) {
    throw new Error("CRITERION_MAPPING_INCOMPLETE: No criterion mappings configured");
  }

  const rvIdsSorted = eligibleResultVersions.map((r: any) => r.id).sort().join(",");
  const critMapSorted = critMappings.map((m: any) => m.criterion_id + ":" + m.course_outcome_id + ":" + m.mapping_weight).sort().join(";");
  const coPoSorted = (coPoMappings || []).map((m: any) => m.course_outcome_id + ":" + m.program_outcome_id + ":" + m.mapping_strength).sort().join(";");
  const coPsoSorted = (coPsoMappings || []).map((m: any) => m.course_outcome_id + ":" + m.program_specific_outcome_id + ":" + m.mapping_strength).sort().join(";");

  const rawFingerprint = "FW:" + params.frameworkVersionId + "|CFG:" + params.attainmentConfigId + "|CYC:" + params.cycleId + "|RVS:" + rvIdsSorted + "|CRIT:" + critMapSorted + "|COPO:" + coPoSorted + "|COPSO:" + coPsoSorted;
  
  const sourceFingerprint = crypto.createHash("sha256").update(rawFingerprint).digest("hex");

  const { data: existingRun } = await pgDb
    .from("obe_attainment_runs")
    .select("*")
    .eq("source_fingerprint", sourceFingerprint)
    .eq("cycle_id", params.cycleId)
    .limit(1);

  if (existingRun && existingRun.length > 0) {
    return getAttainmentRun(existingRun[0].id);
  }

  const critMapByCritId: Record<string, { coId: string; weight: number }[]> = {};
  for (const m of critMappings) {
    if (!critMapByCritId[m.criterion_id]) critMapByCritId[m.criterion_id] = [];
    critMapByCritId[m.criterion_id].push({ coId: m.course_outcome_id, weight: Number(m.mapping_weight) });
  }

  const studentCoScores: Record<string, Record<string, { weightedPctSum: number; weightSum: number; status: string }>> = {};

  for (const rv of eligibleResultVersions) {
    const { data: rvStudents } = await pgDb
      .from("evaluation_result_students")
      .select("roster_member_id, result_status")
      .eq("result_version_id", rv.id);

    const { data: allCriteria } = await pgDb
      .from("academic_evaluation_criteria")
      .select("id, max_marks");
    const critMaxMap: Record<string, number> = {};
    for (const c of allCriteria || []) {
      critMaxMap[c.id] = Number(c.max_marks) || 100;
    }

    const { data: rvComponents } = await pgDb
      .from("evaluation_result_components")
      .select("source_type, source_record_id")
      .eq("result_version_id", rv.id);

    for (const st of rvStudents || []) {
      if (!studentCoScores[st.roster_member_id]) {
        studentCoScores[st.roster_member_id] = {};
        for (const co of cos) {
          studentCoScores[st.roster_member_id][co.id] = {
            weightedPctSum: 0,
            weightSum: 0,
            status: st.result_status || "CALCULATED"
          };
        }
      }
    }

    for (const comp of rvComponents || []) {
      if (comp.source_type === "EVALUATOR_SUBMISSION") {
        const { data: scores } = await pgDb
          .from("evaluation_scores")
          .select("criterion_id, score, roster_member_id")
          .eq("submission_id", comp.source_record_id);

        for (const sc of scores || []) {
          const mappingsForCrit = critMapByCritId[sc.criterion_id];
          if (!mappingsForCrit) continue;

          const maxScore = critMaxMap[sc.criterion_id] || 100;
          const scoreVal = Number(sc.score) || 0;
          const pct = (scoreVal / maxScore) * 100.0;

          const targetStudents = sc.roster_member_id
            ? [sc.roster_member_id]
            : (rvStudents || []).map((s: any) => s.roster_member_id);

          for (const sId of targetStudents) {
            if (!studentCoScores[sId]) continue;
            for (const mapItem of mappingsForCrit) {
              const current = studentCoScores[sId][mapItem.coId];
              if (current && current.status !== "ABSENT" && current.status !== "WITHHELD" && current.status !== "INCOMPLETE") {
                current.weightedPctSum += pct * mapItem.weight;
                current.weightSum += mapItem.weight;
              }
            }
          }
        }
      } else if (comp.source_type === "PANEL_RESULT") {
        const { data: panelScores } = await pgDb
          .from("evaluation_panel_result_scores")
          .select("criterion_id, aggregated_score, max_score");

        for (const ps of panelScores || []) {
          const mappingsForCrit = critMapByCritId[ps.criterion_id];
          if (!mappingsForCrit) continue;

          const maxScore = Number(ps.max_score) || 1;
          const scoreVal = Number(ps.aggregated_score) || 0;
          const pct = (scoreVal / maxScore) * 100.0;

          for (const st of rvStudents || []) {
            if (!studentCoScores[st.roster_member_id]) continue;
            for (const mapItem of mappingsForCrit) {
              const current = studentCoScores[st.roster_member_id][mapItem.coId];
              if (current && current.status !== "ABSENT" && current.status !== "WITHHELD" && current.status !== "INCOMPLETE") {
                current.weightedPctSum += pct * mapItem.weight;
                current.weightSum += mapItem.weight;
              }
            }
          }
        }
      } else if (comp.source_type === "SUPERVISOR" || comp.source_type === "SUPERVISOR_EVALUATION") {
        const { data: supScores } = await pgDb
          .from("academic_student_evaluation_scores")
          .select("criterion_id, score, student_evaluation_id, academic_student_evaluations!inner(roster_member_id)")
          .eq("academic_student_evaluations.project_evaluation_id", comp.source_record_id);

        for (const ss of supScores || []) {
          const mappingsForCrit = critMapByCritId[ss.criterion_id];
          if (!mappingsForCrit) continue;

          const rosterMemberId = (ss.academic_student_evaluations as any)?.roster_member_id;
          if (!rosterMemberId || !studentCoScores[rosterMemberId]) continue;

          const scoreVal = Number(ss.score) || 0;
          const maxScore = critMaxMap[ss.criterion_id] || 20;
          const pct = (scoreVal / maxScore) * 100.0;

          for (const mapItem of mappingsForCrit) {
            const current = studentCoScores[rosterMemberId][mapItem.coId];
            if (current && current.status !== "ABSENT" && current.status !== "WITHHELD" && current.status !== "INCOMPLETE") {
              current.weightedPctSum += pct * mapItem.weight;
              current.weightSum += mapItem.weight;
            }
          }
        }
      }
    }
  }

  const { data: prevRuns } = await pgDb
    .from("obe_attainment_runs")
    .select("run_version")
    .eq("institution_id", params.institutionId)
    .eq("program_id", params.programId)
    .eq("cycle_id", params.cycleId)
    .order("run_version", { ascending: false })
    .limit(1);

  const nextRunVersion = prevRuns && prevRuns.length > 0 ? prevRuns[0].run_version + 1 : 1;

  await pgDb
    .from("obe_attainment_runs")
    .update({ status: "SUPERSEDED" })
    .eq("institution_id", params.institutionId)
    .eq("program_id", params.programId)
    .eq("cycle_id", params.cycleId)
    .eq("status", "CALCULATED");

  const { data: run, error: runErr } = await pgDb
    .from("obe_attainment_runs")
    .insert({
      institution_id: params.institutionId,
      program_id: params.programId,
      cycle_id: params.cycleId,
      framework_version_id: params.frameworkVersionId,
      attainment_config_id: params.attainmentConfigId,
      run_version: nextRunVersion,
      status: "CALCULATED",
      source_gate: config.source_gate,
      source_fingerprint: sourceFingerprint,
      calculated_by: params.actorContext?.userId || null
    })
    .select("*")
    .single();

  if (runErr) throw new Error(runErr.message);

  const studentCoInserts: any[] = [];
  const coMetrics: Record<string, { directMetric: number; eligible: number; included: number; excluded: number }> = {};

  const bands = config.obe_attainment_level_bands || [];
  bands.sort((a: any, b: any) => Number(b.minimum_value) - Number(a.minimum_value));

  function getLevelForMetric(metric: number): string {
    for (const b of bands) {
      if (metric >= Number(b.minimum_value)) {
        return b.level_code;
      }
    }
    return "Level 0";
  }

  const studentTargetPct = Number(config.student_target_percentage) || 60.0;

  for (const co of cos) {
    let includedCount = 0;
    let excludedCount = 0;
    let attainedStudentCount = 0;
    let studentScoreSum = 0;

    for (const [studentId, coMap] of Object.entries(studentCoScores)) {
      const coData = coMap[co.id];
      if (!coData) continue;
      if (coData.status === "CALCULATED" && coData.weightSum === 0) continue;

      let numericPct: number | null = null;
      let attained: boolean | null = null;

      if (coData.status === "ABSENT" || coData.status === "WITHHELD" || coData.status === "INCOMPLETE") {
        if (config.non_numeric_student_handling === "COUNT_AS_NOT_ATTAINED") {
          includedCount++;
          numericPct = 0;
          attained = false;
        } else {
          excludedCount++;
          numericPct = null;
          attained = null;
        }
      } else {
        includedCount++;
        const totalWeight = coData.weightSum > 0 ? coData.weightSum : 1;
        numericPct = Math.round((coData.weightedPctSum / totalWeight) * 100) / 100;
        attained = numericPct >= studentTargetPct;
        if (attained) attainedStudentCount++;
        studentScoreSum += numericPct;
      }

      studentCoInserts.push({
        attainment_run_id: run.id,
        roster_member_id: studentId,
        course_outcome_id: co.id,
        status: coData.status,
        numeric_score_percentage: numericPct,
        attained: attained
      });
    }

    const eligibleCount = includedCount + excludedCount;
    let directMetric = 0;
    if (includedCount > 0) {
      if (config.direct_method === "STUDENT_TARGET_RATE") {
        directMetric = Math.round((attainedStudentCount / includedCount) * 10000) / 100;
      } else {
        directMetric = Math.round((studentScoreSum / includedCount) * 100) / 100;
      }
    }

    coMetrics[co.id] = { directMetric, eligible: eligibleCount, included: includedCount, excluded: excludedCount };
  }

  if (studentCoInserts.length > 0) {
    const chunkSize = 200;
    for (let i = 0; i < studentCoInserts.length; i += chunkSize) {
      await pgDb.from("obe_student_co_results").insert(studentCoInserts.slice(i, i + chunkSize));
    }
  }

  const targets = config.obe_outcome_targets || [];
  const coTargetMap: Record<string, number> = {};
  for (const t of targets) {
    if (t.outcome_type === "COURSE_OUTCOME") coTargetMap[t.outcome_id] = Number(t.target_metric);
  }

  const coAttainmentInserts: any[] = [];
  for (const co of cos) {
    const m = coMetrics[co.id];
    const target = coTargetMap[co.id] !== undefined ? coTargetMap[co.id] : null;
    const gap = target !== null ? Math.round((target - m.directMetric) * 100) / 100 : null;
    const targetMet = target !== null ? (m.directMetric >= target) : null;
    const level = getLevelForMetric(m.directMetric);

    coAttainmentInserts.push({
      attainment_run_id: run.id,
      course_outcome_id: co.id,
      eligible_student_count: m.eligible,
      included_student_count: m.included,
      excluded_student_count: m.excluded,
      direct_metric: m.directMetric,
      attainment_level: level,
      target_metric: target,
      target_met: targetMet,
      gap: gap
    });
  }
  await pgDb.from("obe_co_attainment_results").insert(coAttainmentInserts);

  const poTargetMap: Record<string, number> = {};
  for (const t of targets) {
    if (t.outcome_type === "PROGRAM_OUTCOME") poTargetMap[t.outcome_id] = Number(t.target_metric);
  }

  const poAttainmentInserts: any[] = [];
  for (const po of pos || []) {
    const mappingsForPo = (coPoMappings || []).filter((m: any) => m.program_outcome_id === po.id);
    let weightedSum = 0;
    let strengthSum = 0;
    const contributingCos: any[] = [];

    for (const m of mappingsForPo) {
      const coMetric = coMetrics[m.course_outcome_id]?.directMetric || 0;
      const coObj = cos.find((c: any) => c.id === m.course_outcome_id);
      const strength = Number(m.mapping_strength);

      weightedSum += coMetric * strength;
      strengthSum += strength;

      contributingCos.push({
        coCode: coObj?.code || "CO",
        coMetric,
        mappingStrength: strength,
        weightedContribution: Math.round(coMetric * strength * 100) / 100
      });
    }

    const poMetric = strengthSum > 0 ? Math.round((weightedSum / strengthSum) * 100) / 100 : 0;
    const target = poTargetMap[po.id] !== undefined ? poTargetMap[po.id] : null;
    const gap = target !== null ? Math.round((target - poMetric) * 100) / 100 : null;
    const targetMet = target !== null ? (poMetric >= target) : null;
    const level = getLevelForMetric(poMetric);

    poAttainmentInserts.push({
      attainment_run_id: run.id,
      program_outcome_id: po.id,
      attainment_metric: poMetric,
      attainment_level: level,
      target_metric: target,
      target_met: targetMet,
      gap: gap,
      contributing_cos: contributingCos
    });
  }
  if (poAttainmentInserts.length > 0) {
    await pgDb.from("obe_po_attainment_results").insert(poAttainmentInserts);
  }

  const psoTargetMap: Record<string, number> = {};
  for (const t of targets) {
    if (t.outcome_type === "PROGRAM_SPECIFIC_OUTCOME") psoTargetMap[t.outcome_id] = Number(t.target_metric);
  }

  const psoAttainmentInserts: any[] = [];
  for (const pso of psos || []) {
    const mappingsForPso = (coPsoMappings || []).filter((m: any) => m.program_specific_outcome_id === pso.id);
    let weightedSum = 0;
    let strengthSum = 0;
    const contributingCos: any[] = [];

    for (const m of mappingsForPso) {
      const coMetric = coMetrics[m.course_outcome_id]?.directMetric || 0;
      const coObj = cos.find((c: any) => c.id === m.course_outcome_id);
      const strength = Number(m.mapping_strength);

      weightedSum += coMetric * strength;
      strengthSum += strength;

      contributingCos.push({
        coCode: coObj?.code || "CO",
        coMetric,
        mappingStrength: strength,
        weightedContribution: Math.round(coMetric * strength * 100) / 100
      });
    }

    const psoMetric = strengthSum > 0 ? Math.round((weightedSum / strengthSum) * 100) / 100 : 0;
    const target = psoTargetMap[pso.id] !== undefined ? psoTargetMap[pso.id] : null;
    const gap = target !== null ? Math.round((target - psoMetric) * 100) / 100 : null;
    const targetMet = target !== null ? (psoMetric >= target) : null;
    const level = getLevelForMetric(psoMetric);

    psoAttainmentInserts.push({
      attainment_run_id: run.id,
      program_specific_outcome_id: pso.id,
      attainment_metric: psoMetric,
      attainment_level: level,
      target_metric: target,
      target_met: targetMet,
      gap: gap,
      contributing_cos: contributingCos
    });
  }
  if (psoAttainmentInserts.length > 0) {
    await pgDb.from("obe_pso_attainment_results").insert(psoAttainmentInserts);
  }

  await logObeAuditEvent({
    institutionId: params.institutionId,
    action: "OBE_ATTAINMENT_RUN_CALCULATED",
    entityType: "obe_attainment_runs",
    entityId: run.id,
    actorId: params.actorContext?.userId,
    details: { runVersion: run.run_version, cycleId: params.cycleId }
  });

  return getAttainmentRun(run.id);
}

export async function lockAttainmentRun(
  runId: string,
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string }
): Promise<AttainmentRunRecord> {
  if (actorContext && !actorContext.isAdmin && !actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data: run, error: fetchErr } = await pgDb
    .from("obe_attainment_runs")
    .select("*, institutions!inner(id)")
    .eq("id", runId)
    .single();

  if (fetchErr || !run) throw new Error("ATTAINMENT_RUN_NOT_FOUND");
  if (actorContext?.institutionId && actorContext.institutionId !== run.institution_id) {
    throw new Error("FORBIDDEN_INSTITUTION: Cannot lock other institution run");
  }

  const { data, error } = await pgDb
    .from("obe_attainment_runs")
    .update({ status: "LOCKED" })
    .eq("id", runId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);

  await logObeAuditEvent({
    institutionId: run.institution_id,
    action: "OBE_ATTAINMENT_RUN_LOCKED",
    entityType: "obe_attainment_runs",
    entityId: runId,
    actorId: actorContext?.userId
  });

  return data;
}

export async function getAttainmentRun(runId: string): Promise<AttainmentRunRecord> {
  const { data: run, error } = await pgDb
    .from("obe_attainment_runs")
    .select("*")
    .eq("id", runId)
    .single();

  if (error || !run) throw new Error("ATTAINMENT_RUN_NOT_FOUND");

  const { data: coResults } = await pgDb
    .from("obe_co_attainment_results")
    .select("*, course_outcomes!inner(code, title, display_order)")
    .eq("attainment_run_id", runId)
    .order("course_outcomes(display_order)", { ascending: true });

  const { data: poResults } = await pgDb
    .from("obe_po_attainment_results")
    .select("*, program_outcomes!inner(code, title, display_order)")
    .eq("attainment_run_id", runId)
    .order("program_outcomes(display_order)", { ascending: true });

  const { data: psoResults } = await pgDb
    .from("obe_pso_attainment_results")
    .select("*, program_specific_outcomes!inner(code, title, display_order)")
    .eq("attainment_run_id", runId)
    .order("program_specific_outcomes(display_order)", { ascending: true });

  const { data: studentCoResults } = await pgDb
    .from("obe_student_co_results")
    .select("*")
    .eq("attainment_run_id", runId);

  return {
    ...run,
    coResults: coResults || [],
    poResults: poResults || [],
    psoResults: psoResults || [],
    studentCoResults: studentCoResults || []
  };
}

// --------------------------------------------------------------------
// 6. Continuous Improvement Actions
// --------------------------------------------------------------------
export async function createImprovementAction(params: {
  institutionId: string;
  programId: string;
  cycleId: string;
  attainmentRunId: string;
  outcomeType: "COURSE_OUTCOME" | "PROGRAM_OUTCOME" | "PROGRAM_SPECIFIC_OUTCOME";
  outcomeId: string;
  gapSummary: string;
  actionDescription: string;
  ownerText?: string;
  targetDate?: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string };
}) {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data, error } = await pgDb
    .from("obe_improvement_actions")
    .insert({
      institution_id: params.institutionId,
      program_id: params.programId,
      cycle_id: params.cycleId,
      attainment_run_id: params.attainmentRunId,
      outcome_type: params.outcomeType,
      outcome_id: params.outcomeId,
      gap_summary: params.gapSummary.trim(),
      action_description: params.actionDescription.trim(),
      owner_text: params.ownerText || null,
      target_date: params.targetDate || null,
      status: "OPEN",
      created_by: params.actorContext?.userId || null
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);

  await logObeAuditEvent({
    institutionId: params.institutionId,
    action: "OBE_IMPROVEMENT_ACTION_CREATED",
    entityType: "obe_improvement_actions",
    entityId: data.id,
    actorId: params.actorContext?.userId
  });

  return data;
}

export async function updateImprovementActionStatus(params: {
  actionId: string;
  status: "OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  completionNotes?: string;
  actorContext?: { isAdmin: boolean; isSuperAdmin?: boolean; institutionId?: string; userId?: string };
}) {
  if (params.actorContext && !params.actorContext.isAdmin && !params.actorContext.isSuperAdmin) {
    throw new Error("FORBIDDEN_INSTITUTION: Academic Admin required");
  }

  const { data, error } = await pgDb
    .from("obe_improvement_actions")
    .update({
      status: params.status,
      completion_notes: params.completionNotes || null,
      updated_at: new Date().toISOString()
    })
    .eq("id", params.actionId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);

  return data;
}

// --------------------------------------------------------------------
// 7. Historical Comparison
// --------------------------------------------------------------------
export async function compareHistoricalAttainmentRuns(runIds: string[]) {
  if (!runIds || runIds.length < 2) {
    throw new Error("At least two attainment runs required for comparison");
  }

  const runs: AttainmentRunRecord[] = [];
  for (const id of runIds) {
    const r = await getAttainmentRun(id);
    runs.push(r);
  }

  const fwVersionIds = new Set(runs.map(r => r.framework_version_id));
  const isCompatible = fwVersionIds.size === 1;

  return {
    isCompatible,
    warning: isCompatible ? null : "FRAMEWORK_VERSION_CHANGED: Attainment runs originate from different framework versions",
    runs: runs.map(r => ({
      runId: r.id,
      runVersion: r.run_version,
      cycleId: r.cycle_id,
      frameworkVersionId: r.framework_version_id,
      status: r.status,
      calculatedAt: r.calculated_at,
      coMetrics: (r.coResults || []).map((c: any) => ({
        code: c.course_outcomes?.code,
        directMetric: c.direct_metric,
        level: c.attainment_level,
        gap: c.gap,
        targetMet: c.target_met
      })),
      poMetrics: (r.poResults || []).map((p: any) => ({
        code: p.program_outcomes?.code,
        attainmentMetric: p.attainment_metric,
        level: p.attainment_level,
        gap: p.gap,
        targetMet: p.target_met
      })),
      psoMetrics: (r.psoResults || []).map((ps: any) => ({
        code: ps.program_specific_outcomes?.code,
        attainmentMetric: ps.attainment_metric,
        level: ps.attainment_level,
        gap: ps.gap,
        targetMet: ps.target_met
      }))
    }))
  };
}
