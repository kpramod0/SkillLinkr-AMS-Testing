"use client";

import React, { useState, useEffect, useMemo } from "react";
import { 
  Award, CheckCircle, Clock, AlertCircle, Eye, 
  Send, ShieldCheck, X, FileText, ChevronDown, ChevronRight,
  Download, RefreshCw, Search, Filter, FileSpreadsheet, Check
} from "lucide-react";

interface EvaluationItem {
  id: string;
  allocation_id: string;
  project_id_code: string;
  team_name: string;
  faculty_email: string | null;
  scheme_name: string | null;
  scheme_total_marks: number;
  status: "draft" | "submitted";
  audience?: "both" | "academic" | "ams" | "students" | "private" | string;
  publication_status: "unpublished" | "published";
  published_at: string | null;
  roster_version: number;
  student_count: number;
  submitted_at: string | null;
  created_at: string;
  cycle_id?: string;
  cycle_name?: string | null;
  students: Array<{
    student_id: string;
    student_email: string | null;
    total_score: number;
    feedback: string | null;
  }>;
}

interface EvaluationsPublicationManagerProps {
  access: {
    isSuperAdmin: boolean;
    isAdmin: boolean;
    domain: string | null;
    institutionId: string | null;
    institutionName: string | null;
  };
}

export function EvaluationsPublicationManager({ access }: EvaluationsPublicationManagerProps) {
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters
  const [cycles, setCycles] = useState<any[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState<string>("ALL");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Publish Modal State
  const [publishingItem, setPublishingItem] = useState<EvaluationItem | null>(null);
  const [releaseNote, setReleaseNote] = useState("");
  const [isPublishing, setIsPublishing] = useState(false);
  const [isPublishingAll, setIsPublishingAll] = useState(false);

  // Inspection Drawer State
  const [inspectedItem, setInspectedItem] = useState<EvaluationItem | null>(null);

  // Export Modal State
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv">("xlsx");
  const [exportScope, setExportScope] = useState<"summary" | "breakdown">("summary");
  const [exportTarget, setExportTarget] = useState<"ALL" | "SELECTED">("ALL");
  const [exporting, setExporting] = useState(false);

  const fetchEvaluations = async () => {
    setLoading(true);
    setError(null);
    try {
      const email = access?.domain ? `admin@${access.domain}` : "admin@kiit.ac.in";
      const res = await fetch("/api/ams/evaluations", {
        credentials: "include",
        headers: {
          "x-user-email": email
        }
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `Failed to load evaluations (HTTP ${res.status})`);
      }
      const data = await res.json();
      setEvaluations(data);
    } catch (err: any) {
      console.error("Error loading evaluations:", err);
      setError(err.message || "Failed to load evaluations");
    } finally {
      setLoading(false);
    }
  };

  const fetchCycles = async () => {
    try {
      const res = await fetch("/api/ams/cycles");
      if (res.ok) {
        const data = await res.json();
        setCycles(data.cycles || []);
      }
    } catch (err) {
      console.error("Error loading cycles:", err);
    }
  };

  useEffect(() => {
    fetchEvaluations();
    fetchCycles();
  }, []);

  const handleConfirmPublish = async () => {
    if (!publishingItem) return;
    setIsPublishing(true);
    setError(null);
    try {
      const email = access?.domain ? `admin@${access.domain}` : "admin@kiit.ac.in";
      const res = await fetch(`/api/ams/evaluations/${publishingItem.id}/publish`, {
        method: "POST",
        credentials: "include",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": email
        },
        body: JSON.stringify({ release_note: releaseNote.trim() || undefined })
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.message || body.error || `Publish failed (HTTP ${res.status})`);
      }

      setSuccessMessage(`Evaluation for ${publishingItem.project_id_code} (${publishingItem.team_name}) published successfully!`);
      setPublishingItem(null);
      setReleaseNote("");
      await fetchEvaluations();
    } catch (err: any) {
      console.error("Error publishing evaluation:", err);
      setError(err.message || "Failed to publish evaluation");
    } finally {
      setIsPublishing(false);
    }
  };

  const availableCycleOptions = useMemo(() => {
    const map = new Map<string, string>();
    (cycles || []).forEach((c: any) => {
      if (c?.id) map.set(c.id, c.name);
    });
    (evaluations || []).forEach((ev: any) => {
      if (ev?.cycle_id && !map.has(ev.cycle_id)) {
        map.set(ev.cycle_id, ev.cycle_name || "Academic Cycle");
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [cycles, evaluations]);

  const availableProjects = useMemo(() => {
    if (selectedCycleId === "ALL") return evaluations;
    const selectedCycle = availableCycleOptions.find(c => c.id === selectedCycleId);
    const selectedCycleName = selectedCycle?.name?.toLowerCase().trim();

    return evaluations.filter((ev: any) => {
      if (ev.cycle_id === selectedCycleId) return true;
      const evName = (ev.cycle_name || "").toLowerCase().trim();
      const code = (ev.project_id_code || "").toLowerCase();
      const team = (ev.team_name || "").toLowerCase();
      const isMiniCycle = selectedCycleName?.includes("mini") || selectedCycleId?.toLowerCase()?.includes("mini");
      const isMiniProject = code.includes("-mn") || code.includes("mn2026") || team.includes("mini");

      if (isMiniCycle && isMiniProject) return true;
      if (selectedCycleName && evName && (
        selectedCycleName === evName || 
        selectedCycleName.includes(evName) || 
        evName.includes(selectedCycleName)
      )) {
        return true;
      }
      return false;
    });
  }, [evaluations, selectedCycleId, availableCycleOptions]);

  const filteredEvaluations = useMemo(() => {
    const selectedCycle = availableCycleOptions.find(c => c.id === selectedCycleId);
    const selectedCycleName = selectedCycle?.name?.toLowerCase().trim();

    return evaluations.filter((ev) => {
      if (selectedCycleId !== "ALL") {
        const matchesCycleId = ev.cycle_id === selectedCycleId;
        const evCycleName = (ev.cycle_name || "").toLowerCase().trim();
        const code = (ev.project_id_code || "").toLowerCase();
        const team = (ev.team_name || "").toLowerCase();
        const isMiniCycle = selectedCycleName?.includes("mini") || selectedCycleId?.toLowerCase()?.includes("mini");
        const isMiniProject = code.includes("-mn") || code.includes("mn2026") || team.includes("mini");

        const matchesCycleName = Boolean(selectedCycleName && evCycleName && (
          selectedCycleName === evCycleName || 
          selectedCycleName.includes(evCycleName) || 
          evCycleName.includes(selectedCycleName)
        ));

        if (!matchesCycleId && !matchesCycleName && !(isMiniCycle && isMiniProject)) {
          return false;
        }
      }
      if (selectedProjectId !== "ALL" && ev.allocation_id !== selectedProjectId && ev.id !== selectedProjectId) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const code = (ev.project_id_code || "").toLowerCase();
        const team = (ev.team_name || "").toLowerCase();
        const faculty = (ev.faculty_email || "").toLowerCase();
        const cycle = (ev.cycle_name || "").toLowerCase();
        const scheme = (ev.scheme_name || "").toLowerCase();
        return code.includes(q) || team.includes(q) || faculty.includes(q) || cycle.includes(q) || scheme.includes(q);
      }
      return true;
    });
  }, [evaluations, selectedCycleId, selectedProjectId, searchQuery, availableCycleOptions]);

  const unpublishedItems = useMemo(() => {
    return filteredEvaluations.filter(ev => !(ev as any).is_published && ev.publication_status !== "published");
  }, [filteredEvaluations]);

  const unpublishedCount = unpublishedItems.length;

  const handlePublishAll = async () => {
    if (unpublishedItems.length === 0) return;
    
    const count = unpublishedItems.length;
    const confirmed = window.confirm(
      `Publish All Results?\n\nThis will publish all ${count} unpublished evaluation result(s) for the selected cycle and projects, making them visible to students immediately.\n\nDo you want to proceed?`
    );
    if (!confirmed) return;

    setIsPublishingAll(true);
    setError(null);
    try {
      const email = access?.domain ? `admin@${access.domain}` : "admin@kiit.ac.in";
      
      const publishPromises = unpublishedItems.map(item =>
        fetch(`/api/ams/evaluations/${item.id}/publish`, {
          method: "POST",
          credentials: "include",
          headers: { 
            "Content-Type": "application/json",
            "x-user-email": email
          },
          body: JSON.stringify({ release_note: "Published via Publish All" })
        }).then(async res => {
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.message || `Failed to publish ${item.project_id_code}`);
          }
          return res.json();
        })
      );

      await Promise.all(publishPromises);
      setSuccessMessage(`Successfully published all ${count} evaluation result(s)! Students can now view their grades.`);
      await fetchEvaluations();
    } catch (err: any) {
      console.error("Error in Publish All:", err);
      setError(err.message || "Failed to publish some evaluations");
      await fetchEvaluations();
    } finally {
      setIsPublishingAll(false);
    }
  };

  const handleDownloadExport = async () => {
    setExporting(true);
    setError(null);

    try {
      const targetAllocationId = exportTarget === "SELECTED" && selectedProjectId !== "ALL" 
        ? selectedProjectId 
        : "ALL";

      // Use selected cycle if specified, otherwise fall back to first available cycle
      const cycleId = selectedCycleId !== "ALL"
        ? selectedCycleId
        : (evaluations[0]?.cycle_id || "0211f3f5-914a-4373-b363-c50b58acbc0c");

      const res = await fetch("/api/ams/evaluations/results/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycleId: cycleId,
          projectId: targetAllocationId,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Academic Evaluations & Result Publication</h2>
          <p className="text-sm text-[#6b6b80] mt-1">
            Review faculty-submitted capstone evaluations and officially publish results to eligible roster students.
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
            onClick={fetchEvaluations}
            disabled={loading}
            className="px-4 py-2 bg-white border border-[#d4d4dc] hover:bg-[#f7f7f9] text-[#1a1a2e] text-xs font-semibold rounded-xl transition-colors shadow-sm inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* FILTER BAR: CYCLE, PROJECT SELECTION & SEARCH */}
      <div className="p-4 bg-white border border-[#d4d4dc] rounded-2xl shadow-sm grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="text-[11px] font-bold text-[#6b6b80] uppercase tracking-wider block mb-1">
            Filter By Academic Cycle
          </label>
          <select
            value={selectedCycleId}
            onChange={(e) => {
              setSelectedCycleId(e.target.value);
              setSelectedProjectId("ALL");
            }}
            className="w-full text-xs font-semibold px-3 py-2 bg-white border border-[#d4d4dc] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Academic Cycles</option>
            {availableCycleOptions.map((c, idx) => (
              <option key={`cycle-opt-${c.id}-${idx}`} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[11px] font-bold text-[#6b6b80] uppercase tracking-wider block mb-1">
            Select Capstone Project
          </label>
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="w-full text-xs font-medium px-3 py-2 bg-white border border-[#d4d4dc] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
          >
            <option value="ALL">
              All Capstone Projects {selectedCycleId !== "ALL" ? "(Selected Cycle)" : "(Cycle Overview)"}
            </option>
            {availableProjects.map((ev, idx) => (
              <option key={`proj-opt-${ev.id || ev.allocation_id}-${idx}`} value={ev.allocation_id || ev.id}>
                [{ev.project_id_code?.toUpperCase()}] — {ev.team_name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[11px] font-bold text-[#6b6b80] uppercase tracking-wider block mb-1">
            Search Projects
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search code, team, faculty, cycle..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#d4d4dc] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              onClick={handlePublishAll}
              disabled={isPublishingAll || unpublishedCount === 0}
              title={unpublishedCount === 0 ? "All matching evaluations are already published" : `Publish all ${unpublishedCount} unpublished result(s)`}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition-all shadow-sm whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
            >
              <Send className={`w-3.5 h-3.5 ${isPublishingAll ? "animate-pulse" : ""}`} />
              {isPublishingAll ? "Publishing..." : `Publish All (${unpublishedCount})`}
            </button>
          </div>
        </div>
      </div>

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

      {loading ? (
        <div className="p-12 text-center bg-white border border-[#d4d4dc] rounded-2xl shadow-sm">
          <div className="w-8 h-8 border-2 border-[#10b981] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-[#6b6b80]">Loading evaluation records...</p>
        </div>
      ) : filteredEvaluations.length === 0 ? (
        <div className="p-12 text-center bg-white border border-[#d4d4dc] rounded-2xl shadow-sm">
          <Award className="w-12 h-12 text-[#6b6b80] mx-auto mb-3 opacity-50" />
          <h3 className="font-bold text-base text-[#1a1a2e]">No Evaluations Found</h3>
          <p className="text-xs text-[#6b6b80] max-w-sm mx-auto mt-1">
            {searchQuery || selectedProjectId !== "ALL" || selectedCycleId !== "ALL"
              ? "No evaluations match your selected filter criteria."
              : "Faculty supervisors have not submitted any evaluations for your assigned institution yet."}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f7f9] border-b border-[#d4d4dc] text-[#6b6b80] font-bold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Supervisor</th>
                  <th className="py-3 px-4">Scheme</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Sharing Scope</th>
                  <th className="py-3 px-4">Publication</th>
                  <th className="py-3 px-4">Roster</th>
                  <th className="py-3 px-4">Students</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d4d4dc]">
                {filteredEvaluations.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#f7f7f9]/50 transition-colors">
                    <td className="py-3 px-4 font-medium">
                      <div className="font-bold text-[#1a1a2e] font-mono tracking-wider">{ev.project_id_code?.toUpperCase()}</div>
                      <div className="text-[11px] text-[#6b6b80]">{ev.team_name}</div>
                    </td>
                    <td className="py-3 px-4 text-[#1a1a2e]">
                      {ev.faculty_email || "Unassigned"}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-[#1a1a2e]">{ev.scheme_name || "Standard Rubric"}</span>
                      <span className="text-[10px] text-[#6b6b80] block">Max {ev.scheme_total_marks} Marks</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-block ${
                        ev.status === "submitted" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                        "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}>
                        {ev.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {ev.audience === "both" ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 inline-flex items-center gap-1">
                          Admin & Students
                        </span>
                      ) : (ev.audience === "academic" || ev.audience === "ams") ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 inline-flex items-center gap-1">
                          Admin Only
                        </span>
                      ) : ev.audience === "students" ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 inline-flex items-center gap-1">
                          Students Only
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center gap-1">
                          {ev.audience || "Shared"}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-block ${
                        ev.publication_status === "published" ? "bg-blue-50 text-blue-700 border border-blue-200" :
                        "bg-slate-100 text-slate-600 border border-slate-200"
                      }`}>
                        {ev.publication_status === "published" ? "PUBLISHED" : "UNPUBLISHED"}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#6b6b80]">
                      V{ev.roster_version}
                    </td>
                    <td className="py-3 px-4">
                      <button 
                        onClick={() => setInspectedItem(ev)}
                        className="text-indigo-600 hover:text-indigo-800 font-semibold inline-flex items-center gap-1 hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {ev.student_count} Students
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {ev.status === "submitted" && ev.publication_status === "unpublished" ? (
                        <button
                          onClick={() => setPublishingItem(ev)}
                          className="px-3 py-1.5 bg-[#10b981] hover:bg-teal-700 text-white font-bold text-xs rounded-xl shadow-sm transition-colors"
                        >
                          Publish Results
                        </button>
                      ) : ev.publication_status === "published" ? (
                        <span className="text-[11px] text-emerald-600 font-semibold inline-flex items-center gap-1">
                          <CheckCircle className="w-3.5 h-3.5" />
                          Live to Students
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#6b6b80] italic">
                          Draft (Awaiting Faculty Submission)
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PUBLISH CONFIRMATION MODAL */}
      {publishingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col border border-[#d4d4dc]">
            <div className="p-4 border-b border-[#d4d4dc] bg-[#f7f7f9] flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-[#10b981]" />
                <h3 className="font-bold text-sm text-[#1a1a2e]">Publish Capstone Results</h3>
              </div>
              <button 
                onClick={() => setPublishingItem(null)} 
                className="text-[#6b6b80] hover:text-[#1a1a2e] text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs leading-relaxed">
                <strong>Publication Notice:</strong> Publishing will make the submitted evaluation visible to eligible students. Once published, results are released permanently for this roster snapshot.
              </div>

              <div className="text-xs space-y-1 bg-[#f7f7f9] p-3 rounded-xl border border-[#d4d4dc]">
                <div><span className="font-bold text-[#6b6b80]">Project Code:</span> <span className="font-semibold text-[#1a1a2e] uppercase font-mono tracking-wider">{publishingItem.project_id_code?.toUpperCase()}</span></div>
                <div><span className="font-bold text-[#6b6b80]">Team:</span> <span className="font-semibold text-[#1a1a2e]">{publishingItem.team_name}</span></div>
                <div><span className="font-bold text-[#6b6b80]">Scheme:</span> <span className="font-semibold text-[#1a1a2e]">{publishingItem.scheme_name}</span></div>
                <div><span className="font-bold text-[#6b6b80]">Eligible Students:</span> <span className="font-semibold text-[#1a1a2e]">{publishingItem.student_count}</span></div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#1a1a2e]">Release Note (Optional)</label>
                <textarea
                  value={releaseNote}
                  onChange={(e) => setReleaseNote(e.target.value)}
                  placeholder="e.g. Approved by Academic Board for Final Term release..."
                  className="w-full text-xs p-2.5 rounded-xl border border-[#d4d4dc] focus:outline-none focus:ring-2 focus:ring-[#10b981] h-16 resize-none"
                />
              </div>
            </div>

            <div className="p-4 border-t border-[#d4d4dc] bg-[#f7f7f9] flex justify-end gap-2">
              <button
                onClick={() => setPublishingItem(null)}
                disabled={isPublishing}
                className="px-4 py-2 border border-[#d4d4dc] text-[#6b6b80] hover:bg-white text-xs font-semibold rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmPublish}
                disabled={isPublishing}
                className="px-4 py-2 bg-[#10b981] hover:bg-teal-700 text-white text-xs font-bold rounded-xl shadow-sm flex items-center gap-1.5"
              >
                {isPublishing ? "Publishing..." : "Confirm & Release Results"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STUDENT MARKS INSPECTION MODAL */}
      {inspectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col border border-[#d4d4dc]">
            <div className="p-4 border-b border-[#d4d4dc] bg-[#f7f7f9] flex justify-between items-center">
              <div>
                <h3 className="font-bold text-sm text-[#1a1a2e]">Student Marks Inspection</h3>
                <p className="text-[11px] text-[#6b6b80]"><span className="uppercase font-mono font-bold">{inspectedItem.project_id_code?.toUpperCase()}</span> • {inspectedItem.team_name}</p>
              </div>
              <button 
                onClick={() => setInspectedItem(null)} 
                className="text-[#6b6b80] hover:text-[#1a1a2e] text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
              <div className="text-xs text-[#6b6b80] flex items-center justify-between">
                <div>
                  Roster Snapshot: <strong className="text-[#1a1a2e]">Version {inspectedItem.roster_version}</strong> • Scheme Total: <strong className="text-[#1a1a2e]">{inspectedItem.scheme_total_marks} Marks</strong>
                </div>
                {inspectedItem.audience && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                    Scope: {inspectedItem.audience === "both" ? "Admin & Students" : inspectedItem.audience === "academic" ? "Admin Only" : inspectedItem.audience}
                  </span>
                )}
              </div>

              <div className="space-y-3">
                {inspectedItem.students.map((st, idx) => (
                  <div key={st.student_id || idx} className="p-3.5 rounded-xl border border-[#d4d4dc] bg-[#f7f7f9]/50 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-bold">
                      <span className="text-[#1a1a2e]">{st.student_email || st.student_id}</span>
                      <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                        Total: {st.total_score} / {inspectedItem.scheme_total_marks}
                      </span>
                    </div>
                    {st.feedback && (
                      <div className="text-[11px] text-[#6b6b80] italic bg-white p-2 rounded-lg border border-[#d4d4dc]">
                        "{st.feedback}"
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 border-t border-[#d4d4dc] bg-[#f7f7f9] flex justify-end">
              <button
                onClick={() => setInspectedItem(null)}
                className="px-4 py-2 bg-slate-800 text-white text-xs font-semibold rounded-xl hover:bg-slate-700 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXPORT OFFICIAL RESULTS MODAL */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col">
            <div className="p-5 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                  <Download className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Export Official Capstone Results</h3>
                  <p className="text-[11px] text-slate-500">Configure export scope, components breakdown, and file format</p>
                </div>
              </div>
              <button
                onClick={() => setIsExportModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold transition-colors"
              >
                &times;
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Question 1: Export Scope */}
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
                    <div className="text-[11px] text-slate-500 mt-0.5">All projects in cycle</div>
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
                      {selectedProjectId !== "ALL" ? "Currently filtered project" : "Select a project first"}
                    </div>
                  </button>
                </div>
              </div>

              {/* Question 2: What components do you want to export? */}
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
                      className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">Final Scores Only (Summary)</span>
                        <span className="px-2 py-0.2 rounded text-[10px] font-bold bg-slate-100 text-slate-700">Standard</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Exports the final scores of supervisor, evaluators subtotal, and combined final total marks per student.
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
                      className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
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

              {/* Question 3: File Format */}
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
                      <div className="font-semibold text-xs flex items-center gap-1.5">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                        Excel (.xlsx)
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Formatted Institutional Report</div>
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
                      <div className="font-semibold text-xs flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-emerald-600" />
                        CSV (.csv)
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Raw Data Interchange</div>
                    </div>
                    {exportFormat === "csv" && <Check className="w-4 h-4 text-emerald-600" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                disabled={exporting}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition-colors"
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
      )}
    </div>
  );
}
