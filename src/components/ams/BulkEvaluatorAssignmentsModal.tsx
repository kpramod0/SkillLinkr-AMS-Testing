"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X, Upload, Download, Sparkles, Shuffle, Layers, Calendar, Clock,
  FileSpreadsheet, CheckCircle2, AlertCircle, Eye, Loader2, Search,
  Users, Briefcase, Check, ArrowRight, ShieldCheck, AlertTriangle, RefreshCw
} from "lucide-react";

interface BulkEvaluatorAssignmentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAssignmentCommitted: () => void;
  institutionId: string;
  academicCycles: any[];
  currentCycleId?: string;
}

export function BulkEvaluatorAssignmentsModal({
  isOpen,
  onClose,
  onAssignmentCommitted,
  institutionId,
  academicCycles,
  currentCycleId
}: BulkEvaluatorAssignmentsModalProps) {
  // Mode selection
  const [method, setMethod] = useState<"file" | "random" | "panel">("file");

  // Common Cycle & Component selection
  const [selectedCycleId, setSelectedCycleId] = useState<string>(currentCycleId || (academicCycles?.[0]?.id || ""));
  const [selectedComponentId, setSelectedComponentId] = useState<string>("");
  const [activePolicyVersionId, setActivePolicyVersionId] = useState<string>("");
  const [components, setComponents] = useState<any[]>([]);

  // Time Windows
  const now = new Date();
  const defaultView = now.toISOString().slice(0, 16);
  const defaultStart = new Date(now.getTime() + 86400000).toISOString().slice(0, 16);
  const defaultEnd = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 16);

  const [viewFrom, setViewFrom] = useState(defaultView);
  const [evaluationStartAt, setEvaluationStartAt] = useState(defaultStart);
  const [evaluationEndAt, setEvaluationEndAt] = useState(defaultEnd);

  // Common Feedback Message
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Data Sources
  const [projects, setProjects] = useState<any[]>([]);
  const [evaluators, setEvaluators] = useState<any[]>([]);
  const [panels, setPanels] = useState<any[]>([]);
  const [loadingPrereqs, setLoadingPrereqs] = useState(false);

  // --- TAB 1: FILE IMPORT STATE ---
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<any | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileCommitting, setFileCommitting] = useState(false);

  // --- TAB 2: SMART RANDOM ALLOCATION STATE ---
  const [projectSearch, setProjectSearch] = useState("");
  const [evaluatorSearch, setEvaluatorSearch] = useState("");
  const [evaluatorCategoryFilter, setEvaluatorCategoryFilter] = useState("ALL");
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [selectedEvaluatorIds, setSelectedEvaluatorIds] = useState<string[]>([]);
  const [strategy, setStrategy] = useState<"equal" | "cap">("equal");
  const [maxPerEvaluator, setMaxPerEvaluator] = useState<number>(4);
  const [randomGenerating, setRandomGenerating] = useState(false);
  const [randomCommitting, setRandomCommitting] = useState(false);
  const [randomPreviewData, setRandomPreviewData] = useState<any | null>(null);

  // --- TAB 3: PANEL ASSIGNMENT STATE ---
  const [selectedPanelId, setSelectedPanelId] = useState("");
  const [panelAssigning, setPanelAssigning] = useState(false);

  // Load prerequisites when cycle or modal opens
  useEffect(() => {
    if (!isOpen) return;
    if (!selectedCycleId && academicCycles?.length > 0) {
      setSelectedCycleId(academicCycles[0].id);
    }
    loadCyclePrerequisites(selectedCycleId);
  }, [isOpen, selectedCycleId]);

  const loadCyclePrerequisites = async (cycleId: string) => {
    if (!cycleId) return;
    setLoadingPrereqs(true);
    setMessage(null);
    try {
      // 1. Load Allocations (Projects) for cycle
      const pRes = await fetch(`/api/ams/allocations?institution_id=${institutionId}&cycle_id=${cycleId}&limit=500`);
      if (pRes.ok) {
        const pData = await pRes.json();
        const allocs = pData.allocations || [];
        setProjects(allocs);
        // Default select all projects
        setSelectedProjectIds(allocs.map((a: any) => a.id));
      }

      // 2. Load Evaluators Directory
      const eRes = await fetch(`/api/ams/evaluators?institutionId=${institutionId}`);
      if (eRes.ok) {
        const eData = await eRes.json();
        const evals = eData.evaluators || [];
        setEvaluators(evals);
        // Default select external examiners
        const externals = evals.filter((ev: any) => ev.category === "EXTERNAL_EXAMINER");
        setSelectedEvaluatorIds(
          externals.length > 0 
            ? externals.map((ev: any) => ev.id) 
            : evals.map((ev: any) => ev.id)
        );
      }

      // 3. Load Policies & Components for cycle
      const polRes = await fetch(`/api/ams/policies?institutionId=${institutionId}`);
      if (polRes.ok) {
        const polData = await polRes.json();
        const activePol = (polData.policies || []).find((p: any) => p.status === "ACTIVE") || polData.policies?.[0];
        if (activePol) {
          setActivePolicyVersionId(activePol.id);
          const rawComps = activePol.components || [];
          const nonSup = rawComps.filter((c: any) => c.component_type !== "SUPERVISOR");
          setComponents(nonSup.length > 0 ? nonSup : rawComps);
          if (nonSup.length > 0 && !selectedComponentId) {
            setSelectedComponentId(nonSup[0].id);
          }
        }
      }

      // 4. Load Panels
      const panRes = await fetch(`/api/ams/evaluations/panels?institutionId=${institutionId}&cycleId=${cycleId}`);
      if (panRes.ok) {
        const panData = await panRes.json();
        const panelList = panData.panels || [];
        setPanels(panelList);
        if (panelList.length > 0 && !selectedPanelId) {
          setSelectedPanelId(panelList[0].id);
        }
      }
    } catch (err: any) {
      console.error("Failed to load cycle prerequisites:", err);
    } finally {
      setLoadingPrereqs(false);
    }
  };

  // Filtered Projects for Tab 2
  const filteredProjects = useMemo(() => {
    if (!projectSearch.trim()) return projects;
    const q = projectSearch.toLowerCase();
    return projects.filter(p => 
      (p.project_id_code || "").toLowerCase().includes(q) ||
      (p.team_name_snapshot || "").toLowerCase().includes(q) ||
      (p.faculty_email || "").toLowerCase().includes(q)
    );
  }, [projects, projectSearch]);

  // Filtered Evaluators for Tab 2
  const filteredEvaluators = useMemo(() => {
    return evaluators.filter(ev => {
      if (evaluatorCategoryFilter !== "ALL" && ev.category !== evaluatorCategoryFilter) return false;
      if (!evaluatorSearch.trim()) return true;
      const q = evaluatorSearch.toLowerCase();
      return (
        (ev.name || "").toLowerCase().includes(q) ||
        (ev.email || "").toLowerCase().includes(q) ||
        (ev.institutionName || "").toLowerCase().includes(q) ||
        (ev.department || "").toLowerCase().includes(q)
      );
    });
  }, [evaluators, evaluatorCategoryFilter, evaluatorSearch]);

  // --- TAB 1 HANDLERS (FILE UPLOAD) ---
  const handleDownloadTemplate = () => {
    window.location.href = "/api/ams/evaluator-assignments/bulk";
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setFile(e.target.files[0]);
      setFilePreview(null);
      setMessage(null);
    }
  };

  const handlePreviewFile = async () => {
    if (!file) {
      setMessage({ text: "Please select a CSV or XLSX file to preview.", type: "error" });
      return;
    }
    if (!selectedCycleId) {
      setMessage({ text: "Please select an Academic Cycle.", type: "error" });
      return;
    }
    setFileLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("cycleId", selectedCycleId);
      formData.append("institutionId", institutionId);
      formData.append("preview", "true");
      formData.append("file", file);

      const res = await fetch("/api/ams/evaluator-assignments/bulk", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview validation failed");
      setFilePreview(data);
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
      setFileLoading(false);
    }
  };

  const handleCommitFile = async () => {
    if (!file) {
      setMessage({ text: "Please select a file to commit.", type: "error" });
      return;
    }
    setFileCommitting(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("cycleId", selectedCycleId);
      formData.append("institutionId", institutionId);
      formData.append("preview", "false");
      formData.append("file", file);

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
      setFilePreview(null);
      setFile(null);
      onAssignmentCommitted();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to commit assignments", type: "error" });
    } finally {
      setFileCommitting(false);
    }
  };

  // --- TAB 2 HANDLERS (SMART RANDOM ALLOCATION) ---
  const handleGenerateRandom = async () => {
    if (!selectedCycleId) {
      setMessage({ text: "Please select an Academic Cycle.", type: "error" });
      return;
    }
    if (!selectedComponentId) {
      setMessage({ text: "Please select an Evaluation Component.", type: "error" });
      return;
    }
    if (selectedProjectIds.length === 0) {
      setMessage({ text: "Please select at least 1 project to assign.", type: "error" });
      return;
    }
    if (selectedEvaluatorIds.length === 0) {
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
          policyVersionId: activePolicyVersionId,
          projectIds: selectedProjectIds,
          evaluatorIds: selectedEvaluatorIds,
          strategy,
          maxPerEvaluator,
          viewFrom: new Date(viewFrom).toISOString(),
          evaluationStartAt: new Date(evaluationStartAt).toISOString(),
          evaluationEndAt: new Date(evaluationEndAt).toISOString(),
          preview: true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Random allocation generation failed");
      setRandomPreviewData(data);
      setMessage({
        text: `Successfully randomized! Generated ${data.assignedCount} project-evaluator pairings across ${data.totalEvaluators} evaluators.`,
        type: "success"
      });
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to generate random allocation", type: "error" });
    } finally {
      setRandomGenerating(false);
    }
  };

  const handleCommitRandom = async () => {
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
          policyVersionId: activePolicyVersionId,
          projectIds: selectedProjectIds,
          evaluatorIds: selectedEvaluatorIds,
          strategy,
          maxPerEvaluator,
          viewFrom: new Date(viewFrom).toISOString(),
          evaluationStartAt: new Date(evaluationStartAt).toISOString(),
          evaluationEndAt: new Date(evaluationEndAt).toISOString(),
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
      onAssignmentCommitted();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to commit random assignments", type: "error" });
    } finally {
      setRandomCommitting(false);
    }
  };

  // --- TAB 3 HANDLERS (ASSIGN FROM PANEL) ---
  const handleAssignPanel = async () => {
    if (!selectedPanelId) {
      setMessage({ text: "Please select an Evaluation Panel.", type: "error" });
      return;
    }
    if (!selectedComponentId) {
      setMessage({ text: "Please select an Evaluation Component.", type: "error" });
      return;
    }
    if (selectedProjectIds.length === 0) {
      setMessage({ text: "Please select at least 1 project for this panel.", type: "error" });
      return;
    }

    setPanelAssigning(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ams/evaluator-assignments/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "panel",
          institutionId,
          cycleId: selectedCycleId,
          panelId: selectedPanelId,
          projectIds: selectedProjectIds,
          componentId: selectedComponentId,
          policyVersionId: activePolicyVersionId,
          viewFrom: new Date(viewFrom).toISOString(),
          evaluationStartAt: new Date(evaluationStartAt).toISOString(),
          evaluationEndAt: new Date(evaluationEndAt).toISOString(),
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Panel assignment failed");

      setMessage({
        text: `Assigned panel to ${data.assignedProjects} project(s) successfully!`,
        type: "success"
      });
      onAssignmentCommitted();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to assign panel", type: "error" });
    } finally {
      setPanelAssigning(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-4xl w-full p-5 sm:p-6 shadow-2xl max-h-[94vh] flex flex-col text-slate-800">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-50 to-teal-50 border border-teal-100 flex items-center justify-center text-teal-600 shadow-sm shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Bulk & Smart Evaluator Assignment Hub
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload pre-allocated mappings or let the system allocate projects randomly and fairly.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Feedback message */}
        {message && (
          <div
            className={`mt-4 p-3.5 rounded-xl text-xs flex items-center gap-2.5 border shrink-0 shadow-sm ${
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto mt-4 space-y-5 pr-1">

          {/* Section 1: Cycle & Component Selector */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Academic Cycle *
              </label>
              <select
                value={selectedCycleId}
                onChange={(e) => {
                  setSelectedCycleId(e.target.value);
                  setFilePreview(null);
                  setRandomPreviewData(null);
                }}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
              >
                {academicCycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Evaluation Component *
              </label>
              <select
                value={selectedComponentId}
                onChange={(e) => setSelectedComponentId(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
              >
                {components.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.maximum_contribution} marks max - {c.component_type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section 2: Method Selector ("First ask admin: upload allocated list or system allocate randomly") */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2 uppercase tracking-wider">
              Choose Assignment Workflow
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Option A: File Upload */}
              <button
                type="button"
                onClick={() => setMethod("file")}
                className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between ${
                  method === "file"
                    ? "border-teal-500 bg-teal-50/50 ring-2 ring-teal-500/20"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <FileSpreadsheet className={`w-4 h-4 ${method === "file" ? "text-teal-600" : "text-slate-400"}`} />
                  <span className="font-bold text-xs text-slate-900">Upload Pre-Allocated File</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Upload CSV/XLSX mapping project codes directly to evaluator emails.
                </p>
              </button>

              {/* Option B: Random Allocation Engine */}
              <button
                type="button"
                onClick={() => setMethod("random")}
                className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between ${
                  method === "random"
                    ? "border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-500/20"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Shuffle className={`w-4 h-4 ${method === "random" ? "text-indigo-600" : "text-slate-400"}`} />
                  <span className="font-bold text-xs text-slate-900">Smart Random Allocation</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  System evenly & randomly distributes projects across evaluators with conflict avoidance.
                </p>
              </button>

              {/* Option C: Assign from Panel */}
              <button
                type="button"
                onClick={() => setMethod("panel")}
                className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between ${
                  method === "panel"
                    ? "border-purple-500 bg-purple-50/50 ring-2 ring-purple-500/20"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Layers className={`w-4 h-4 ${method === "panel" ? "text-purple-600" : "text-slate-400"}`} />
                  <span className="font-bold text-xs text-slate-900">Assign from Panel</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Appoint an entire Examination Panel and its member examiners to projects.
                </p>
              </button>
            </div>
          </div>

          {/* =========================================================================
              METHOD 1: FILE UPLOAD (MATCHES students-faculty IMPORT EXACTLY)
             ========================================================================= */}
          {method === "file" && (
            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Bulk Import Pre-Allocated Assignments</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Required columns: <strong className="text-slate-700">Project Code, Evaluator Email, Component Name, Role, View From, Evaluation Start, Evaluation End</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors flex items-center gap-2 shrink-0"
                >
                  <Download className="w-4 h-4" /> Download Template
                </button>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <label className="flex-1 cursor-pointer w-full">
                  <div className="flex items-center justify-center w-full px-4 py-6 border-2 border-dashed border-slate-300 rounded-xl hover:bg-slate-100 transition-colors bg-white">
                    <div className="flex flex-col items-center gap-2">
                      <Upload className="w-6 h-6 text-slate-400" />
                      <span className="text-sm font-medium text-slate-600">
                        {file ? file.name : "Choose CSV or XLSX File"}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Supports .csv and Excel (.xlsx) files up to 5MB
                      </span>
                    </div>
                    <input
                      type="file"
                      accept=".csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </div>
                </label>

                <div className="flex sm:flex-col gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handlePreviewFile}
                    disabled={fileLoading || fileCommitting || !file}
                    className="flex-1 px-5 py-2.5 bg-white border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-colors text-xs shadow-sm flex items-center justify-center gap-2"
                  >
                    {fileLoading ? <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> : <Eye className="w-4 h-4" />}
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={handleCommitFile}
                    disabled={fileLoading || fileCommitting || !file || (filePreview && filePreview.valid_count === 0)}
                    className="flex-1 px-5 py-2.5 bg-[#10b981] hover:bg-teal-700 text-white font-semibold rounded-xl disabled:opacity-50 transition-colors text-xs shadow-sm flex items-center justify-center gap-2"
                  >
                    {fileCommitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    Commit
                  </button>
                </div>
              </div>

              {/* Preview Validation Card */}
              {filePreview && (
                <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm text-xs">
                  <div className="bg-slate-50 p-3.5 border-b border-slate-200 flex flex-wrap items-center gap-5">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium">Valid Pairs:</span>
                      <span className="font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        {filePreview.valid_count}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium">Errors:</span>
                      <span className="font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                        {filePreview.error_count}
                      </span>
                    </div>
                  </div>

                  {filePreview.errors?.length > 0 && (
                    <div className="p-3 bg-rose-50/50 border-b border-slate-200">
                      <p className="font-bold text-red-700 mb-1.5 uppercase text-[10px] tracking-wider">Validation Errors</p>
                      <ul className="text-red-600 space-y-1">
                        {filePreview.errors.slice(0, 10).map((e: any, i: number) => (
                          <li key={i} className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                            Row {e.row} ({e.item}): {e.error}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {filePreview.valid_rows?.length > 0 && (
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
                          {filePreview.valid_rows.slice(0, 25).map((row: any, idx: number) => (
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
              METHOD 2: SMART RANDOM ALLOCATION ENGINE
             ========================================================================= */}
          {method === "random" && (
            <div className="space-y-4">
              
              {/* Dual Selector: Projects (Left) vs Evaluators (Right) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* Left: Project Selector */}
                <div className="border border-slate-200 rounded-xl p-3.5 bg-white flex flex-col h-[280px]">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <h5 className="font-bold text-xs text-slate-900">1. Projects in Cycle</h5>
                      <span className="text-[10px] text-slate-400">
                        {selectedProjectIds.length} of {projects.length} selected
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedProjectIds(projects.map(p => p.id))}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedProjectIds([])}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="my-2 relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search project code or team..."
                      value={projectSearch}
                      onChange={e => setProjectSearch(e.target.value)}
                      className="w-full pl-8 pr-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-1 pr-1 divide-y divide-slate-50">
                    {filteredProjects.map((p) => {
                      const isSelected = selectedProjectIds.includes(p.id);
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
                                setSelectedProjectIds(prev => [...prev, p.id]);
                              } else {
                                setSelectedProjectIds(prev => prev.filter(id => id !== p.id));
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
                <div className="border border-slate-200 rounded-xl p-3.5 bg-white flex flex-col h-[280px]">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <h5 className="font-bold text-xs text-slate-900">2. Evaluators Directory</h5>
                      <span className="text-[10px] text-slate-400">
                        {selectedEvaluatorIds.length} of {evaluators.length} selected
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedEvaluatorIds(filteredEvaluators.map(e => e.id))}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedEvaluatorIds([])}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="my-2 flex gap-1.5">
                    <select
                      value={evaluatorCategoryFilter}
                      onChange={e => setEvaluatorCategoryFilter(e.target.value)}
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
                      value={evaluatorSearch}
                      onChange={e => setEvaluatorSearch(e.target.value)}
                      className="flex-1 px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-1 pr-1 divide-y divide-slate-50">
                    {filteredEvaluators.map((ev) => {
                      const isSelected = selectedEvaluatorIds.includes(ev.id);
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
                                setSelectedEvaluatorIds(prev => [...prev, ev.id]);
                              } else {
                                setSelectedEvaluatorIds(prev => prev.filter(id => id !== ev.id));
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
                    strategy === "equal" ? "bg-white border-indigo-500 shadow-sm" : "bg-slate-100/50 border-slate-200"
                  }`}>
                    <input
                      type="radio"
                      name="strategy"
                      checked={strategy === "equal"}
                      onChange={() => setStrategy("equal")}
                      className="mt-0.5 text-indigo-600"
                    />
                    <div>
                      <span className="font-bold text-slate-900 block">Equal Distribution (Balanced Round-Robin)</span>
                      <span className="text-[11px] text-slate-500 leading-tight block mt-0.5">
                        Evenly distributes {selectedProjectIds.length} projects across {selectedEvaluatorIds.length} evaluators 
                        (~{selectedEvaluatorIds.length ? Math.ceil(selectedProjectIds.length / selectedEvaluatorIds.length) : 0} projects each).
                      </span>
                    </div>
                  </label>

                  <label className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition ${
                    strategy === "cap" ? "bg-white border-indigo-500 shadow-sm" : "bg-slate-100/50 border-slate-200"
                  }`}>
                    <input
                      type="radio"
                      name="strategy"
                      checked={strategy === "cap"}
                      onChange={() => setStrategy("cap")}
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
                          value={maxPerEvaluator}
                          onChange={e => setMaxPerEvaluator(Number(e.target.value))}
                          disabled={strategy !== "cap"}
                          className="w-16 px-2 py-0.5 text-xs bg-white border border-slate-300 rounded font-bold"
                        />
                      </div>
                    </div>
                  </label>
                </div>

                {/* Time Windows */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Material View From
                    </label>
                    <input
                      type="datetime-local"
                      value={viewFrom}
                      onChange={e => setViewFrom(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Evaluation Start At
                    </label>
                    <input
                      type="datetime-local"
                      value={evaluationStartAt}
                      onChange={e => setEvaluationStartAt(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Evaluation End At
                    </label>
                    <input
                      type="datetime-local"
                      value={evaluationEndAt}
                      onChange={e => setEvaluationEndAt(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleGenerateRandom}
                    disabled={randomGenerating || selectedProjectIds.length === 0 || selectedEvaluatorIds.length === 0}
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
                        onClick={handleGenerateRandom}
                        disabled={randomGenerating}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${randomGenerating ? "animate-spin" : ""}`} />
                        Shuffle / Re-roll
                      </button>
                      <button
                        type="button"
                        onClick={handleCommitRandom}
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

          {/* =========================================================================
              METHOD 3: ASSIGN FROM EVALUATION PANEL
             ========================================================================= */}
          {method === "panel" && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Assign from Examination Panel</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Appoints all member evaluators of the selected panel to the selected projects in a single step.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Select Examination Panel *
                  </label>
                  <select
                    value={selectedPanelId}
                    onChange={e => setSelectedPanelId(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                  >
                    {panels.length === 0 ? (
                      <option value="">No panels configured for this cycle</option>
                    ) : (
                      panels.map(pan => (
                        <option key={pan.id} value={pan.id}>
                          {pan.name} ({pan.members?.length || 0} members - {pan.status})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Target Projects ({selectedProjectIds.length} Selected)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600 bg-white border border-slate-200 px-3 py-2 rounded-xl flex-1 truncate">
                      {selectedProjectIds.length} project(s) currently selected
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedProjectIds(projects.map(p => p.id))}
                      className="px-3 py-2 bg-indigo-50 text-indigo-700 rounded-xl text-xs font-semibold hover:bg-indigo-100 transition shrink-0"
                    >
                      Select All
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleAssignPanel}
                  disabled={panelAssigning || !selectedPanelId || selectedProjectIds.length === 0}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white font-semibold text-xs rounded-xl shadow-sm hover:shadow transition flex items-center gap-2 disabled:opacity-50"
                >
                  {panelAssigning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                  Assign Panel to Selected Projects
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 pt-4 mt-4 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            {method === "file" && "File Upload Mode"}
            {method === "random" && `Smart Random Engine • ${selectedProjectIds.length} projects, ${selectedEvaluatorIds.length} evaluators`}
            {method === "panel" && "Panel Appointment Mode"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
}
