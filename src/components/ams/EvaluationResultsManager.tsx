"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Award, CheckCircle, Clock, AlertCircle, Eye,
  RefreshCw, ShieldCheck, ChevronRight, ChevronDown, ChevronUp, FileText,
  UserCheck, AlertTriangle, Layers, Users, Sparkles,
  Download, FileSpreadsheet, ArrowLeft, Filter, Search,
  Check, X
} from "lucide-react";
import type { ProjectResultReadiness, ProvisionalResultSnapshot, StudentResultItem } from "@/lib/evaluation-result-composition-service";

interface EvaluationResultsManagerProps {
  institutionId: string;
  isSuperAdmin: boolean;
  academicCycles?: Array<{ id: string; name: string }>;
}

export function EvaluationResultsManager({
  institutionId,
  isSuperAdmin,
  academicCycles = []
}: EvaluationResultsManagerProps) {
  const [selectedCycleId, setSelectedCycleId] = useState<string>("");
  const [projects, setProjects] = useState<Array<{ id: string; project_id_code: string; team_name_snapshot: string }>>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("ALL");
  const [readiness, setReadiness] = useState<ProjectResultReadiness | null>(null);
  const [provisionalResult, setProvisionalResult] = useState<ProvisionalResultSnapshot | null>(null);

  // Cycle Overview State
  const [cycleOverview, setCycleOverview] = useState<{
    projects: any[];
    stats: any;
  } | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewSearch, setOverviewSearch] = useState("");
  const [expandedMobileProjects, setExpandedMobileProjects] = useState<Record<string, boolean>>({});

  const toggleMobileProject = (projectId: string) => {
    setExpandedMobileProjects((prev) => ({
      ...prev,
      [projectId]: !prev[projectId]
    }));
  };

  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingReadiness, setLoadingReadiness] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Export Modal State
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv">("xlsx");
  const [exportScope, setExportScope] = useState<"summary" | "breakdown">("summary");
  const [exportTarget, setExportTarget] = useState<"ALL" | "SELECTED">("ALL");
  const [exporting, setExporting] = useState(false);

  // Initialize selected cycle
  useEffect(() => {
    if (academicCycles.length > 0 && !selectedCycleId) {
      setSelectedCycleId(academicCycles[0].id);
    }
  }, [academicCycles]);

  // Load projects & cycle overview for selected cycle
  useEffect(() => {
    if (!selectedCycleId) return;
    setLoadingProjects(true);
    setError(null);
    setReadiness(null);
    setProvisionalResult(null);

    fetch(`/api/ams/allocations?cycle_id=${selectedCycleId}`)
      .then((res) => res.json())
      .then((data) => {
        const allocs = Array.isArray(data) ? data : data.allocations || [];
        setProjects(allocs);
      })
      .catch((err) => {
        console.error("Error loading projects:", err);
        setError("Failed to load academic projects");
      })
      .finally(() => setLoadingProjects(false));

    loadCycleOverview(selectedCycleId);
  }, [selectedCycleId]);

  const loadCycleOverview = async (cycleId: string) => {
    if (!cycleId) return;
    setLoadingOverview(true);
    try {
      const res = await fetch(`/api/ams/evaluations/results/cycle-overview?cycle_id=${cycleId}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setCycleOverview({
          projects: data.projects || [],
          stats: data.stats || null
        });
      }
    } catch (err) {
      console.error("Error loading cycle overview:", err);
    } finally {
      setLoadingOverview(false);
    }
  };

  // Load readiness and provisional result when a specific project is selected
  const fetchProjectData = async (projectId: string) => {
    if (!projectId || projectId === "ALL") return;
    setLoadingReadiness(true);
    setError(null);

    try {
      // 1. Fetch Readiness
      const rRes = await fetch(`/api/ams/evaluations/results/readiness?project_id=${projectId}`);
      if (!rRes.ok) {
        const errData = await rRes.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${rRes.status}`);
      }
      const rData: ProjectResultReadiness = await rRes.json();
      setReadiness(rData);

      // 2. Fetch Provisional Result if generated
      const pRes = await fetch(`/api/ams/evaluations/results/provisional?project_id=${projectId}`);
      if (pRes.ok) {
        const pData = await pRes.json();
        setProvisionalResult(pData.result || null);
      } else {
        setProvisionalResult(null);
      }
    } catch (err: any) {
      console.error("Error fetching project result state:", err);
      setError(err.message || "Failed to load project result data");
    } finally {
      setLoadingReadiness(false);
    }
  };

  useEffect(() => {
    if (selectedProjectId && selectedProjectId !== "ALL") {
      fetchProjectData(selectedProjectId);
    } else {
      setReadiness(null);
      setProvisionalResult(null);
    }
  }, [selectedProjectId]);

  const handleGenerateProvisionalResult = async (targetProjId?: string) => {
    const projId = targetProjId || selectedProjectId;
    if (!projId || projId === "ALL") return;
    setGenerating(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch("/api/ams/evaluations/results/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: projId })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate provisional result");
      }

      if (projId === selectedProjectId) {
        setProvisionalResult(data.result);
      }

      if (data.alreadyGenerated) {
        setSuccessMessage("Provisional result already exists for this exact source snapshot. Loaded existing Version " + data.result.versionNumber + ".");
      } else {
        setSuccessMessage("Provisional Result Version " + data.result.versionNumber + " generated successfully!");
      }

      // Refresh data
      if (projId === selectedProjectId) {
        fetchProjectData(projId);
      }
      if (selectedCycleId) {
        loadCycleOverview(selectedCycleId);
      }
    } catch (err: any) {
      console.error("Error generating result:", err);
      setError(err.message || "Failed to compose result");
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadExport = async () => {
    if (!selectedCycleId) return;
    setExporting(true);
    setError(null);

    try {
      const targetProj = exportTarget === "SELECTED" && selectedProjectId !== "ALL" 
        ? selectedProjectId 
        : "ALL";

      const res = await fetch("/api/ams/evaluations/results/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycleId: selectedCycleId,
          projectId: targetProj,
          format: exportFormat,
          exportScope: exportScope
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "Failed to generate export file");
      }

      const contentDisposition = res.headers.get("content-disposition");
      let filename = `SkillLinkr_Official_Results_${exportScope === "summary" ? "Summary" : "Breakdown"}_${Date.now()}.${exportFormat}`;
      if (contentDisposition && contentDisposition.includes("filename=")) {
        const match = contentDisposition.match(/filename="?([^"]+)"?/);
        if (match && match[1]) filename = match[1];
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setIsExportModalOpen(false);
      setSuccessMessage(`Export downloaded successfully: ${filename}`);
    } catch (err: any) {
      console.error("Export download error:", err);
      setError(err.message || "Failed to download export file");
    } finally {
      setExporting(false);
    }
  };

  const filteredOverviewProjects = useMemo(() => {
    if (!cycleOverview?.projects) return [];
    if (!overviewSearch.trim()) return cycleOverview.projects;
    const q = overviewSearch.toLowerCase().trim();
    return cycleOverview.projects.filter(p => 
      (p.projectCode && p.projectCode.toLowerCase().includes(q)) ||
      (p.teamName && p.teamName.toLowerCase().includes(q)) ||
      (p.supervisorEmail && p.supervisorEmail.toLowerCase().includes(q))
    );
  }, [cycleOverview, overviewSearch]);

  const activeCycleName = academicCycles.find(c => c.id === selectedCycleId)?.name || "Current Cycle";

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Official Result Composition Engine</h2>
          <p className="text-sm text-[#6b6b80] mt-1">
            Compose deterministic capstone results combining faculty supervisor assessment with external/internal evaluator marks according to frozen policy versions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setExportTarget(selectedProjectId !== "ALL" ? "SELECTED" : "ALL");
              setIsExportModalOpen(true);
            }}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition-colors shadow-sm inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export Results
          </button>

          <button
            onClick={() => {
              if (selectedProjectId === "ALL") {
                loadCycleOverview(selectedCycleId);
              } else {
                fetchProjectData(selectedProjectId);
              }
            }}
            disabled={loadingReadiness || loadingOverview}
            className="px-3 py-2 bg-white border border-[#d4d4dc] hover:bg-[#f7f7f9] text-[#1a1a2e] text-xs font-semibold rounded-xl transition-colors shadow-sm inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingReadiness || loadingOverview ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* NOTIFICATIONS */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 font-bold">&times;</button>
        </div>
      )}

      {successMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="text-emerald-600 hover:text-emerald-800 font-bold">&times;</button>
        </div>
      )}

      {/* FILTER BAR: CYCLE & PROJECT SELECTION */}
      <div className="p-4 bg-white border border-[#d4d4dc] rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center gap-4">
        <div className="flex-1">
          <label className="text-[11px] font-bold text-[#6b6b80] uppercase tracking-wider block mb-1">
            Academic Cycle
          </label>
          <select
            value={selectedCycleId}
            onChange={(e) => setSelectedCycleId(e.target.value)}
            className="w-full text-xs font-medium px-3 py-2 bg-white border border-[#d4d4dc] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {academicCycles.length === 0 && <option value="">No cycles available</option>}
            {academicCycles.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div className="flex-1">
          <label className="text-[11px] font-bold text-[#6b6b80] uppercase tracking-wider block mb-1">
            Select Capstone Project
          </label>
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            disabled={loadingProjects}
            className="w-full text-xs font-medium px-3 py-2 bg-white border border-[#d4d4dc] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
          >
            <option value="ALL">All Capstone Projects (Cycle Overview)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.project_id_code?.toUpperCase()}] — {p.team_name_snapshot}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* VIEW 1: ALL CAPSTONE PROJECTS OVERVIEW */}
      {selectedProjectId === "ALL" && (
        <div className="space-y-6">
          {/* KPI CARDS */}
          {cycleOverview?.stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 bg-white border border-[#e4e4e8] rounded-2xl shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Total Projects</span>
                <span className="text-2xl font-bold text-slate-900 mt-1 block">{cycleOverview.stats.totalProjects}</span>
              </div>
              <div className="p-4 bg-white border border-[#e4e4e8] rounded-2xl shadow-2xs">
                <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider block">Provisional Generated</span>
                <span className="text-2xl font-bold text-blue-700 mt-1 block">{cycleOverview.stats.provisionalCount}</span>
              </div>
              <div className="p-4 bg-white border border-[#e4e4e8] rounded-2xl shadow-2xs">
                <span className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider block">Ready for Review</span>
                <span className="text-2xl font-bold text-emerald-700 mt-1 block">{cycleOverview.stats.readyCount}</span>
              </div>
              <div className="p-4 bg-white border border-[#e4e4e8] rounded-2xl shadow-2xs">
                <span className="text-[11px] font-bold text-amber-600 uppercase tracking-wider block">Average Final Score</span>
                <span className="text-2xl font-bold text-amber-700 mt-1 block">
                  {cycleOverview.stats.averageScore !== null ? `${cycleOverview.stats.averageScore}%` : "N/A"}
                </span>
              </div>
            </div>
          )}

          {/* PROJECTS TABLE CARD */}
          <div className="bg-white border border-[#d4d4dc] rounded-2xl p-3.5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#1a1a2e]">All Capstone Projects Overview</h3>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  Showing all projects in {activeCycleName}. Select any project to drill down or evaluate.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search project code, team, faculty..."
                  value={overviewSearch}
                  onChange={(e) => setOverviewSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            {loadingOverview ? (
              <div className="py-12 text-center">
                <div className="w-7 h-7 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                <p className="text-xs text-slate-500">Loading cycle projects overview...</p>
              </div>
            ) : filteredOverviewProjects.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No capstone projects found matching your search.
              </div>
            ) : (
              <>
                {/* PHONE VIEW (md:hidden): Zero horizontal scrolling. Shows Project ID, Final Marks, and Drop Down Arrow button */}
                <div className="block md:hidden space-y-2.5">
                  {filteredOverviewProjects.map((p) => {
                    const isExpanded = !!expandedMobileProjects[p.projectId];
                    return (
                      <div
                        key={p.projectId}
                        className="bg-white border border-[#e4e4e8] rounded-xl overflow-hidden shadow-2xs transition-all"
                      >
                        {/* Always visible header row: Project ID, Final Marks, Drop Down Arrow */}
                        <div
                          onClick={() => toggleMobileProject(p.projectId)}
                          className="p-3.5 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-slate-50/80 active:bg-slate-100/70 transition-colors"
                          role="button"
                          tabIndex={0}
                          aria-expanded={isExpanded}
                          aria-label={`Toggle details for project ${p.projectCode}`}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              toggleMobileProject(p.projectId);
                            }
                          }}
                        >
                          {/* Left: Project ID & Team Name */}
                          <div className="min-w-0 flex-1">
                            <span className="font-bold font-mono text-sm text-indigo-700 tracking-tight block truncate">
                              {p.projectCode}
                            </span>
                            <span className="text-[11px] text-slate-500 block truncate mt-0.5">
                              {p.teamName}
                            </span>
                          </div>

                          {/* Middle/Right: Final Marks */}
                          <div className="text-right shrink-0">
                            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Final Marks</div>
                            {p.rawTotal !== null ? (
                              <div className="flex items-baseline justify-end gap-1 mt-0.5">
                                <span className="font-bold text-slate-900 text-sm">{p.rawTotal}</span>
                                <span className="text-[10px] text-slate-400">/{p.maximumMarks}</span>
                                <span className="text-[11px] font-bold text-indigo-600 ml-1">({p.normalizedPercentage}%)</span>
                              </div>
                            ) : (
                              <span className="text-slate-400 text-xs italic">Not Composed</span>
                            )}
                          </div>

                          {/* Right: Drop Down Arrow button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleMobileProject(p.projectId);
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50/80 transition-colors shrink-0"
                            aria-label={isExpanded ? "Collapse complete details" : "Expand complete details"}
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-200 ${
                                isExpanded ? "rotate-180 text-indigo-600" : ""
                              }`}
                            />
                          </button>
                        </div>

                        {/* Collapsible Complete Details Panel */}
                        {isExpanded && (
                          <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 bg-slate-50/60 space-y-3 text-xs">
                            <div className="grid grid-cols-2 gap-2.5 pt-1">
                              <div>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                  Supervisor
                                </span>
                                <span className="font-medium text-slate-700 truncate block mt-0.5">
                                  {p.supervisorEmail || "N/A"}
                                </span>
                              </div>

                              <div>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                  Result Status
                                </span>
                                <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  p.status === "PROVISIONAL" ? "bg-blue-100 text-blue-800" :
                                  p.status === "READY_FOR_REVIEW" ? "bg-emerald-100 text-emerald-800" :
                                  p.status === "BLOCKED" ? "bg-red-100 text-red-800" :
                                  "bg-amber-100 text-amber-800"
                                }`}>
                                  {p.status}
                                </span>
                              </div>

                              <div>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                  Components Ready
                                </span>
                                <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  p.submittedRequiredComponentsCount >= p.requiredComponentsCount
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : "bg-amber-50 text-amber-700 border border-amber-200"
                                }`}>
                                  {p.submittedRequiredComponentsCount} / {p.requiredComponentsCount} Ready
                                </span>
                              </div>

                              <div>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                  Supervisor Marks
                                </span>
                                <span className="font-medium text-slate-700 block mt-0.5">
                                  {p.supervisorContribution !== null ? `${p.supervisorContribution} / ${p.supervisorMax}` : "—"}
                                </span>
                              </div>

                              <div>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                  Evaluator Marks
                                </span>
                                <span className="font-medium text-slate-700 block mt-0.5">
                                  {p.evaluatorContribution !== null ? `${p.evaluatorContribution} / ${p.evaluatorMax}` : "—"}
                                </span>
                              </div>

                              <div>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                  Full Score %
                                </span>
                                <span className="font-bold text-indigo-700 block mt-0.5">
                                  {p.normalizedPercentage !== null ? `${p.normalizedPercentage}%` : "—"}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedProjectId(p.projectId)}
                              className="w-full mt-2 py-2 px-3 text-xs font-semibold text-indigo-700 bg-white border border-indigo-200 hover:bg-indigo-50 hover:border-indigo-300 rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-2xs"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View Complete Project Breakdown & Drill Down
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* DESKTOP TABLE VIEW (hidden on mobile, visible on md and up) */}
                <div className="hidden md:block overflow-x-auto border border-[#e4e4e8] rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#f7f7f9] border-b border-[#e4e4e8] text-[#6b6b80] font-bold uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Project</th>
                        <th className="py-3 px-3">Supervisor</th>
                        <th className="py-3 px-3 text-center">Components Ready</th>
                        <th className="py-3 px-3 text-center">Result Status</th>
                        <th className="py-3 px-3 text-right">Supervisor Marks</th>
                        <th className="py-3 px-3 text-right">Evaluator Marks</th>
                        <th className="py-3 px-4 text-right">Final Marks</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e4e4e8]">
                      {filteredOverviewProjects.map((p) => (
                        <tr key={p.projectId} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold font-mono text-indigo-700">{p.projectCode}</div>
                            <div className="text-[11px] text-slate-600">{p.teamName}</div>
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            {p.supervisorEmail || "N/A"}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                              p.submittedRequiredComponentsCount >= p.requiredComponentsCount
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-amber-50 text-amber-700 border border-amber-200"
                            }`}>
                              {p.submittedRequiredComponentsCount} / {p.requiredComponentsCount} Ready
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              p.status === "PROVISIONAL" ? "bg-blue-100 text-blue-800" :
                              p.status === "READY_FOR_REVIEW" ? "bg-emerald-100 text-emerald-800" :
                              p.status === "BLOCKED" ? "bg-red-100 text-red-800" :
                              "bg-amber-100 text-amber-800"
                            }`}>
                              {p.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-slate-800">
                            {p.supervisorContribution !== null ? (
                              <span>{p.supervisorContribution} <span className="text-[10px] text-slate-400">/ {p.supervisorMax}</span></span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-slate-800">
                            {p.evaluatorContribution !== null ? (
                              <span>{p.evaluatorContribution} <span className="text-[10px] text-slate-400">/ {p.evaluatorMax}</span></span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {p.rawTotal !== null ? (
                              <div>
                                <span className="font-bold text-slate-900">{p.rawTotal}</span>
                                <span className="text-[10px] text-slate-400"> / {p.maximumMarks}</span>
                                <div className="text-[10px] font-semibold text-indigo-600">{p.normalizedPercentage}%</div>
                              </div>
                            ) : (
                              <span className="text-slate-400 text-xs italic">Not Composed</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => setSelectedProjectId(p.projectId)}
                              className="px-2.5 py-1 text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                            >
                              View Details
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: INDIVIDUAL PROJECT RESULT READINESS & BREAKDOWN */}
      {selectedProjectId !== "ALL" && (
        loadingReadiness ? (
          <div className="p-12 text-center bg-white border border-[#d4d4dc] rounded-2xl shadow-sm">
            <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-xs text-[#6b6b80]">Evaluating policy and component readiness...</p>
          </div>
        ) : readiness ? (
          <div className="space-y-6">
            {/* BACK TO ALL PROJECTS BUTTON */}
            <div>
              <button
                onClick={() => setSelectedProjectId("ALL")}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to All Capstone Projects Overview
              </button>
            </div>

            {/* RESULT READINESS CARD */}
            <div className="bg-white border border-[#d4d4dc] rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-[#e4e4e8] gap-4">
                <div>
                  <span className="text-[11px] font-bold text-[#6b6b80] uppercase tracking-wider block">
                    Project Result Readiness
                  </span>
                  <h3 className="text-lg font-bold text-[#1a1a2e] mt-0.5">
                    {readiness.projectCode} — {readiness.teamName}
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-[#6b6b80]">
                    <span>Policy: <strong className="text-[#1a1a2e]">Version {readiness.policyVersionNumber || "N/A"}</strong></span>
                    <span>•</span>
                    <span>Roster: <strong className="text-[#1a1a2e]">V{readiness.rosterVersionNumber || "N/A"}</strong></span>
                    <span>•</span>
                    <span>Max Marks: <strong className="text-[#1a1a2e]">{readiness.policyMaximumMarks || 100}</strong></span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 ${
                    readiness.status === "READY_FOR_REVIEW" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                    readiness.status === "PROVISIONAL" ? "bg-blue-50 text-blue-700 border border-blue-200" :
                    readiness.status === "BLOCKED" ? "bg-red-50 text-red-700 border border-red-200" :
                    "bg-amber-50 text-amber-700 border border-amber-200"
                  }`}>
                    {readiness.status === "READY_FOR_REVIEW" && <CheckCircle className="w-4 h-4 text-emerald-600" />}
                    {readiness.status === "PROVISIONAL" && <Sparkles className="w-4 h-4 text-blue-600" />}
                    {readiness.status === "BLOCKED" && <AlertTriangle className="w-4 h-4 text-red-600" />}
                    {readiness.status === "INCOMPLETE" && <Clock className="w-4 h-4 text-amber-600" />}
                    {readiness.status.replace(/_/g, " ")}
                  </span>

                  <button
                    onClick={() => handleGenerateProvisionalResult()}
                    disabled={generating || (readiness.status !== "READY_FOR_REVIEW" && readiness.status !== "PROVISIONAL")}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-sm ${
                      readiness.status === "READY_FOR_REVIEW" || readiness.status === "PROVISIONAL"
                        ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                        : "bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200"
                    }`}
                  >
                    {generating ? "Composing..." : readiness.status === "PROVISIONAL" ? "Re-evaluate Result" : "Generate Provisional Result"}
                  </button>
                </div>
              </div>

              {/* BLOCKING REASONS (IF ANY) */}
              {readiness.blockingReasons.length > 0 && (
                <div className="mt-4 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-amber-800 text-xs">
                  <div className="font-bold flex items-center gap-1.5 mb-1 text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    Readiness Criteria Gaps:
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-amber-700 text-[11px] ml-1">
                    {readiness.blockingReasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* REQUIRED COMPONENTS STATUS BREAKDOWN */}
              <div className="mt-5">
                <h4 className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider mb-3">
                  Evaluation Components ({readiness.submittedRequiredComponentsCount} / {readiness.requiredComponentsCount} Required Ready)
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {readiness.components.map((comp) => (
                    <div
                      key={comp.componentId}
                      className="p-3.5 rounded-xl border border-[#e4e4e8] bg-[#fbfbfe] hover:bg-white transition-all space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-xs text-[#1a1a2e]">{comp.componentName}</div>
                          <div className="text-[10px] text-[#6b6b80] font-mono mt-0.5">
                            {comp.componentType} • {comp.scoringScope}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          comp.status === "SUBMITTED" ? "bg-emerald-100 text-emerald-800" :
                          comp.status === "DRAFT" ? "bg-amber-100 text-amber-800" :
                          comp.status === "PANEL_PENDING" ? "bg-indigo-100 text-indigo-800" :
                          comp.status === "NOT_ASSIGNED" ? "bg-slate-100 text-slate-700 border border-slate-200" :
                          "bg-red-100 text-red-800"
                        }`}>
                          {comp.status === "NOT_ASSIGNED" ? "NOT APPOINTED (SUPERVISOR FINAL)" : comp.status}
                        </span>
                      </div>

                      <div className="pt-2 border-t border-[#e4e4e8] flex items-center justify-between text-xs">
                        <span className="text-[#6b6b80]">
                          Weight: <strong>{comp.maximumContribution} Marks</strong>
                          {comp.status === "NOT_ASSIGNED" && <span className="text-slate-500 text-[10px] ml-1.5 font-medium">(No Evaluator Appointed)</span>}
                        </span>
                        {comp.status === "SUBMITTED" && comp.normalizedContribution !== null && (
                          <span className="text-emerald-700 font-bold">
                            Contrib: {comp.normalizedContribution} / {comp.maximumContribution}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* PROVISIONAL RESULT SNAPSHOT DISPLAY */}
            {provisionalResult && (
              <div className="bg-white border border-[#d4d4dc] rounded-2xl p-6 shadow-sm space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#e4e4e8] gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-[#1a1a2e]">
                        Provisional Capstone Result
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200">
                        VERSION {provisionalResult.versionNumber} • PROVISIONAL
                      </span>
                    </div>
                    <p className="text-xs text-[#6b6b80] mt-1">
                      Calculated on {new Date(provisionalResult.calculatedAt).toLocaleString()} • Strictly Immutable Audit Snapshot
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="text-2xl font-black text-indigo-700">
                      {provisionalResult.rawTotal !== null ? provisionalResult.rawTotal : "N/A"} / {provisionalResult.maximumMarks}
                    </div>
                    <div className="text-xs font-semibold text-[#6b6b80]">
                      {provisionalResult.normalizedPercentage !== null ? `${provisionalResult.normalizedPercentage}%` : "Provisional Total"}
                    </div>
                  </div>
                </div>

                {/* COMPONENT BREAKDOWN SUMMARY */}
                <div>
                  <h4 className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider mb-3">
                    Component Contribution Breakdown
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    {provisionalResult.components.map((c, idx) => (
                      <div key={idx} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="text-[11px] font-bold text-slate-800">{c.componentName}</div>
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5">{c.componentType}</div>
                        <div className="mt-2 text-base font-bold text-[#1a1a2e]">
                          {c.normalizedContribution !== null ? c.normalizedContribution : "N/A"}{" "}
                          <span className="text-xs font-normal text-slate-500">/ {c.maximumContribution}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* PER-STUDENT RESULT TABLE */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider">
                      Student Result Breakdown ({provisionalResult.students.length} Roster Students)
                    </h4>
                    <span className="text-[11px] text-[#6b6b80]">
                      ABSENT and WITHHELD students are strictly isolated from numeric totals.
                    </span>
                  </div>

                  <div className="overflow-x-auto border border-[#e4e4e8] rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#f7f7f9] border-b border-[#e4e4e8] text-[#6b6b80] font-bold uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-4">Student</th>
                          {provisionalResult.components.map((c, i) => (
                            <th key={i} className="py-2.5 px-3 text-center">{c.componentName}</th>
                          ))}
                          <th className="py-2.5 px-3 text-center">Status</th>
                          <th className="py-2.5 px-4 text-right">Provisional Total</th>
                          <th className="py-2.5 px-4 text-right">Percentage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e4e4e8]">
                        {provisionalResult.students.map((st) => (
                          <tr key={st.rosterMemberId} className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-3 px-4 font-medium text-[#1a1a2e]">
                              {st.studentEmail || "Student"}
                            </td>
                            {st.components.map((sc, i) => (
                              <td key={i} className="py-3 px-3 text-center">
                                {sc.componentStatus === "WITHHELD" ? (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">WITHHELD</span>
                                ) : sc.componentStatus === "ABSENT" ? (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">ABSENT</span>
                                ) : sc.normalizedContribution !== null ? (
                                  <span className="font-semibold text-slate-800">{sc.normalizedContribution} / {sc.maximumContribution}</span>
                                ) : (
                                  <span className="text-slate-400">N/A</span>
                                )}
                              </td>
                            ))}
                            <td className="py-3 px-3 text-center">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                st.resultStatus === "CALCULATED" ? "bg-emerald-100 text-emerald-800" :
                                st.resultStatus === "ABSENT" ? "bg-amber-100 text-amber-800" :
                                st.resultStatus === "WITHHELD" ? "bg-purple-100 text-purple-800" :
                                "bg-red-100 text-red-800"
                              }`}>
                                {st.resultStatus}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-bold text-[#1a1a2e]">
                              {st.resultStatus === "CALCULATED" && st.roundedTotal !== null ? (
                                `${st.roundedTotal} / ${st.maximumMarks}`
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-semibold text-indigo-600">
                              {st.resultStatus === "CALCULATED" && st.normalizedPercentage !== null ? (
                                `${st.normalizedPercentage}%`
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : null
      )}

      {/* EXPORT OPTIONS MODAL */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Export Official Results</h3>
                  <p className="text-xs text-slate-500">Configure report contents and aggregation format</p>
                </div>
              </div>
              <button
                onClick={() => setIsExportModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5">
              {/* Scope Selector */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-2">1. Export Scope</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setExportTarget("ALL")}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      exportTarget === "ALL"
                        ? "border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-600/10"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="font-semibold text-xs text-slate-900">All Capstone Projects</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">All projects in {activeCycleName}</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportTarget("SELECTED")}
                    disabled={selectedProjectId === "ALL"}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selectedProjectId === "ALL"
                        ? "border-slate-200 bg-slate-50 opacity-50 cursor-not-allowed"
                        : exportTarget === "SELECTED"
                        ? "border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-600/10"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="font-semibold text-xs text-slate-900">Selected Project Only</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {selectedProjectId !== "ALL" ? readiness?.projectCode || "Current project" : "Select a project first"}
                    </div>
                  </button>
                </div>
              </div>

              {/* Components / Breakdown Question */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-2">
                  2. What components do you want to export?
                </label>
                <div className="space-y-3">
                  {/* Option 1: Summary / Final Scores */}
                  <label
                    onClick={() => setExportScope("summary")}
                    className={`p-4 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                      exportScope === "summary"
                        ? "border-indigo-600 bg-indigo-50/40 ring-2 ring-indigo-600/10"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <input
                      type="radio"
                      name="exportScope"
                      checked={exportScope === "summary"}
                      onChange={() => setExportScope("summary")}
                      className="mt-1 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">Final Scores Only (Summary)</span>
                        <span className="px-2 py-0.2 rounded text-[10px] font-bold bg-slate-100 text-slate-700">Compact</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Exports the final marks of Supervisor, final marks of Evaluators, and combined Final Total marks per student without individual component columns.
                      </p>
                    </div>
                  </label>

                  {/* Option 2: Full Breakdown */}
                  <label
                    onClick={() => setExportScope("breakdown")}
                    className={`p-4 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                      exportScope === "breakdown"
                        ? "border-indigo-600 bg-indigo-50/40 ring-2 ring-indigo-600/10"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <input
                      type="radio"
                      name="exportScope"
                      checked={exportScope === "breakdown"}
                      onChange={() => setExportScope("breakdown")}
                      className="mt-1 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">Complete Breakdown of Marks</span>
                        <span className="px-2 py-0.2 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">Comprehensive</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Exports all individual components, calculates the subtotal sum of Supervisor marks, subtotal sum of Evaluator marks, and sums both for final marks.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Format Selection */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-2">3. File Format</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setExportFormat("xlsx")}
                    className={`p-3 rounded-xl border flex items-center justify-between text-left transition-all ${
                      exportFormat === "xlsx"
                        ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/10 text-emerald-900"
                        : "border-slate-200 hover:border-slate-300 bg-white text-slate-700"
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-xs">Excel (.xlsx)</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Styled institutional workbook</div>
                    </div>
                    {exportFormat === "xlsx" && <Check className="w-4 h-4 text-emerald-600" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportFormat("csv")}
                    className={`p-3 rounded-xl border flex items-center justify-between text-left transition-all ${
                      exportFormat === "csv"
                        ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/10 text-emerald-900"
                        : "border-slate-200 hover:border-slate-300 bg-white text-slate-700"
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-xs">CSV (.csv)</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Universal data format</div>
                    </div>
                    {exportFormat === "csv" && <Check className="w-4 h-4 text-emerald-600" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Formula injection protected • Clean institutional format
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsExportModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExport}
                  disabled={exporting}
                  className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all shadow-sm inline-flex items-center gap-2"
                >
                  {exporting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Generating Report...
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      Download Export
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
