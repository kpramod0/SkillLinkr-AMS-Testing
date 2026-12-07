"use client";

import React, { useState, useEffect } from "react";
import { BulkEvaluatorAssignmentsModal } from "./BulkEvaluatorAssignmentsModal";
import { 
  Briefcase, Plus, Filter, CheckCircle2, AlertCircle, 
  RefreshCw, Clock, Calendar, Lock, ShieldAlert, Eye, 
  UserCheck, AlertTriangle, ArrowRight, X, ChevronRight,
  User, Award, FileText, Check, Shield, Layers, Building2, Search, Sparkles,
  Download, Upload, Loader2, ShieldCheck, Shuffle, FileSpreadsheet
} from "lucide-react";

interface AssignmentRow {
  id: string;
  cycleId?: string;
  institutionName: string;
  cycleName: string;
  projectCode: string;
  teamName: string;
  supervisorEmail: string;
  evaluatorName: string;
  evaluatorInstitution: string;
  evaluatorDepartment: string | null;
  evaluatorDesignation: string | null;
  componentName: string;
  componentType: string;
  maximumContribution: number;
  policyVersion: number;
  assignedRosterVersion: number;
  currentRosterVersion: number;
  hasRosterMismatch: boolean;
  rosterMismatchCode: string | null;
  role: string;
  viewFrom: string;
  evaluationStartAt: string;
  evaluationEndAt: string;
  appointmentStatus: string;
  evaluationStatus: string;
  permissions: {
    canViewProjectSummary: boolean;
    canViewFinalReport: boolean;
    canViewRepository: boolean;
    canViewMilestones: boolean;
    canViewProgress: boolean;
    canViewPreviousReviews: boolean;
  };
  assignedAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
  rawScore?: number | null;
  rubricMaximum?: number | null;
  normalizedComponentContribution?: number | null;
  submittedAt?: string | null;
}

interface EvaluatorAssignmentsManagerProps {
  institutionId: string;
  isSuperAdmin: boolean;
  academicCycles?: any[];
  userEmail?: string;
}

export function EvaluatorAssignmentsManager({ institutionId, isSuperAdmin, academicCycles = [], userEmail = "admin@kiit.ac.in" }: EvaluatorAssignmentsManagerProps) {
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [cycles, setCycles] = useState<any[]>(academicCycles);
  const [projects, setProjects] = useState<any[]>([]);
  const [evaluators, setEvaluators] = useState<any[]>([]);
  const [policies, setPolicies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [cycleFilter, setCycleFilter] = useState("ALL");
  const [assignmentSearch, setAssignmentSearch] = useState("");

  const [showBulkModal, setShowBulkModal] = useState(false);
  // Bulk & Random Engine State inside Modal
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [bulkFilePreview, setBulkFilePreview] = useState<any | null>(null);
  const [bulkFileLoading, setBulkFileLoading] = useState(false);
  const [bulkFileCommitting, setBulkFileCommitting] = useState(false);

  // Random Engine
  const [randomProjectSearch, setRandomProjectSearch] = useState("");
  const [randomEvalSearch, setRandomEvalSearch] = useState("");
  const [randomEvalCategory, setRandomEvalCategory] = useState("ALL");
  const [selectedRandomProjectIds, setSelectedRandomProjectIds] = useState<string[]>([]);
  const [selectedRandomEvalIds, setSelectedRandomEvalIds] = useState<string[]>([]);
  const [randomStrategy, setRandomStrategy] = useState<"equal" | "cap">("equal");
  const [randomMaxPerEval, setRandomMaxPerEval] = useState<number>(4);
  const [randomGenerating, setRandomGenerating] = useState(false);
  const [randomCommitting, setRandomCommitting] = useState(false);
  const [randomPreviewData, setRandomPreviewData] = useState<any | null>(null);

  // Import Notice States
  const [projectFileNotice, setProjectFileNotice] = useState<string | null>(null);
  const [evaluatorFileNotice, setEvaluatorFileNotice] = useState<string | null>(null);
  const [projectImportLoading, setProjectImportLoading] = useState(false);
  const [evaluatorImportLoading, setEvaluatorImportLoading] = useState(false);

  async function extractTokensFromFile(file: File): Promise<string[]> {
    if (file.name.endsWith(".xlsx") || file.type.includes("spreadsheetml")) {
      const formData = new FormData();
      formData.append("action", "parse-list");
      formData.append("file", file);
      const res = await fetch("/api/ams/evaluator-assignments/bulk", {
        method: "POST",
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        return data.tokens || [];
      }
    }
    const text = await file.text();
    const tokens: string[] = [];
    text.split(/[\r\n,\t;]+/).forEach((t) => {
      const clean = t.replace(/^[\"']|[\"']$/g, "").trim();
      if (clean) tokens.push(clean);
    });
    return tokens;
  }

  const handleImportProjectList = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setProjectImportLoading(true);
    setProjectFileNotice(null);
    try {
      const tokens = await extractTokensFromFile(f);
      const tokenSet = new Set(tokens.map((t) => t.toUpperCase()));
      const matched = selectableProjects.filter((p) => {
        const code = (p.project_id_code || "").toUpperCase();
        const id = (p.id || "").toUpperCase();
        return tokenSet.has(code) || tokenSet.has(id);
      });
      if (matched.length === 0) {
        setProjectFileNotice(`⚠ No matching project codes found in active cycle for "${f.name}".`);
      } else {
        setSelectedRandomProjectIds(matched.map((p) => p.id));
        setProjectFileNotice(`✓ Selected ${matched.length} projects matched from "${f.name}"`);
      }
    } catch (err: any) {
      setProjectFileNotice(`Failed to parse file: ${err.message}`);
    } finally {
      setProjectImportLoading(false);
      e.target.value = "";
    }
  };

  const handleImportEvaluatorList = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setEvaluatorImportLoading(true);
    setEvaluatorFileNotice(null);
    try {
      const tokens = await extractTokensFromFile(f);
      const tokenSet = new Set(tokens.map((t) => t.toLowerCase()));
      const matched = evaluators.filter((ev) => {
        const email = (ev.email || "").toLowerCase();
        const name = (ev.name || "").toLowerCase();
        return tokenSet.has(email) || tokenSet.has(name);
      });
      if (matched.length === 0) {
        setEvaluatorFileNotice(`⚠ No matching evaluators found in directory for "${f.name}".`);
      } else {
        setSelectedRandomEvalIds(matched.map((ev) => ev.id));
        setEvaluatorFileNotice(`✓ Selected ${matched.length} evaluators matched from "${f.name}"`);
      }
    } catch (err: any) {
      setEvaluatorFileNotice(`Failed to parse file: ${err.message}`);
    } finally {
      setEvaluatorImportLoading(false);
      e.target.value = "";
    }
  };

  // Auto initialize project and evaluator selections for random allocation
  const initRandomSelections = () => {
    setSelectedRandomProjectIds(selectableProjects.map(p => p.id));
    const externals = evaluators.filter(e => e.category === "EXTERNAL_EXAMINER");
    setSelectedRandomEvalIds(externals.length > 0 ? externals.map(e => e.id) : evaluators.map(e => e.id));
  };

  const handleBulkFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setBulkFile(e.target.files[0]);
      setBulkFilePreview(null);
      setMessage(null);
    }
  };

  const downloadBulkTemplate = () => {
    window.location.href = "/api/ams/evaluator-assignments/bulk";
  };

  const downloadSampleProjectList = () => {
    const sampleCodes = selectableProjects.slice(0, 5).map(p => p.project_id_code || p.id);
    const text = ["Project Code", ...(sampleCodes.length > 0 ? sampleCodes : ["PRJ-E6-33FA41", "SL-0211F3F5-0004"])].join("\n");
    const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample_projects_to_assign.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const downloadSampleEvaluatorList = () => {
    const sampleEmails = evaluators.slice(0, 5).map(e => e.email).filter(Boolean);
    const text = ["Evaluator Email", ...(sampleEmails.length > 0 ? sampleEmails : ["e6_ext_6f6d094e@examiners.org", "avg_ev3_c647886c@external-examiners.org"])].join("\n");
    const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample_evaluators_to_assign.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePreviewBulkFile = async () => {
    if (!bulkFile) {
      setMessage({ text: "Please select a CSV or XLSX file to preview.", type: "error" });
      return;
    }
    setBulkFileLoading(true);
    setMessage(null);
    try {
      if (!selectedCycleId) {
        setMessage({ text: "Please select an Academic Cycle.", type: "error" });
        return;
      }
      const formData = new FormData();
      formData.append("cycleId", selectedCycleId);
      formData.append("institutionId", institutionId);
      formData.append("preview", "true");
      formData.append("file", bulkFile);
      formData.append("permissions", JSON.stringify(permissions));

      const res = await fetch("/api/ams/evaluator-assignments/bulk", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview validation failed");
      setBulkFilePreview(data);
      if (data.error_count === 0) {
        setMessage({ 
          text: `Validation passed! ${data.valid_count} assignment(s) ready to commit.`, 
          type: "success" 
        });
      } else {
        setMessage({ 
          text: `Validation completed with ${data.error_count} error(s). Review below before committing.`, 
          type: "error" 
        });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to preview file", type: "error" });
    } finally {
      setBulkFileLoading(false);
    }
  };

  const handleCommitBulkFile = async () => {
    if (!bulkFile) {
      setMessage({ text: "Please select a file to commit.", type: "error" });
      return;
    }
    setBulkFileCommitting(true);
    setMessage(null);
    try {
      if (!selectedCycleId) {
        setMessage({ text: "Please select an Academic Cycle.", type: "error" });
        return;
      }
      const formData = new FormData();
      formData.append("cycleId", selectedCycleId);
      formData.append("institutionId", institutionId);
      formData.append("preview", "false");
      formData.append("file", bulkFile);
      formData.append("permissions", JSON.stringify(permissions));

      const res = await fetch("/api/ams/evaluator-assignments/bulk", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Commit failed");

      setMessage({
        text: `Successfully created ${data.inserted || 0} evaluator assignments in bulk!`,
        type: "success"
      });
      setBulkFilePreview(null);
      setBulkFile(null);
      setShowAddModal(false);
      fetchAssignments();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to commit assignments", type: "error" });
    } finally {
      setBulkFileCommitting(false);
    }
  };

  const handleGenerateRandomAlloc = async () => {
    if (!selectedCycleId) {
      setMessage({ text: "Please select an Academic Cycle.", type: "error" });
      return;
    }
    if (!selectedComponentId) {
      setMessage({ text: "Please select an Evaluation Component.", type: "error" });
      return;
    }
    if (selectedRandomProjectIds.length === 0) {
      setMessage({ text: "Please select at least 1 project for allocation.", type: "error" });
      return;
    }
    if (selectedRandomEvalIds.length === 0) {
      setMessage({ text: "Please select at least 1 evaluator.", type: "error" });
      return;
    }

    setRandomGenerating(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ams/evaluator-assignments/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "random",
          cycleId: selectedCycleId,
          institutionId,
          componentId: selectedComponentId,
          policyVersionId: selectedPolicyVersionId,
          projectIds: selectedRandomProjectIds,
          evaluatorIds: selectedRandomEvalIds,
          strategy: randomStrategy,
          maxPerEvaluator: randomMaxPerEval,
          viewFrom: new Date(viewFrom).toISOString(),
          evaluationStartAt: new Date(evalStart).toISOString(),
          evaluationEndAt: new Date(evalEnd).toISOString(),
          permissions,
          preview: true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Random allocation generation failed");
      setRandomPreviewData(data);
      setMessage({
        text: `Randomized! Generated ${data.assignedCount} project-evaluator pairings with 0 conflicts.`,
        type: "success"
      });
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to generate random allocation", type: "error" });
    } finally {
      setRandomGenerating(false);
    }
  };

  const handleCommitRandomAlloc = async () => {
    if (!randomPreviewData || !randomPreviewData.pairings?.length) {
      setMessage({ text: "No generated allocation to commit. Generate first.", type: "error" });
      return;
    }

    setRandomCommitting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ams/evaluator-assignments/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "random",
          cycleId: selectedCycleId,
          institutionId,
          componentId: selectedComponentId,
          policyVersionId: selectedPolicyVersionId,
          projectIds: selectedRandomProjectIds,
          evaluatorIds: selectedRandomEvalIds,
          strategy: randomStrategy,
          maxPerEvaluator: randomMaxPerEval,
          viewFrom: new Date(viewFrom).toISOString(),
          evaluationStartAt: new Date(evalStart).toISOString(),
          evaluationEndAt: new Date(evalEnd).toISOString(),
          permissions,
          preview: false
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Commit failed");

      setMessage({
        text: `Successfully committed ${data.committedCount} evaluator assignments!`,
        type: "success"
      });
      setRandomPreviewData(null);
      setShowAddModal(false);
      fetchAssignments();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to commit random assignments", type: "error" });
    } finally {
      setRandomCommitting(false);
    }
  };
  
  const [pageMode, setPageMode] = useState<"table" | "bulk" | "random">("table");
  const [assignmentModalTab, setAssignmentModalTab] = useState<"single" | "bulk" | "random">("single");
  const [modalPanels, setModalPanels] = useState<any[]>([]);
  const [modalSessions, setModalSessions] = useState<any[]>([]);
  const [selectedPanelId, setSelectedPanelId] = useState<string>("");
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [slotStartDateTime, setSlotStartDateTime] = useState<string>("");
  const [slotEndDateTime, setSlotEndDateTime] = useState<string>("");
  const [slotVenueOverride, setSlotVenueOverride] = useState<string>("");
  
  const [showAddModal, setShowAddModal] = useState(false);
  const [showRevokeModal, setShowRevokeModal] = useState<string | null>(null);
  const [submittedAssessmentData, setSubmittedAssessmentData] = useState<any | null>(null);
  const [loadingAssessment, setLoadingAssessment] = useState(false);
  const [assessmentModalError, setAssessmentModalError] = useState<string | null>(null);

  async function handleViewSubmittedAssessment(assignmentId: string) {
    try {
      setLoadingAssessment(true);
      setAssessmentModalError(null);
      const res = await fetch(`/api/ams/evaluator-assignments/${assignmentId}/submitted-assessment`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to load submitted assessment");
      }
      const data = await res.json();
      setSubmittedAssessmentData(data);
    } catch (err: any) {
      setAssessmentModalError(err.message || "Failed to load submitted evaluation");
    } finally {
      setLoadingAssessment(false);
    }
  }
  const [revokeReason, setRevokeReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Form State
  const [selectedCycleId, setSelectedCycleId] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectedInstEvalId, setSelectedInstEvalId] = useState("");
  const [evaluatorSearch, setEvaluatorSearch] = useState("");
  const [evaluatorCategoryFilter, setEvaluatorCategoryFilter] = useState("ALL");
  const [isChangingEvaluator, setIsChangingEvaluator] = useState(false);
  const [selectedPolicyVersionId, setSelectedPolicyVersionId] = useState("");
  const [selectedComponentId, setSelectedComponentId] = useState("");
  const [assignmentRole, setAssignmentRole] = useState("EXTERNAL_EXAMINER");

  // Dual Windows State
  const [viewFrom, setViewFrom] = useState("");
  const [evalStart, setEvalStart] = useState("");
  const [evalEnd, setEvalEnd] = useState("");

  // Material Permissions State
  const [permissions, setPermissions] = useState({
    canViewProjectSummary: true,
    canViewFinalReport: true,
    canViewRepository: false,
    canViewMilestones: true,
    canViewProgress: false,
    canViewPreviousReviews: false
  });

  const fetchAssignments = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ institutionId });
      if (cycleFilter !== "ALL") q.append("cycleId", cycleFilter);
      if (statusFilter !== "ALL") q.append("status", statusFilter);

      const res = await fetch(`/api/ams/evaluator-assignments?${q.toString()}`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      if (!res.ok) {
        let errMessage = "Failed to fetch assignments";
        try {
          const errData = await res.json();
          if (errData.error) errMessage = errData.error;
        } catch {
          errMessage = `Failed to fetch assignments (HTTP ${res.status})`;
        }
        throw new Error(errMessage);
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch assignments");
      setAssignments(data.assignments || []);
    } catch (err: any) {
      console.error(err);
      setMessage({ text: err.message, type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const fetchFormPrerequisites = async () => {
    // 1. Fetch Cycles
    try {
      const cycRes = await fetch(`/api/ams/cycles`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      if (cycRes.ok) {
        const cycData = await cycRes.json();
        const loadedCycles = cycData.cycles || [];
        if (loadedCycles.length > 0) {
          setCycles(loadedCycles);
          setSelectedCycleId((prev) => prev || loadedCycles[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to load cycles:", err);
    }

    // 2. Fetch Evaluators
    try {
      const evalRes = await fetch(`/api/ams/evaluators?institutionId=${institutionId}`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      if (evalRes.ok) {
        const evalData = await evalRes.json();
        setEvaluators(evalData.evaluators || []);
      }
    } catch (err) {
      console.error("Failed to load evaluators:", err);
    }

    // 3. Fetch Policies (corrected endpoint: /api/ams/policies)
    try {
      const polRes = await fetch(`/api/ams/policies?institutionId=${institutionId}`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      if (polRes.ok) {
        const polData = await polRes.json();
        setPolicies(polData.policies || []);
      }
    } catch (err) {
      console.error("Failed to load policies:", err);
    }

    // 4. Fetch Allocations
    try {
      const projRes = await fetch(`/api/ams/allocations?institution_id=${institutionId}&limit=100`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      if (projRes.ok) {
        const projData = await projRes.json();
        setProjects(projData.allocations || []);
      }
    } catch (err) {
      console.error("Failed to load allocations:", err);
    }
  };

  useEffect(() => {
    if (academicCycles && academicCycles.length > 0 && cycles.length === 0) {
      setCycles(academicCycles);
      if (!selectedCycleId) setSelectedCycleId(academicCycles[0].id);
    }
  }, [academicCycles]);

  useEffect(() => {
    fetchAssignments();
    fetchFormPrerequisites();
  }, [institutionId, cycleFilter, statusFilter]);

  // Set default dates on modal open
  useEffect(() => {
    if (showAddModal) {
      const now = new Date();
      const viewDate = new Date(now.getTime() + 1 * 86400000);
      const startDate = new Date(now.getTime() + 5 * 86400000);
      const endDate = new Date(now.getTime() + 6 * 86400000);

      setViewFrom(viewDate.toISOString().slice(0, 16));
      setEvalStart(startDate.toISOString().slice(0, 16));
      setEvalEnd(endDate.toISOString().slice(0, 16));
    }
  }, [showAddModal]);

  // Find selected project and evaluator to visually detect supervisor conflict
  const currentProject = projects.find((p) => p.id === selectedProjectId);
  const currentEvaluator = evaluators.find((e) => e.id === selectedInstEvalId);

  const supervisorEmail = currentProject?.faculty_email || currentProject?.supervisorEmail || "";
  const isSupervisorConflict = Boolean(
    currentProject &&
    currentEvaluator &&
    supervisorEmail &&
    currentEvaluator.email &&
    supervisorEmail.trim().toLowerCase() === currentEvaluator.email.trim().toLowerCase() &&
    assignmentRole !== "SUPERVISOR"
  );

  // Filter assignments by cycle, status, and search term
  const filteredAssignments = assignments.filter((item) => {
    // 1. Cycle filter
    if (cycleFilter && cycleFilter !== "ALL") {
      const cleanCycle = cycleFilter.toLowerCase().trim();
      const selCycleObj = cycles.find((c) => c.id === cycleFilter);
      const selCycleName = (selCycleObj?.name || "").toLowerCase().trim();
      const itemCycleId = (item.cycleId || "").toLowerCase().trim();
      const itemCycleName = (item.cycleName || "").toLowerCase().trim();
      const itemProjectCode = (item.projectCode || "").toLowerCase().trim();

      const matchesCycleId = Boolean(itemCycleId && itemCycleId === cleanCycle);
      const matchesCycleName = Boolean(itemCycleName && selCycleName && itemCycleName === selCycleName);
      const isMiniMatch = Boolean(
        (cleanCycle.includes("mini") || cleanCycle.includes("243r5hsr") || selCycleName.includes("mini")) &&
        (itemCycleName === "mini project" || itemProjectCode.includes("-mn"))
      );

      if (!matchesCycleId && !matchesCycleName && !isMiniMatch) {
        return false;
      }
    }

    // 2. Status filter
    if (statusFilter && statusFilter !== "ALL") {
      if (item.appointmentStatus !== statusFilter) {
        return false;
      }
    }

    // 3. Search term filter
    if (assignmentSearch.trim()) {
      const term = assignmentSearch.toLowerCase().trim();
      const matchesSearch = 
        (item.evaluatorName && item.evaluatorName.toLowerCase().includes(term)) ||
        (item.supervisorEmail && item.supervisorEmail.toLowerCase().includes(term)) ||
        (item.projectCode && item.projectCode.toLowerCase().includes(term)) ||
        (item.teamName && item.teamName.toLowerCase().includes(term)) ||
        (item.componentName && item.componentName.toLowerCase().includes(term)) ||
        (item.evaluatorInstitution && item.evaluatorInstitution.toLowerCase().includes(term)) ||
        (item.cycleName && item.cycleName.toLowerCase().includes(term));
      if (!matchesSearch) return false;
    }

    return true;
  });

  // Filter projects strictly by selected academic cycle — only show projects assigned to that particular cycle
  const selectableProjects = React.useMemo(() => {
    if (!selectedCycleId) return [];

    const selCycleObj = cycles.find((c) => c.id === selectedCycleId);
    const selCycleName = (selCycleObj?.name || "").toLowerCase().trim();
    const isMiniCycle = selCycleName.includes("mini") || selectedCycleId.toLowerCase().includes("mini") || selectedCycleId.includes("243r5hsr");

    return projects.filter((p) => {
      // Exclude synthetic test projects created by automated test runners
      const pCode = (p.project_id_code || "").toUpperCase();
      const pName = (p.team_name_snapshot || "").toUpperCase();
      if (
        pCode.startsWith("PRJ-E3-") ||
        pCode.startsWith("PRJ-E4-") ||
        pCode.startsWith("PRJ-E6-") ||
        pCode.startsWith("PRJ-FT-") ||
        pCode.startsWith("PRJ-F4-") ||
        pName.includes("CONFLICT ATTENDANCE") ||
        pName.includes("INCOMPLETE PANEL") ||
        pName.includes("AVERAGE AGGREGATION") ||
        pName.includes("OTHER SLOT") ||
        pName.includes("PANEL SNAPSHOT") ||
        pName.includes("ROSTER02") ||
        pName.includes("WITHHELD") ||
        pName.includes("ABSENT PROJECT") ||
        pName.includes("MULTI SOURCE") ||
        pName.includes("READY0")
      ) {
        return false;
      }

      // 1. Direct cycle ID match
      if (p.cycle_id === selectedCycleId || p.academic_cycles?.id === selectedCycleId) {
        return true;
      }

      // 2. Exact cycle name match
      const pCycleName = (p.cycle_name || p.academic_cycles?.name || "").toLowerCase().trim();
      if (pCycleName && selCycleName && pCycleName === selCycleName) {
        return true;
      }

      // 3. Mini Project specific matching (code prefix SL-*-MN* or exact title)
      if (isMiniCycle) {
        const pCodeLower = (p.project_id_code || "").toLowerCase();
        if (pCodeLower.includes("-mn") || pCodeLower.includes("mini")) {
          return true;
        }
      }

      return false;
    });
  }, [projects, selectedCycleId, cycles]);

  // Auto-select active project if not set or invalid for the selected cycle
  useEffect(() => {
    if (selectableProjects.length > 0) {
      if (!selectedProjectId || !selectableProjects.some((p) => p.id === selectedProjectId)) {
        setSelectedProjectId(selectableProjects[0].id);
      }
    } else {
      setSelectedProjectId("");
    }
  }, [selectedCycleId, selectableProjects, selectedProjectId]);

  // Filter policies by selected cycle with fallback to all institutional policies
  const cyclePolicies = selectedCycleId
    ? policies.filter((p) => !p.academic_cycles?.id || p.academic_cycles?.id === selectedCycleId)
    : policies;
  const selectablePolicies = cyclePolicies.length > 0 ? cyclePolicies : policies;

  // Available components for selected policy version (with active policy fallback)
  let targetVersionId = selectedPolicyVersionId;
  if (!targetVersionId) {
    for (const p of selectablePolicies) {
      const activeVer = p.evaluation_policy_versions?.find((v: any) => v.status === "ACTIVE") || p.evaluation_policy_versions?.[0];
      if (activeVer) {
        targetVersionId = activeVer.id;
        break;
      }
    }
  }

  const activeComponents: any[] = [];
  selectablePolicies.forEach((p) => {
    p.evaluation_policy_versions?.forEach((v: any) => {
      if (v.id === (selectedPolicyVersionId || targetVersionId)) {
        v.evaluation_policy_components?.forEach((c: any) => {
          activeComponents.push(c);
        });
      }
    });
  });

  // Auto-select active policy version and component when policies or cycle load
  useEffect(() => {
    if (selectablePolicies.length > 0) {
      for (const p of selectablePolicies) {
        const activeVer = p.evaluation_policy_versions?.find((v: any) => v.status === "ACTIVE") || p.evaluation_policy_versions?.[0];
        if (activeVer) {
          if (!selectedPolicyVersionId) {
            setSelectedPolicyVersionId(activeVer.id);
          }
          const comps = activeVer.evaluation_policy_components || [];
          const nonSup = comps.find((c: any) => c.component_type !== "SUPERVISOR") || comps[0];
          if (nonSup && !selectedComponentId) {
            setSelectedComponentId(nonSup.id);
            if (nonSup.component_type === "INTERNAL_EXAMINER") setAssignmentRole("INTERNAL_EXAMINER");
            else if (nonSup.component_type === "INDUSTRY") setAssignmentRole("INDUSTRY_EXPERT");
            else if (nonSup.component_type === "PANEL") setAssignmentRole("PANEL_MEMBER");
            else if (nonSup.component_type === "EXTERNAL_EXAMINER") setAssignmentRole("EXTERNAL_EXAMINER");
          }
          break;
        }
      }
    }
  }, [selectedCycleId, selectablePolicies, selectedPolicyVersionId, selectedComponentId]);

  const selectedComp = activeComponents.find((c) => c.id === selectedComponentId);
  const isSupervisorComponent = selectedComp?.component_type === "SUPERVISOR";
  const isCustomComponent = selectedComp?.component_type === "CUSTOM";

  // Search & filter evaluators in modal
  const filteredEvaluators = evaluators.filter((ev) => {
    const matchesCat = evaluatorCategoryFilter === "ALL" || ev.category === evaluatorCategoryFilter;
    if (!matchesCat) return false;
    if (!evaluatorSearch.trim()) return true;
    const term = evaluatorSearch.toLowerCase().trim();
    return (
      (ev.name && ev.name.toLowerCase().includes(term)) ||
      (ev.email && ev.email.toLowerCase().includes(term)) ||
      (ev.institutionName && ev.institutionName.toLowerCase().includes(term)) ||
      (ev.department && ev.department.toLowerCase().includes(term)) ||
      (ev.designation && ev.designation.toLowerCase().includes(term)) ||
      (ev.category && ev.category.toLowerCase().includes(term))
    );
  });

  // Selected policy version and status checks
  const allPolicyVersions: any[] = [];
  policies.forEach((p) => {
    p.evaluation_policy_versions?.forEach((v: any) => allPolicyVersions.push({ ...v, policyName: p.name }));
  });
  const selectedPolicyVer = allPolicyVersions.find((v) => v.id === selectedPolicyVersionId);
  const isDraftPolicy = selectedPolicyVer?.status === "DRAFT";
  const isArchivedPolicy = selectedPolicyVer?.status === "ARCHIVED";

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) {
      setMessage({ text: "Please select an official academic project.", type: "error" });
      return;
    }
    if (!selectedInstEvalId) {
      setMessage({ text: "Please select an appointed evaluator.", type: "error" });
      return;
    }

    if (isSupervisorConflict) {
      setMessage({
        text: "SUPERVISOR CONFLICT: The selected evaluator is the project supervisor. They cannot be assigned as non-supervisor examiner.",
        type: "error"
      });
      return;
    }

    setSubmitting(true);
    setMessage(null);

    try {
      const res = await fetch("/api/ams/evaluator-assignments", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({
          institutionId,
          cycleId: selectedCycleId,
          projectId: selectedProjectId,
          institutionEvaluatorId: selectedInstEvalId,
          policyVersionId: selectedPolicyVersionId,
          componentId: selectedComponentId,
          assignmentRole,
          viewFrom: new Date(viewFrom).toISOString(),
          evaluationStartAt: new Date(evalStart).toISOString(),
          evaluationEndAt: new Date(evalEnd).toISOString(),
          permissions
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create assignment");

      setMessage({ text: "Evaluator assignment created successfully.", type: "success" });
      setShowAddModal(false);
      fetchAssignments();
    } catch (err: any) {
      setMessage({ text: err.message, type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeAssignment = async () => {
    if (!showRevokeModal) return;
    setSubmitting(true);
    setMessage(null);

    try {
      const res = await fetch(`/api/ams/evaluator-assignments/${showRevokeModal}/revoke`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({
          institutionId,
          reason: revokeReason.trim() || "Administrative revocation"
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to revoke assignment");

      setMessage({ text: "Assignment revoked successfully. Historical audit trail preserved.", type: "success" });
      setShowRevokeModal(null);
      setRevokeReason("");
      fetchAssignments();
    } catch (err: any) {
      setMessage({ text: err.message, type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRebindRoster = async (assignmentId: string) => {
    try {
      const res = await fetch(`/api/ams/evaluator-assignments/rebind`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({
          institutionId,
          assignmentId
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to rebind roster");

      setMessage({ text: "Assignment successfully rebound to the current approved roster version.", type: "success" });
      fetchAssignments();
    } catch (err: any) {
      setMessage({ text: err.message, type: "error" });
    }
  };

  
  const loadPanelsAndSessions = async (cycleId: string) => {
    if (!cycleId) return;
    try {
      const pRes = await fetch(`/api/ams/evaluations/panels?institutionId=${institutionId}&cycleId=${cycleId}`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      if (pRes.ok) {
        const pData = await pRes.json();
        setModalPanels(pData.panels || []);
      }
    } catch (e) {
      console.error("Failed to load panels:", e);
    }
    try {
      const sRes = await fetch(`/api/ams/evaluations/sessions?institution_id=${institutionId}&cycle_id=${cycleId}`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      if (sRes.ok) {
        const sData = await sRes.json();
        setModalSessions(sData.sessions || []);
      }
    } catch (e) {
      console.error("Failed to load sessions:", e);
    }
  };

  const openNewAssignmentModal = (tab: "single" | "bulk" | "random" = "single") => {
    setAssignmentModalTab(tab);
    if (selectedCycleId) loadPanelsAndSessions(selectedCycleId);
    initRandomSelections();
    setSelectedInstEvalId("");
    setEvaluatorSearch("");
    setEvaluatorCategoryFilter("ALL");
    setIsChangingEvaluator(false);
    setMessage(null);
    setShowAddModal(true);
  };

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Banner - Clean White AMS Theme */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-sm shrink-0 mt-0.5">
            <Briefcase className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl sm:text-2xl font-bold text-[#1a1a2e] tracking-tight">
              Evaluator Appointments & Assignments
            </h2>
            <p className="text-xs sm:text-sm text-[#6b6b80] mt-1 max-w-2xl">
              Assign vetted examiners to official academic projects with dual time windows, material permissions, and conflict-of-interest protection.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => openNewAssignmentModal("bulk")}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 active:from-teal-800 text-white text-xs font-semibold rounded-xl shadow-sm hover:shadow transition whitespace-nowrap"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Bulk File Import</span>
          </button>
          <button
            type="button"
            onClick={() => openNewAssignmentModal("random")}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 active:from-purple-800 text-white text-xs font-semibold rounded-xl shadow-sm hover:shadow transition whitespace-nowrap"
          >
            <Shuffle className="w-4 h-4 shrink-0" />
            <span>Random Assign</span>
          </button>
          <button
            id="btn-create-assignment"
            onClick={() => openNewAssignmentModal("single")}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-semibold rounded-xl shadow-sm hover:shadow transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Assignment</span>
          </button>
        </div>
      </div>

      {/* Quick Mode Toggle Bar right above Filter Bar matching students-faculty */}
      <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-xl border border-slate-200/80 w-fit flex-wrap">
        <button
          type="button"
          onClick={() => openNewAssignmentModal("single")}
          className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 bg-white text-slate-800 shadow-sm border border-slate-200/60 transition-all"
        >
          <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
          <span>+ Add Single Assignment</span>
        </button>
        <button
          type="button"
          onClick={() => openNewAssignmentModal("bulk")}
          className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 bg-white text-teal-700 hover:bg-teal-50 border border-teal-200 shadow-sm transition-all"
        >
          <Upload className="w-3.5 h-3.5 text-teal-600" />
          <span>Bulk File Import (CSV / XLSX)</span>
        </button>
        <button
          type="button"
          onClick={() => openNewAssignmentModal("random")}
          className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 bg-white text-purple-700 hover:bg-purple-50 border border-purple-200 shadow-sm transition-all"
        >
          <Shuffle className="w-3.5 h-3.5 text-purple-600" />
          <span>Smart Random Allocation Engine</span>
        </button>
      </div>

      {/* Status Messages */}
      {message && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center gap-2.5 border shadow-sm ${
            message.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {message.type === "error" ? (
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
          ) : (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600" />
          )}
          <span className="font-medium">{message.text}</span>
        </div>
      )}

      {/* Filter & Action Bar - Clean White Theme */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          {/* Assignment Search Bar */}
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={assignmentSearch}
              onChange={(e) => setAssignmentSearch(e.target.value)}
              placeholder="Search evaluator, project..."
              className="w-full pl-9 pr-7 py-2 bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            />
            {assignmentSearch && (
              <button
                type="button"
                onClick={() => setAssignmentSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider hidden sm:inline">Cycle:</label>
            <select
              value={cycleFilter}
              onChange={(e) => setCycleFilter(e.target.value)}
              className="bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            >
              <option value="ALL">All Cycles</option>
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.code ? `(${c.code})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider hidden sm:inline">Status:</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            >
              <option value="ALL">All Appointment Status</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="DECLINED">Declined</option>
              <option value="REVOKED">Revoked</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100">
          <span className="text-xs text-slate-500 font-medium">
            {filteredAssignments.length} of {assignments.length} {assignments.length === 1 ? "assignment" : "assignments"}
          </span>

          <button
            onClick={fetchAssignments}
            title="Refresh assignments"
            className="p-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-lg transition"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Container - Fully Responsive, ZERO Horizontal Scrolling */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-slate-500">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
            <span className="text-xs font-medium">Loading evaluator assignments...</span>
          </div>
        ) : assignments.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto mb-3 text-slate-400">
              <Briefcase className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">No evaluator assignments found</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Click &quot;New Assignment&quot; above to appoint vetted examiners to official academic projects.
            </p>
          </div>
        ) : filteredAssignments.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto mb-3 text-slate-400">
              <Search className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">No assignments match &quot;{assignmentSearch}&quot;</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Try searching with a different evaluator name, email, or clear the search.
            </p>
            <button
              type="button"
              onClick={() => setAssignmentSearch("")}
              className="mt-3 px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-xs font-semibold transition"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table View (lg and larger screens) - Fixed layout fitting 100% width with NO overflow */}
            <div className="hidden lg:block w-full">
              <table className="w-full text-left text-xs table-fixed">
                <thead className="bg-slate-50/90 text-slate-600 uppercase tracking-wider font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 w-[22%]">Project & Team</th>
                    <th className="py-3 px-4 w-[24%]">Evaluator & Affiliation</th>
                    <th className="py-3 px-4 w-[18%]">Component & Marks</th>
                    <th className="py-3 px-4 w-[10%]">Roster</th>
                    <th className="py-3 px-4 w-[14%]">Schedule</th>
                    <th className="py-3 px-4 w-[12%] text-right">Status & Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssignments.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 align-top">
                        <div className="font-bold text-slate-900 truncate" title={item.projectCode}>
                          {item.projectCode}
                        </div>
                        <div className="text-slate-600 text-[11px] truncate mt-0.5" title={item.teamName}>
                          {item.teamName}
                        </div>
                        {item.supervisorEmail && (
                          <div className="text-[10px] text-slate-400 truncate mt-0.5" title={`Supervisor: ${item.supervisorEmail}`}>
                            Sup: {item.supervisorEmail}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-slate-900 truncate" title={item.evaluatorName}>
                          {item.evaluatorName}
                        </div>
                        <div className="text-slate-500 text-[11px] truncate mt-0.5" title={[item.evaluatorInstitution, item.evaluatorDesignation].filter(Boolean).join(" • ")}>
                          {[item.evaluatorInstitution, item.evaluatorDesignation].filter(Boolean).join(" • ")}
                        </div>
                        <span className="inline-block mt-1 px-1.5 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-medium rounded">
                          {item.role}
                        </span>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="font-medium text-slate-800 truncate" title={item.componentName}>
                          {item.componentName}
                        </div>
                        <div className="mt-1">
                          <span className="inline-block px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-md font-bold text-[11px]">
                            {item.maximumContribution} marks max
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <span className="inline-block font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                            v{item.assignedRosterVersion}
                          </span>
                          {item.hasRosterMismatch && (
                            <span
                              title={`Project active roster is now v${item.currentRosterVersion}. Explicit rebind required.`}
                              className="inline-flex items-center gap-1 text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded font-semibold"
                            >
                              <AlertTriangle className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                              <span>v{item.currentRosterVersion}</span>
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top text-[11px] space-y-1">
                        <div>
                          <span className="text-slate-400 text-[10px] uppercase font-semibold block">View From</span>
                          <span className="text-slate-700 font-medium">{formatDate(item.viewFrom)}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 text-[10px] uppercase font-semibold block">Eval Start</span>
                          <span className="text-slate-900 font-semibold">{formatDate(item.evaluationStartAt)}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top text-right space-y-2">
                        <div>
                          <span
                            className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                              item.appointmentStatus === "ASSIGNED"
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : item.appointmentStatus === "ACCEPTED"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : item.appointmentStatus === "REVOKED"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {item.appointmentStatus}
                          </span>
                        </div>

                        <div className="flex flex-col items-end gap-1.5">
                          {item.hasRosterMismatch && item.appointmentStatus !== "REVOKED" && (
                            <button
                              onClick={() => handleRebindRoster(item.id)}
                              className="text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 font-medium transition whitespace-nowrap"
                            >
                              Rebind v{item.currentRosterVersion}
                            </button>
                          )}
                          {item.appointmentStatus !== "REVOKED" && (
                            <button
                              onClick={() => {
                                setShowRevokeModal(item.id);
                                setRevokeReason("");
                              }}
                              className="text-[10px] px-2 py-0.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 font-medium transition"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Card View (screen width < 1024px) - 100% fluid, zero horizontal scrolling */}
            <div className="block lg:hidden divide-y divide-slate-100">
              {filteredAssignments.map((item) => (
                <div key={item.id} className="p-4 space-y-3 hover:bg-slate-50/50 transition-colors">
                  {/* Top Line: Project ID + Status */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{item.projectCode}</span>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                        {item.teamName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          item.appointmentStatus === "ASSIGNED"
                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                            : item.appointmentStatus === "ACCEPTED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : item.appointmentStatus === "REVOKED"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {item.appointmentStatus}
                      </span>
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        v{item.assignedRosterVersion}
                      </span>
                    </div>
                  </div>

                  {/* Evaluator & Component Info */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div className="bg-slate-50/80 rounded-lg p-2.5 border border-slate-100 space-y-1">
                      <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                        Evaluator
                      </span>
                      <div className="font-semibold text-slate-900 text-xs">{item.evaluatorName}</div>
                      <div className="text-[11px] text-slate-500">
                        {[item.evaluatorInstitution, item.evaluatorDesignation].filter(Boolean).join(" • ")}
                      </div>
                      <div className="text-[10px] text-indigo-600 font-medium pt-0.5">Role: {item.role}</div>
                    </div>

                    <div className="bg-slate-50/80 rounded-lg p-2.5 border border-slate-100 space-y-1">
                      <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                        Component
                      </span>
                      <div className="font-semibold text-slate-800 text-xs">{item.componentName}</div>
                      <div>
                        <span className="inline-block px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded text-[11px] font-bold">
                          {item.maximumContribution} marks max
                        </span>
                      </div>
                      {item.hasRosterMismatch && (
                        <div className="pt-0.5">
                          <span className="inline-flex items-center gap-1 text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded font-semibold">
                            <AlertTriangle className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                            <span>Active roster changed to v{item.currentRosterVersion}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Schedule Timelines */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                    <div>
                      <span className="text-slate-400 text-[10px] uppercase font-semibold block">View Window</span>
                      <span className="text-slate-700">{formatDate(item.viewFrom)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[10px] uppercase font-semibold block">Eval Start</span>
                      <span className="text-slate-900 font-semibold">{formatDate(item.evaluationStartAt)}</span>
                    </div>
                  </div>

                  {/* Actions & Supervisor Footer */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="text-[10px] text-slate-400 truncate max-w-[200px]">
                      {item.supervisorEmail ? `Supervisor: ${item.supervisorEmail}` : ""}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.hasRosterMismatch && item.appointmentStatus !== "REVOKED" && (
                        <button
                          onClick={() => handleRebindRoster(item.id)}
                          className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 font-medium transition"
                        >
                          Rebind v{item.currentRosterVersion}
                        </button>
                      )}
                      {item.appointmentStatus !== "REVOKED" && (
                        <button
                          onClick={() => {
                            setShowRevokeModal(item.id);
                            setRevokeReason("");
                          }}
                          className="text-[11px] px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-medium transition"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Create Assignment Modal - Clean White Theme */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className={`bg-white border border-slate-200 rounded-2xl ${assignmentModalTab === "single" ? "max-w-2xl" : "max-w-4xl"} w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto text-slate-800 transition-all`}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                  <Briefcase className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">New Evaluator Assignment</h3>
                  <p className="text-xs text-slate-500">Appoint an examiner to evaluate an official project allocation.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* Mode Switcher Tabs */}
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/80 mb-5">
              <button
                type="button"
                onClick={() => setAssignmentModalTab("single")}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  assignmentModalTab === "single"
                    ? "bg-white text-slate-900 shadow-sm border border-slate-200/60"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                <span>Single Project</span>
              </button>
              <button
                type="button"
                onClick={() => setAssignmentModalTab("bulk")}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  assignmentModalTab === "bulk"
                    ? "bg-white text-slate-900 shadow-sm border border-slate-200/60"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />
                <span>Bulk File Import (CSV/XLSX)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssignmentModalTab("random");
                  initRandomSelections();
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  assignmentModalTab === "random"
                    ? "bg-white text-slate-900 shadow-sm border border-slate-200/60"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Shuffle className="w-3.5 h-3.5 text-purple-600" />
                <span>Smart Random Allocation</span>
              </button>
            </div>

            {assignmentModalTab === "single" && (
            <form onSubmit={handleCreateAssignment} className="space-y-4">
              {/* Academic Cycle & Project Allocation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">Academic Cycle *</label>
                  <select
                    required
                    value={selectedCycleId}
                    onChange={(e) => {
                      setSelectedCycleId(e.target.value);
                      setSelectedProjectId("");
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  >
                    <option value="">-- Choose Cycle --</option>
                    {cycles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.code ? `(${c.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">Official Academic Project *</label>
                  <select
                    required
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  >
                    <option value="">
                      {selectableProjects.length === 0
                        ? "-- No Projects Allocated for this Cycle --"
                        : "-- Choose Project Allocation --"}
                    </option>
                    {selectableProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.project_id_code || p.id} • {p.team_name_snapshot}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Searchable Evaluator Selector */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-slate-700 text-xs font-semibold">Appointed Evaluator *</label>
                  {selectedInstEvalId && !isChangingEvaluator && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsChangingEvaluator(true);
                        setEvaluatorSearch("");
                      }}
                      className="text-[11px] text-indigo-600 hover:text-indigo-700 font-semibold transition"
                    >
                      Change Evaluator
                    </button>
                  )}
                </div>

                

                {selectedInstEvalId && !isChangingEvaluator && currentEvaluator ? (
                  <div className="p-3 bg-indigo-50/40 border border-indigo-200/80 rounded-xl flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-sm">
                        {currentEvaluator.name?.charAt(0) || "E"}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-xs truncate">{currentEvaluator.name}</span>
                          <span className="text-[10px] bg-white text-indigo-700 border border-indigo-200 font-semibold px-2 py-0.5 rounded">
                            {currentEvaluator.category?.replace(/_/g, " ")}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {currentEvaluator.email} • {currentEvaluator.institutionName}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsChangingEvaluator(true);
                        setEvaluatorSearch("");
                      }}
                      className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium transition shrink-0"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/50">
                    {/* Live Search Input */}
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoFocus={isChangingEvaluator}
                        value={evaluatorSearch}
                        onChange={(e) => setEvaluatorSearch(e.target.value)}
                        placeholder="Type evaluator name, email, department, or institution to search..."
                        className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                      />
                      {evaluatorSearch && (
                        <button
                          type="button"
                          onClick={() => setEvaluatorSearch("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Category Filter Chips */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
                      {[
                        { id: "ALL", label: "All" },
                        { id: "EXTERNAL_EXAMINER", label: "External" },
                        { id: "INTERNAL_EXAMINER", label: "Internal" },
                        { id: "INDUSTRY_EXPERT", label: "Industry" },
                        { id: "PANEL_MEMBER", label: "Panel" }
                      ].map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setEvaluatorCategoryFilter(chip.id)}
                          className={`px-2.5 py-1 rounded-lg font-medium transition whitespace-nowrap text-[11px] ${
                            evaluatorCategoryFilter === chip.id
                              ? "bg-indigo-600 text-white shadow-sm"
                              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                      {isChangingEvaluator && selectedInstEvalId && (
                        <button
                          type="button"
                          onClick={() => setIsChangingEvaluator(false)}
                          className="ml-auto text-xs text-slate-500 hover:text-slate-700 underline shrink-0"
                        >
                          Cancel
                        </button>
                      )}
                    </div>

                    {/* Search Results List */}
                    <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
                      {filteredEvaluators.length === 0 ? (
                        <div className="py-6 text-center text-slate-400 text-xs">
                          {evaluatorSearch ? `No evaluators match "${evaluatorSearch}"` : "No evaluators available in directory"}
                        </div>
                      ) : (
                        filteredEvaluators.map((ev) => (
                          <div
                            key={ev.id}
                            onClick={() => {
                              setSelectedInstEvalId(ev.id);
                              setIsChangingEvaluator(false);
                              setEvaluatorSearch("");
                            }}
                            className={`p-2.5 hover:bg-indigo-50/70 cursor-pointer transition flex items-center justify-between gap-2.5 ${
                              selectedInstEvalId === ev.id ? "bg-indigo-50/90 font-medium" : ""
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-slate-900 text-xs truncate">{ev.name}</span>
                                <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded font-medium">
                                  {ev.category?.replace(/_/g, " ")}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                {ev.email} • {ev.institutionName} {[ev.designation, ev.department].filter(Boolean).length > 0 ? `(${[ev.designation, ev.department].filter(Boolean).join(" • ")})` : ""}
                              </div>
                            </div>

                            {selectedInstEvalId === ev.id ? (
                              <Check className="w-4 h-4 text-indigo-600 shrink-0" />
                            ) : (
                              <span className="text-[11px] text-indigo-600 hover:text-indigo-700 font-semibold shrink-0">
                                Select
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Conflict of Interest Warning */}
              {isSupervisorConflict && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 flex-shrink-0 text-rose-600 mt-0.5" />
                  <div className="text-xs">
                    <strong className="block font-bold">SUPERVISOR CONFLICT DETECTED</strong>
                    <span className="text-rose-700">
                      {currentEvaluator?.name} is the assigned official project supervisor for {currentProject?.team_name_snapshot}.
                      University governance rules forbid the supervisor from serving as an external/internal examiner for the same project.
                    </span>
                  </div>
                </div>
              )}

              {/* Policy & Component */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">Evaluation Policy & Version *</label>
                  <select
                    required
                    value={selectedPolicyVersionId}
                    onChange={(e) => {
                      setSelectedPolicyVersionId(e.target.value);
                      setSelectedComponentId("");
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  >
                    <option value="">-- Choose Policy Version --</option>
                    {selectablePolicies.map((pol) =>
                      pol.evaluation_policy_versions?.map((ver: any) => (
                        <option key={ver.id} value={ver.id}>
                          {pol.name} - Version v{ver.version_number} ({ver.status === "DRAFT" ? "DRAFT - Needs Activation" : ver.status})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">Evaluation Component *</label>
                  <select
                    required
                    value={selectedComponentId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setSelectedComponentId(cid);
                      const comp = activeComponents.find((c) => c.id === cid);
                      if (comp) {
                        if (comp.component_type === "INTERNAL_EXAMINER") setAssignmentRole("INTERNAL_EXAMINER");
                        else if (comp.component_type === "INDUSTRY") setAssignmentRole("INDUSTRY_EXPERT");
                        else if (comp.component_type === "PANEL") setAssignmentRole("PANEL_MEMBER");
                        else if (comp.component_type === "EXTERNAL_EXAMINER") setAssignmentRole("EXTERNAL_EXAMINER");
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  >
                    <option value="">-- Choose Component --</option>
                    {activeComponents.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.maximum_contribution} marks • {c.component_type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Policy Version Status Alerts (Academic Integrity Gate) */}
              {isDraftPolicy && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>DRAFT POLICY REGULATION:</strong> Version v{selectedPolicyVer?.version_number} is currently in <em>DRAFT</em>. University academic integrity rules prevent appointing evaluators to unapproved drafts. Please activate this policy version under the <strong>Evaluation Policies</strong> tab first, or choose an <strong>ACTIVE</strong> / <strong>LOCKED</strong> version.
                  </div>
                </div>
              )}
              {isArchivedPolicy && (
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <div>
                    <strong>ARCHIVED POLICY:</strong> Version v{selectedPolicyVer?.version_number} is archived. Archived policies cannot receive new evaluator appointments.
                  </div>
                </div>
              )}

              {/* Assignment Role Selector & Component Warnings */}
              {isSupervisorComponent && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <strong>SUPERVISOR COMPONENT ISOLATION:</strong> Supervisor evaluation is conducted in Main SkillLinkr academic portal and cannot be assigned to evaluators here.
                </div>
              )}
              {isCustomComponent && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <strong>CUSTOM COMPONENT:</strong> Custom evaluation components are reserved for future policy extensions and cannot receive evaluator appointments.
                </div>
              )}

              {selectedComp && !isSupervisorComponent && !isCustomComponent && (
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">Assignment Role *</label>
                  <select
                    required
                    value={assignmentRole}
                    onChange={(e) => setAssignmentRole(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  >
                    {selectedComp.component_type === "INTERNAL_EXAMINER" && (
                      <option value="INTERNAL_EXAMINER">INTERNAL_EXAMINER (Internal University Faculty)</option>
                    )}
                    {selectedComp.component_type === "EXTERNAL_EXAMINER" && (
                      <>
                        <option value="EXTERNAL_EXAMINER">EXTERNAL_EXAMINER (External University Examiner)</option>
                        <option value="EXTERNAL_ACADEMIC">EXTERNAL_ACADEMIC (External Institution Academic)</option>
                        <option value="MODERATOR">MODERATOR (Evaluation Board Moderator)</option>
                      </>
                    )}
                    {selectedComp.component_type === "INDUSTRY" && (
                      <option value="INDUSTRY_EXPERT">INDUSTRY_EXPERT (Corporate / Industry Practitioner)</option>
                    )}
                    {selectedComp.component_type === "PANEL" && (
                      <option value="PANEL_MEMBER">PANEL_MEMBER (Defense Examination Committee Member)</option>
                    )}
                  </select>
                </div>
              )}

              {/* Dual Time Windows */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <span className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] block">
                  Dual Time Windows (View Window vs Evaluation Window)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-600 text-[11px] font-medium mb-1">View Materials From *</label>
                    <input
                      type="datetime-local"
                      required
                      value={viewFrom}
                      onChange={(e) => setViewFrom(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 text-[11px] font-medium mb-1">Evaluation Start *</label>
                    <input
                      type="datetime-local"
                      required
                      value={evalStart}
                      onChange={(e) => setEvalStart(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 text-[11px] font-medium mb-1">Evaluation End *</label>
                    <input
                      type="datetime-local"
                      required
                      value={evalEnd}
                      onChange={(e) => setEvalEnd(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Granular Material Permissions */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <span className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] block mb-2">
                  Material Permissions for this Assignment
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewProjectSummary}
                      onChange={(e) => setPermissions({ ...permissions, canViewProjectSummary: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Project Summary & Abstract</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewFinalReport}
                      onChange={(e) => setPermissions({ ...permissions, canViewFinalReport: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Final Report PDF</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewRepository}
                      onChange={(e) => setPermissions({ ...permissions, canViewRepository: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Code Repository</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewMilestones}
                      onChange={(e) => setPermissions({ ...permissions, canViewMilestones: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Milestone Submissions</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewProgress}
                      onChange={(e) => setPermissions({ ...permissions, canViewProgress: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Progress Reviews & Attendance</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewPreviousReviews}
                      onChange={(e) => setPermissions({ ...permissions, canViewPreviousReviews: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Prior Review Notes</span>
                  </label>
                </div>
              </div>

              {/* Modal Action Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-xs transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || isSupervisorConflict || isSupervisorComponent || isCustomComponent || isDraftPolicy || isArchivedPolicy}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-xs shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting ? "Appointing..." : "Confirm Assignment"}
                </button>
              </div>
            </form>
          )}

          {/* =========================================================================
              TAB 2: BULK FILE IMPORT (MATCHES students-faculty IMPORT EXACTLY)
             ========================================================================= */}
          {assignmentModalTab === "bulk" && (
            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Bulk Import Pre-Allocated Assignments</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Upload a CSV or XLSX file containing: <strong className="text-slate-700">Project Code, Evaluator Email, Component Name, Role, View From, Evaluation Start, Evaluation End</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadBulkTemplate}
                  className="px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors flex items-center gap-2 shrink-0"
                >
                  <Download className="w-4 h-4" /> Download Template
                </button>
              </div>

              {/* Academic Cycle, Policy & Component Selector for Bulk Import */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 shadow-sm">
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">
                    Academic Cycle *
                  </label>
                  <select
                    value={selectedCycleId}
                    onChange={(e) => {
                      setSelectedCycleId(e.target.value);
                      setSelectedPolicyVersionId("");
                      setSelectedComponentId("");
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                  >
                    <option value="">-- Choose Academic Cycle --</option>
                    {cycles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.code ? `(${c.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">
                    Evaluation Policy Version *
                  </label>
                  <select
                    value={selectedPolicyVersionId || targetVersionId || ""}
                    onChange={(e) => {
                      setSelectedPolicyVersionId(e.target.value);
                      setSelectedComponentId("");
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                  >
                    <option value="">-- Choose Policy Version --</option>
                    {selectablePolicies.map((pol) =>
                      pol.evaluation_policy_versions?.map((ver: any) => (
                        <option key={ver.id} value={ver.id}>
                          {pol.name} - v{ver.version_number} ({ver.status})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">
                    Default Evaluation Component
                  </label>
                  <select
                    value={selectedComponentId}
                    onChange={(e) => setSelectedComponentId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                  >
                    <option value="">-- Choose Component (or in file) --</option>
                    {activeComponents.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.maximum_contribution} marks • {c.component_type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <label className="flex-1 cursor-pointer w-full">
                  <div className="flex items-center justify-center w-full px-4 py-6 border-2 border-dashed border-slate-300 rounded-xl hover:bg-slate-100 transition-colors bg-white">
                    <div className="flex flex-col items-center gap-2">
                      <Upload className="w-6 h-6 text-slate-400" />
                      <span className="text-sm font-medium text-slate-600">
                        {bulkFile ? bulkFile.name : "Choose CSV or XLSX File"}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Supports .csv and Excel (.xlsx) files up to 5MB
                      </span>
                    </div>
                    <input
                      type="file"
                      accept=".csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      onChange={handleBulkFileUpload}
                      className="hidden"
                    />
                  </div>
                </label>

                <div className="flex sm:flex-col gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handlePreviewBulkFile}
                    disabled={bulkFileLoading || bulkFileCommitting || !bulkFile}
                    className="flex-1 px-5 py-2.5 bg-white border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-colors text-xs shadow-sm flex items-center justify-center gap-2"
                  >
                    {bulkFileLoading ? <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> : <Eye className="w-4 h-4" />}
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={handleCommitBulkFile}
                    disabled={bulkFileLoading || bulkFileCommitting || !bulkFile || (bulkFilePreview && bulkFilePreview.valid_count === 0)}
                    className="flex-1 px-5 py-2.5 bg-[#10b981] hover:bg-teal-700 text-white font-semibold rounded-xl disabled:opacity-50 transition-colors text-xs shadow-sm flex items-center justify-center gap-2"
                  >
                    {bulkFileCommitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    Commit
                  </button>
                </div>
              </div>

              {/* Material Permissions for this Bulk Import */}
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2 shadow-sm">
                <span className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] block mb-2">
                  Material Permissions for this Assignment
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewProjectSummary}
                      onChange={(e) => setPermissions({ ...permissions, canViewProjectSummary: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Project Summary & Abstract</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewFinalReport}
                      onChange={(e) => setPermissions({ ...permissions, canViewFinalReport: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Final Report PDF</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewRepository}
                      onChange={(e) => setPermissions({ ...permissions, canViewRepository: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Code Repository</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewMilestones}
                      onChange={(e) => setPermissions({ ...permissions, canViewMilestones: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Milestone Submissions</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewProgress}
                      onChange={(e) => setPermissions({ ...permissions, canViewProgress: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Progress Reviews & Attendance</span>
                  </label>
                  <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                    <input
                      type="checkbox"
                      checked={permissions.canViewPreviousReviews}
                      onChange={(e) => setPermissions({ ...permissions, canViewPreviousReviews: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700 font-medium">Prior Review Notes</span>
                  </label>
                </div>
              </div>

              {/* Preview Validation Card */}
              {bulkFilePreview && (
                <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm text-xs">
                  <div className="bg-slate-50 p-3.5 border-b border-slate-200 flex flex-wrap items-center gap-5">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium">Valid Pairs:</span>
                      <span className="font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        {bulkFilePreview.valid_count}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium">Errors:</span>
                      <span className="font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                        {bulkFilePreview.error_count}
                      </span>
                    </div>
                  </div>

                  {bulkFilePreview.errors?.length > 0 && (
                    <div className="p-3 bg-rose-50/50 border-b border-slate-200">
                      <p className="font-bold text-red-700 mb-1.5 uppercase text-[10px] tracking-wider">Validation Errors</p>
                      <ul className="text-red-600 space-y-1">
                        {bulkFilePreview.errors.slice(0, 10).map((e: any, i: number) => (
                          <li key={i} className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                            Row {e.row} ({e.item}): {e.error}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {bulkFilePreview.valid_rows?.length > 0 && (
                    <div className="overflow-x-auto max-h-56">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 font-semibold sticky top-0 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2">Row</th>
                            <th className="px-3 py-2">Project Code</th>
                            <th className="px-3 py-2">Team Name</th>
                            <th className="px-3 py-2">Evaluator</th>
                            <th className="px-3 py-2">Component</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {bulkFilePreview.valid_rows.slice(0, 25).map((row: any, idx: number) => (
                            <tr key={idx} className="hover:bg-slate-50/80">
                              <td className="px-3 py-2 text-slate-400">#{row.row}</td>
                              <td className="px-3 py-2 font-bold text-slate-800">{row.projectCode}</td>
                              <td className="px-3 py-2 text-slate-600">{row.teamName}</td>
                              <td className="px-3 py-2">
                                <span className="font-semibold text-slate-900 block">{row.evaluatorName}</span>
                                <span className="text-[10px] text-slate-400 font-mono">{row.evaluatorEmail}</span>
                              </td>
                              <td className="px-3 py-2 text-slate-600">{row.componentName}</td>
                              <td className="px-3 py-2">
                                <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                  Valid
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB 3: SMART RANDOM ALLOCATION ENGINE
             ========================================================================= */}
          {assignmentModalTab === "random" && (
            <div className="space-y-4">

              {/* Academic Cycle, Policy & Component Selector for Random Allocation */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">
                    Academic Cycle *
                  </label>
                  <select
                    value={selectedCycleId}
                    onChange={(e) => {
                      setSelectedCycleId(e.target.value);
                      setSelectedRandomProjectIds([]);
                      setRandomPreviewData(null);
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:ring-2 focus:ring-indigo-500 transition"
                  >
                    <option value="">-- Choose Academic Cycle --</option>
                    {cycles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.code ? `(${c.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">
                    Policy Version *
                  </label>
                  <select
                    value={selectedPolicyVersionId || targetVersionId || ""}
                    onChange={(e) => {
                      setSelectedPolicyVersionId(e.target.value);
                      setSelectedComponentId("");
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:ring-2 focus:ring-indigo-500 transition"
                  >
                    <option value="">-- Choose Policy Version --</option>
                    {selectablePolicies.map((pol) =>
                      pol.evaluation_policy_versions?.map((ver: any) => (
                        <option key={ver.id} value={ver.id}>
                          {pol.name} - v{ver.version_number} ({ver.status})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 text-xs font-semibold mb-1">
                    Evaluation Component *
                  </label>
                  <select
                    value={selectedComponentId}
                    onChange={(e) => setSelectedComponentId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:ring-2 focus:ring-indigo-500 transition"
                  >
                    <option value="">-- Choose Component --</option>
                    {activeComponents.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.maximum_contribution} marks • {c.component_type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              
              {/* Dual Selector: Projects (Left) vs Evaluators (Right) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* Left: Project Selector */}
                <div className="border border-slate-200 rounded-xl p-3.5 bg-white flex flex-col min-h-[380px]">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <h5 className="font-bold text-xs text-slate-900">1. Projects in Cycle</h5>
                      <span className="text-[10px] text-slate-400">
                        {selectedRandomProjectIds.length} of {selectableProjects.length} selected
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSelectedRandomProjectIds(selectableProjects.map(p => p.id))}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRandomProjectIds([])}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded"
                      >
                        Clear
                      </button>
                      <label className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded cursor-pointer border border-emerald-200 flex items-center gap-1 transition">
                        <Upload className="w-2.5 h-2.5" />
                        <span>{projectImportLoading ? "Importing..." : "Import List"}</span>
                        <input
                          type="file"
                          accept=".csv,.xlsx,.txt"
                          onChange={handleImportProjectList}
                          disabled={projectImportLoading}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  {projectFileNotice && (
                    <div className="mt-1.5 p-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[10px] text-emerald-800 font-medium flex items-center justify-between">
                      <span>{projectFileNotice}</span>
                      <button type="button" onClick={() => setProjectFileNotice(null)} className="text-emerald-600 hover:text-emerald-800 ml-1">✕</button>
                    </div>
                  )}

                  {/* Format helper guide for Projects */}
                  <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
                    <div className="flex items-center justify-between font-semibold text-slate-800 mb-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Import Format for Projects</span>
                      <button
                        type="button"
                        onClick={downloadSampleProjectList}
                        className="text-indigo-600 hover:text-indigo-700 underline text-[10px] font-bold"
                      >
                        Download Sample (.csv)
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 mb-1">
                      Accepts <strong>.csv, .xlsx, .txt</strong> with Project Codes (e.g. <code>PRJ-E6-33FA41</code> or <code>SL-0211F3F5-0004</code>), one per line or under header <code>Project Code</code>:
                    </p>
                    <div className="bg-white border border-slate-200 px-2 py-1.5 rounded font-mono text-[10px] text-slate-700 select-all leading-relaxed">
                      Project Code<br />
                      {selectableProjects[0]?.project_id_code || "PRJ-E6-33FA41"}<br />
                      {selectableProjects[1]?.project_id_code || "SL-0211F3F5-0004"}
                    </div>
                  </div>
                  <div className="my-2 relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search project code or team..."
                      value={randomProjectSearch}
                      onChange={e => setRandomProjectSearch(e.target.value)}
                      className="w-full pl-8 pr-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-1 pr-1 divide-y divide-slate-50">
                    {selectableProjects
                      .filter(p => !randomProjectSearch.trim() || 
                        (p.project_id_code || "").toLowerCase().includes(randomProjectSearch.toLowerCase()) ||
                        (p.team_name_snapshot || "").toLowerCase().includes(randomProjectSearch.toLowerCase())
                      )
                      .map((p) => {
                        const isSelected = selectedRandomProjectIds.includes(p.id);
                        return (
                          <label
                            key={p.id}
                            className={`flex items-start gap-2 p-1.5 rounded-lg cursor-pointer text-xs transition ${
                              isSelected ? "bg-indigo-50/60" : "hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedRandomProjectIds(prev => [...prev, p.id]);
                                } else {
                                  setSelectedRandomProjectIds(prev => prev.filter(id => id !== p.id));
                                }
                              }}
                              className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {p.project_id_code}
                              </div>
                              <div className="text-[11px] text-slate-600 truncate">
                                {p.team_name_snapshot}
                              </div>
                              {p.faculty_email && (
                                <div className="text-[10px] text-slate-400 truncate">
                                  Sup: {p.faculty_email}
                                </div>
                              )}
                            </div>
                          </label>
                        );
                      })}
                  </div>
                </div>

                {/* Right: Evaluators Selector */}
                <div className="border border-slate-200 rounded-xl p-3.5 bg-white flex flex-col min-h-[380px]">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <h5 className="font-bold text-xs text-slate-900">2. Evaluators Directory</h5>
                      <span className="text-[10px] text-slate-400">
                        {selectedRandomEvalIds.length} of {evaluators.length} selected
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSelectedRandomEvalIds(evaluators.map(e => e.id))}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRandomEvalIds([])}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded"
                      >
                        Clear
                      </button>
                      <label className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded cursor-pointer border border-emerald-200 flex items-center gap-1 transition">
                        <Upload className="w-2.5 h-2.5" />
                        <span>{evaluatorImportLoading ? "Importing..." : "Import List"}</span>
                        <input
                          type="file"
                          accept=".csv,.xlsx,.txt"
                          onChange={handleImportEvaluatorList}
                          disabled={evaluatorImportLoading}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  {evaluatorFileNotice && (
                    <div className="mt-1.5 p-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[10px] text-emerald-800 font-medium flex items-center justify-between">
                      <span>{evaluatorFileNotice}</span>
                      <button type="button" onClick={() => setEvaluatorFileNotice(null)} className="text-emerald-600 hover:text-emerald-800 ml-1">✕</button>
                    </div>
                  )}

                  {/* Format helper guide for Evaluators */}
                  <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
                    <div className="flex items-center justify-between font-semibold text-slate-800 mb-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Import Format for Evaluators</span>
                      <button
                        type="button"
                        onClick={downloadSampleEvaluatorList}
                        className="text-indigo-600 hover:text-indigo-700 underline text-[10px] font-bold"
                      >
                        Download Sample (.csv)
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 mb-1">
                      Accepts <strong>.csv, .xlsx, .txt</strong> with Evaluator Emails (e.g. <code>examiner@univ.ac.in</code>), one per line or under header <code>Email</code>:
                    </p>
                    <div className="bg-white border border-slate-200 px-2 py-1.5 rounded font-mono text-[10px] text-slate-700 select-all leading-relaxed">
                      Evaluator Email<br />
                      {evaluators[0]?.email || "e6_ext_6f6d094e@examiners.org"}<br />
                      {evaluators[1]?.email || "avg_ev3_c647886c@external-examiners.org"}
                    </div>
                  </div>
                  <div className="my-2 flex gap-1.5">
                    <select
                      value={randomEvalCategory}
                      onChange={e => setRandomEvalCategory(e.target.value)}
                      className="text-[10px] bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-700 focus:outline-none"
                    >
                      <option value="ALL">All Categories</option>
                      <option value="EXTERNAL_EXAMINER">External Examiner</option>
                      <option value="INTERNAL_EXAMINER">Internal Examiner</option>
                      <option value="INDUSTRY_EXPERT">Industry Expert</option>
                      <option value="EXTERNAL_ACADEMIC">External Academic</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Search name, email..."
                      value={randomEvalSearch}
                      onChange={e => setRandomEvalSearch(e.target.value)}
                      className="flex-1 px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-1 pr-1 divide-y divide-slate-50">
                    {evaluators
                      .filter(ev => {
                        if (randomEvalCategory !== "ALL" && ev.category !== randomEvalCategory) return false;
                        if (!randomEvalSearch.trim()) return true;
                        const q = randomEvalSearch.toLowerCase();
                        return (
                          (ev.name || "").toLowerCase().includes(q) ||
                          (ev.email || "").toLowerCase().includes(q) ||
                          (ev.institutionName || "").toLowerCase().includes(q)
                        );
                      })
                      .map((ev) => {
                        const isSelected = selectedRandomEvalIds.includes(ev.id);
                        return (
                          <label
                            key={ev.id}
                            className={`flex items-start gap-2 p-1.5 rounded-lg cursor-pointer text-xs transition ${
                              isSelected ? "bg-indigo-50/60" : "hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedRandomEvalIds(prev => [...prev, ev.id]);
                                } else {
                                  setSelectedRandomEvalIds(prev => prev.filter(id => id !== ev.id));
                                }
                              }}
                              className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {ev.name}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate font-mono">
                                {ev.email}
                              </div>
                              <div className="text-[10px] text-indigo-600 truncate mt-0.5">
                                {ev.category} • {ev.institutionName}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                  </div>
                </div>

              </div>

              {/* Strategy & Conflict Protection */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-800">
                    3. Allocation Strategy & Distribution Formula
                  </span>
                  <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Conflict of Interest Guard Active
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition ${
                    randomStrategy === "equal" ? "bg-white border-indigo-500 shadow-sm" : "bg-slate-100/50 border-slate-200"
                  }`}>
                    <input
                      type="radio"
                      name="randomStrategy"
                      checked={randomStrategy === "equal"}
                      onChange={() => setRandomStrategy("equal")}
                      className="mt-0.5 text-indigo-600"
                    />
                    <div>
                      <span className="font-bold text-slate-900 block">Equal Distribution (Balanced Round-Robin)</span>
                      <span className="text-[11px] text-slate-500 leading-tight block mt-0.5">
                        Evenly distributes {selectedRandomProjectIds.length} projects across {selectedRandomEvalIds.length} evaluators 
                        (~{selectedRandomEvalIds.length ? Math.ceil(selectedRandomProjectIds.length / selectedRandomEvalIds.length) : 0} projects each).
                      </span>
                    </div>
                  </label>

                  <label className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition ${
                    randomStrategy === "cap" ? "bg-white border-indigo-500 shadow-sm" : "bg-slate-100/50 border-slate-200"
                  }`}>
                    <input
                      type="radio"
                      name="randomStrategy"
                      checked={randomStrategy === "cap"}
                      onChange={() => setRandomStrategy("cap")}
                      className="mt-0.5 text-indigo-600"
                    />
                    <div className="flex-1">
                      <span className="font-bold text-slate-900 block">Custom Cap per Evaluator</span>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[11px] text-slate-500">Max per evaluator:</span>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={randomMaxPerEval}
                          onChange={e => setRandomMaxPerEval(Number(e.target.value))}
                          disabled={randomStrategy !== "cap"}
                          className="w-16 px-2 py-0.5 text-xs bg-white border border-slate-300 rounded font-bold"
                        />
                      </div>
                    </div>
                  </label>
                </div>

                {/* Material Permissions for this Assignment */}
                <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2">
                  <span className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] block mb-2">
                    Material Permissions for this Assignment
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                      <input
                        type="checkbox"
                        checked={permissions.canViewProjectSummary}
                        onChange={(e) => setPermissions({ ...permissions, canViewProjectSummary: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-slate-700 font-medium">Project Summary & Abstract</span>
                    </label>
                    <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                      <input
                        type="checkbox"
                        checked={permissions.canViewFinalReport}
                        onChange={(e) => setPermissions({ ...permissions, canViewFinalReport: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-slate-700 font-medium">Final Report PDF</span>
                    </label>
                    <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                      <input
                        type="checkbox"
                        checked={permissions.canViewRepository}
                        onChange={(e) => setPermissions({ ...permissions, canViewRepository: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-slate-700 font-medium">Code Repository</span>
                    </label>
                    <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                      <input
                        type="checkbox"
                        checked={permissions.canViewMilestones}
                        onChange={(e) => setPermissions({ ...permissions, canViewMilestones: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-slate-700 font-medium">Milestone Submissions</span>
                    </label>
                    <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                      <input
                        type="checkbox"
                        checked={permissions.canViewProgress}
                        onChange={(e) => setPermissions({ ...permissions, canViewProgress: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-slate-700 font-medium">Progress Reviews & Attendance</span>
                    </label>
                    <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/20 transition select-none">
                      <input
                        type="checkbox"
                        checked={permissions.canViewPreviousReviews}
                        onChange={(e) => setPermissions({ ...permissions, canViewPreviousReviews: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-slate-700 font-medium">Prior Review Notes</span>
                    </label>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleGenerateRandomAlloc}
                    disabled={randomGenerating || selectedRandomProjectIds.length === 0 || selectedRandomEvalIds.length === 0}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-semibold text-xs rounded-xl shadow-sm hover:shadow transition flex items-center gap-2 disabled:opacity-50"
                  >
                    {randomGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shuffle className="w-4 h-4" />}
                    Generate Random Allocation & Preview
                  </button>
                </div>
              </div>

              {/* Random Preview Section */}
              {randomPreviewData && (
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm space-y-3 p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <h5 className="font-bold text-xs text-slate-900">
                        Generated Allocation Preview ({randomPreviewData.assignedCount} Pairings)
                      </h5>
                      <span className="text-[11px] text-slate-500">
                        Unbiased random allocation generated with 0 supervisor conflicts.
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateRandomAlloc}
                        disabled={randomGenerating}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${randomGenerating ? "animate-spin" : ""}`} />
                        Shuffle / Re-roll
                      </button>
                      <button
                        type="button"
                        onClick={handleCommitRandomAlloc}
                        disabled={randomCommitting || randomPreviewData.assignedCount === 0}
                        className="px-4 py-1.5 bg-[#10b981] hover:bg-teal-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
                      >
                        {randomCommitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Commit All {randomPreviewData.assignedCount} Assignments
                      </button>
                    </div>
                  </div>

                  {/* Evaluator Distribution summary chips */}
                  {randomPreviewData.distributionSummary?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {randomPreviewData.distributionSummary.map((ds: any, idx: number) => (
                        <div
                          key={idx}
                          className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] flex items-center gap-1.5"
                        >
                          <span className="font-bold text-slate-800">{ds.name}:</span>
                          <span className="font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded">
                            {ds.assignedCount} projects
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Table of Pairings */}
                  <div className="overflow-x-auto max-h-60 border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-600 font-semibold sticky top-0 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Project Code</th>
                          <th className="px-3 py-2">Team Name</th>
                          <th className="px-3 py-2">Supervisor</th>
                          <th className="px-3 py-2">Assigned Evaluator</th>
                          <th className="px-3 py-2">Category</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {randomPreviewData.pairings.map((p: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50/80">
                            <td className="px-3 py-2 text-slate-400">#{idx + 1}</td>
                            <td className="px-3 py-2 font-bold text-slate-900">{p.projectCode}</td>
                            <td className="px-3 py-2 text-slate-600">{p.teamName}</td>
                            <td className="px-3 py-2 text-slate-400 font-mono text-[10px]">
                              {p.supervisorEmail || "-"}
                            </td>
                            <td className="px-3 py-2">
                              <span className="font-semibold text-slate-900 block">{p.evaluatorName}</span>
                              <span className="text-[10px] text-slate-400 font-mono">{p.evaluatorEmail}</span>
                            </td>
                            <td className="px-3 py-2">
                              <span className="text-[10px] text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100">
                                {p.evaluatorCategory}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                </div>
              )}

            </div>
          )}
          </div>
        </div>
      )}

      {/* Revocation Modal - Clean White Theme */}
      {showRevokeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 mb-1">Revoke Evaluator Appointment</h3>
            <p className="text-xs text-slate-500 mb-4">
              Revocation removes portal evaluation rights for this assignment. Historical records and audit trail are preserved permanently.
            </p>

            <div className="mb-4">
              <label className="block text-slate-700 text-xs font-semibold mb-1">Reason for Revocation *</label>
              <textarea
                required
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="e.g. Schedule conflict, faculty substitution, re-allocation..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                rows={3}
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowRevokeModal(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-xl transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRevokeAssignment}
                disabled={submitting}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl shadow-sm transition disabled:opacity-50"
              >
                {submitting ? "Revoking..." : "Confirm Revocation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
