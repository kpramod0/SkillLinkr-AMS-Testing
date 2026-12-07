"use client";

import React, { useState, useEffect } from "react";
import {
  ShieldCheck, AlertTriangle, CheckCircle, Clock, XCircle,
  RotateCcw, Eye, ArrowRight, FileCheck, Send, ShieldAlert,
  HelpCircle, Scale, AlertCircle, RefreshCw, ChevronRight,
  Filter, Layers, Check, UserX, UserCheck, Lock, ExternalLink
} from "lucide-react";

interface ModerationManagerProps {
  institutionId: string;
  isSuperAdmin: boolean;
  academicCycles?: Array<{ id: string; name: string }>;
}

export function EvaluationModerationAndFinalizationManager({
  institutionId,
  isSuperAdmin,
  academicCycles = []
}: ModerationManagerProps) {
  const [selectedCycleId, setSelectedCycleId] = useState<string>("");
  const [activeSection, setActiveSection] = useState<"cases" | "readiness" | "published" | "comparison">("cases");

  // State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Moderation Cases
  const [cases, setCases] = useState<any[]>([]);
  const [selectedCase, setSelectedCase] = useState<any | null>(null);
  const [resolveAction, setResolveAction] = useState<"ACCEPT_AS_IS" | "WITHHOLD_RESULT">("ACCEPT_AS_IS");
  const [resolveReason, setResolveReason] = useState("");
  const [showResolveModal, setShowResolveModal] = useState(false);

  // Correction Workflow
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [correctionAssignmentId, setCorrectionAssignmentId] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionStartAt, setCorrectionStartAt] = useState("");
  const [correctionEndAt, setCorrectionEndAt] = useState("");

  // Finalization
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [resultVersions, setResultVersions] = useState<any[]>([]);
  const [selectedResultVersionId, setSelectedResultVersionId] = useState<string>("");
  const [readiness, setReadiness] = useState<any | null>(null);
  const [showFinalizeModal, setShowFinalizeModal] = useState(false);
  const [finalizationReason, setFinalizationReason] = useState("");
  const [studentOverrides, setStudentOverrides] = useState<Record<string, "FINALIZED" | "WITHHELD">>({});

  // Publication
  const [publications, setPublications] = useState<any[]>([]);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publicationNote, setPublicationNote] = useState("");
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [selectedPublicationId, setSelectedPublicationId] = useState<string>("");
  const [withdrawalReason, setWithdrawalReason] = useState("");

  // Version Comparison
  const [compareV1Id, setCompareV1Id] = useState<string>("");
  const [compareV2Id, setCompareV2Id] = useState<string>("");
  const [comparisonData, setComparisonData] = useState<any | null>(null);

  // Init Cycle
  useEffect(() => {
    if (academicCycles.length > 0 && !selectedCycleId) {
      setSelectedCycleId(academicCycles[0].id);
    }
  }, [academicCycles]);

  // Load Projects for Cycle
  useEffect(() => {
    if (!selectedCycleId) return;
    fetch(`/api/ams/allocations?cycle_id=${selectedCycleId}`)
      .then(res => res.json())
      .then(data => {
        const allocs = Array.isArray(data) ? data : data.allocations || data.projects || [];
        setProjects(allocs);
      })
      .catch(console.error);
  }, [selectedCycleId]);

  // Auto-load Result Version when Project is Selected
  useEffect(() => {
    if (!selectedProjectId) {
      setSelectedResultVersionId("");
      setReadiness(null);
      return;
    }
    fetch(`/api/ams/evaluations/results/provisional?project_id=${selectedProjectId}`)
      .then(res => res.json())
      .then(data => {
        if (data.result?.id) {
          setSelectedResultVersionId(data.result.id);
          checkReadiness(data.result.id);
        }
      })
      .catch(console.error);
  }, [selectedProjectId]);

  // Load Data on Section Change
  useEffect(() => {
    if (!institutionId) return;
    if (activeSection === "cases") loadCases();
    if (activeSection === "published") loadPublications();
  }, [activeSection, selectedCycleId, institutionId]);

  // Load cases
  const loadCases = async () => {
    setLoading(true);
    setError(null);
    try {
      const url = `/api/ams/evaluations/moderation/cases?institution_id=${institutionId}${selectedCycleId ? `&cycle_id=${selectedCycleId}` : ""}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setCases(data.cases || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Run discrepancy detection
  const runDetection = async (resultVersionId: string) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/ams/evaluations/moderation/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resultVersionId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setSuccess(`Discrepancy detection complete: ${data.cases?.length || 0} case(s) evaluated.`);
      loadCases();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Resolve Moderation Case
  const handleResolveCase = async () => {
    if (!selectedCase || !resolveReason.trim()) {
      setError("Resolution reason is mandatory.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/ams/evaluations/moderation/cases/${selectedCase.id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resolutionType: resolveAction,
          reason: resolveReason.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setSuccess(`Case resolved with action: ${resolveAction}`);
      setShowResolveModal(false);
      setSelectedCase(null);
      setResolveReason("");
      loadCases();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Return Source for Correction
  const handleReturnForCorrection = async () => {
    if (!correctionAssignmentId || !correctionReason.trim() || !correctionStartAt || !correctionEndAt) {
      setError("Assignment, reason, and correction window (start & end) are all mandatory.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ams/evaluations/corrections/return", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentId: correctionAssignmentId,
          reason: correctionReason.trim(),
          correctionStartAt: new Date(correctionStartAt).toISOString(),
          correctionEndAt: new Date(correctionEndAt).toISOString()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setSuccess(`Source returned for correction. Revision 2 DRAFT created.`);
      setShowCorrectionModal(false);
      setCorrectionAssignmentId("");
      setCorrectionReason("");
      loadCases();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Load Finalization Readiness
  const checkReadiness = async (rvId: string) => {
    setSelectedResultVersionId(rvId);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/ams/evaluations/finalization/readiness?result_version_id=${rvId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setReadiness(data);
    } catch (err: any) {
      setError(err.message);
      setReadiness(null);
    } finally {
      setLoading(false);
    }
  };

  // Finalize Result
  const handleFinalize = async () => {
    if (!selectedProjectId || !selectedResultVersionId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ams/evaluations/finalization/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: selectedProjectId,
          resultVersionId: selectedResultVersionId,
          finalizationReason: finalizationReason.trim() || undefined,
          studentOverrides: Object.keys(studentOverrides).length > 0 ? studentOverrides : undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setSuccess(`Result officially FINALIZED (Version ${data.versionNumber}). Immutable institutional record created.`);
      setShowFinalizeModal(false);
      checkReadiness(selectedResultVersionId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Load Publications
  const loadPublications = async () => {
    setLoading(true);
    setError(null);
    try {
      // Direct query or fetch
      const res = await fetch(`/api/ams/evaluations/results/provisional?cycle_id=${selectedCycleId}`);
      // publication records are in DB
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Publish Finalized Result
  const handlePublish = async (finId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ams/evaluations/publications/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          finalizationId: finId,
          publicationNote: publicationNote.trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setSuccess(`Result PUBLISHED inside AMS. Note: Results are strictly internal and not released to Students.`);
      setShowPublishModal(false);
      setPublicationNote("");
      if (selectedResultVersionId) checkReadiness(selectedResultVersionId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Withdraw Publication
  const handleWithdraw = async () => {
    if (!selectedPublicationId || !withdrawalReason.trim()) {
      setError("Withdrawal reason is mandatory.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/ams/evaluations/publications/${selectedPublicationId}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: withdrawalReason.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setSuccess("Publication successfully withdrawn. Historical audit trail preserved.");
      setShowWithdrawModal(false);
      setSelectedPublicationId("");
      setWithdrawalReason("");
      if (selectedResultVersionId) checkReadiness(selectedResultVersionId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Compare Result Versions
  const handleCompare = async () => {
    if (!compareV1Id || !compareV2Id) {
      setError("Select both versions to compare.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/ams/evaluations/results/compare?v1_id=${compareV1Id}&v2_id=${compareV2Id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error);
      setComparisonData(data.comparison);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#e4e4e8]">
        <div>
          <h2 className="text-xl font-bold text-[#1a1a2e] flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-600" />
            Evaluation Moderation & Finalization
          </h2>
          <p className="text-xs text-[#6b6b80] mt-1">
            Institutional variance review, revision governance, official result finalization and controlled AMS publication.
          </p>
        </div>

        {/* Cycle selector */}
        {academicCycles.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#6b6b80]">Cycle:</span>
            <select
              value={selectedCycleId}
              onChange={(e) => setSelectedCycleId(e.target.value)}
              className="text-xs font-medium border border-[#d4d4dc] rounded-lg px-3 py-1.5 bg-white text-[#1a1a2e]"
            >
              {academicCycles.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Navigation Pills */}
      <div className="flex flex-wrap gap-2 border-b border-[#e4e4e8] pb-3">
        {[
          { id: "cases", label: "Moderation Cases", icon: Scale },
          { id: "readiness", label: "Finalization Readiness", icon: FileCheck },
          { id: "comparison", label: "Version Comparison", icon: Layers }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id as any)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? "bg-indigo-600 text-white shadow-sm shadow-indigo-200"
                  : "bg-white border border-[#e4e4e8] text-[#6b6b80] hover:text-[#1a1a2e] hover:bg-slate-50"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Notifications */}
      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 text-xs font-bold">Dismiss</button>
        </div>
      )}
      {success && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{success}</span>
          </div>
          <button onClick={() => setSuccess(null)} className="text-emerald-700 hover:text-emerald-900 text-xs font-bold">Dismiss</button>
        </div>
      )}

      {/* SECTION 1: MODERATION CASES */}
      {activeSection === "cases" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#1a1a2e]">Active Moderation Discrepancies</h3>
              <p className="text-xs text-[#6b6b80]">Automated detection triggers requiring academic review. Mark sources remain immutable.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={loadCases}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#d4d4dc] rounded-lg bg-white hover:bg-slate-50 text-[#1a1a2e]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
              <button
                onClick={() => setShowCorrectionModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white rounded-lg shadow-sm"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Return Source for Correction
              </button>
            </div>
          </div>

          {cases.length === 0 ? (
            <div className="p-8 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-2">
              <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="text-xs font-bold text-slate-800">No Discrepancies Detected</div>
              <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                All submitted evaluation marks are within authorized policy variance thresholds.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#e4e4e8] rounded-xl bg-white shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f7f7f9] border-b border-[#e4e4e8] text-[#6b6b80] font-bold uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4">Case Type</th>
                    <th className="py-2.5 px-3">Severity</th>
                    <th className="py-2.5 px-3 text-right">Detected Diff</th>
                    <th className="py-2.5 px-3 text-right">Threshold</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3">Resolution</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e8]">
                  {cases.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-3 px-4 font-bold text-[#1a1a2e]">
                        <div>{c.case_type}</div>
                        <div className="text-[10px] text-[#6b6b80] font-mono mt-0.5">Project ID: {c.project_id?.substring(0, 8)}...</div>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          c.severity === "REVIEW_REQUIRED" ? "bg-red-100 text-red-800 border border-red-200" :
                          "bg-amber-100 text-amber-800 border border-amber-200"
                        }`}>
                          {c.severity}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-indigo-700">
                        {c.detected_value !== null ? `${c.detected_value}%` : "—"}
                      </td>
                      <td className="py-3 px-3 text-right text-[#6b6b80]">
                        {c.threshold_snapshot !== null ? `${c.threshold_snapshot}%` : "—"}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          c.status === "RESOLVED" ? "bg-emerald-100 text-emerald-800" :
                          c.status === "OPEN" ? "bg-amber-100 text-amber-800" :
                          "bg-slate-100 text-slate-800"
                        }`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {c.resolution_type ? (
                          <div className="text-[11px] text-slate-800">
                            <span className="font-semibold text-emerald-700">{c.resolution_type}</span>
                            {c.resolution_reason && (
                              <div className="text-[10px] text-slate-500 italic mt-0.5 line-clamp-1">"{c.resolution_reason}"</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {c.status === "OPEN" ? (
                          <button
                            onClick={() => {
                              setSelectedCase(c);
                              setShowResolveModal(true);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg border border-indigo-200"
                          >
                            Resolve Case
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-600 font-semibold flex items-center justify-end gap-1">
                            <Check className="w-3.5 h-3.5" /> Resolved
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: FINALIZATION READINESS & WORKFLOW */}
      {activeSection === "readiness" && (
        <div className="space-y-4">
          <div className="bg-white border border-[#e4e4e8] rounded-2xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-[#1a1a2e]">Official Result Finalization</h3>
            <p className="text-xs text-[#6b6b80]">
              Consumes exact immutable E3 calculated result versions without mark alteration. Enforces mandatory review clearances and pending correction gates.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Select Project</label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => {
                    setSelectedProjectId(e.target.value);
                    setReadiness(null);
                  }}
                  className="w-full text-xs border border-[#d4d4dc] rounded-lg p-2 bg-white text-[#1a1a2e]"
                >
                  <option value="">-- Choose Project --</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.project_id_code} — {p.team_name_snapshot}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Result Version ID</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter E3 Result Version UUID"
                    value={selectedResultVersionId}
                    onChange={(e) => setSelectedResultVersionId(e.target.value)}
                    className="flex-1 text-xs border border-[#d4d4dc] rounded-lg p-2 bg-white text-[#1a1a2e] font-mono"
                  />
                  <button
                    onClick={() => checkReadiness(selectedResultVersionId)}
                    disabled={!selectedResultVersionId || loading}
                    className="px-3 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg disabled:opacity-50"
                  >
                    Check Readiness
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* READINESS CHECKLIST */}
          {readiness && (
            <div className="bg-white border border-[#e4e4e8] rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#e4e4e8]">
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full ${readiness.isReady ? "bg-emerald-500" : "bg-red-500"}`} />
                  <h4 className="text-sm font-bold text-[#1a1a2e]">
                    Status: <span className={readiness.isReady ? "text-emerald-700" : "text-red-700"}>{readiness.status}</span>
                  </h4>
                  <span className="text-xs text-[#6b6b80] font-mono">(Version {readiness.resultVersionNumber})</span>
                </div>

                {readiness.isReady && (
                  <button
                    onClick={() => setShowFinalizeModal(true)}
                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm"
                  >
                    <FileCheck className="w-4 h-4" />
                    Finalize Academic Result
                  </button>
                )}

                {readiness.status === "FINALIZED" && readiness.existingFinalizationId && (
                  <button
                    onClick={() => handlePublish(readiness.existingFinalizationId)}
                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-sm"
                  >
                    <Send className="w-4 h-4" />
                    Publish Inside AMS
                  </button>
                )}
              </div>

              {/* Blocking Reasons */}
              {readiness.blockingReasons && readiness.blockingReasons.length > 0 && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl space-y-1">
                  <div className="text-xs font-bold text-red-800">Finalization Preconditions Failed:</div>
                  <ul className="text-[11px] text-red-700 list-disc list-inside space-y-0.5">
                    {readiness.blockingReasons.map((r: string, idx: number) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Student status preview */}
              <div className="text-xs text-[#6b6b80]">
                <p>Note: Finalization preserves exact E3 calculated marks and roster statuses. ABSENT and WITHHELD students are maintained according to academic policy.</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: VERSION COMPARISON */}
      {activeSection === "comparison" && (
        <div className="space-y-4">
          <div className="bg-white border border-[#e4e4e8] rounded-2xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-[#1a1a2e]">Result Version Audit Comparison</h3>
            <p className="text-xs text-[#6b6b80]">
              Audit difference between Version 1 and Version 2 after an evaluation revision or panel recomposition.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Result Version 1 ID</label>
                <input
                  type="text"
                  placeholder="V1 UUID"
                  value={compareV1Id}
                  onChange={(e) => setCompareV1Id(e.target.value)}
                  className="w-full text-xs border border-[#d4d4dc] rounded-lg p-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Result Version 2 ID</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="V2 UUID"
                    value={compareV2Id}
                    onChange={(e) => setCompareV2Id(e.target.value)}
                    className="flex-1 text-xs border border-[#d4d4dc] rounded-lg p-2 font-mono"
                  />
                  <button
                    onClick={handleCompare}
                    disabled={!compareV1Id || !compareV2Id || loading}
                    className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg disabled:opacity-50"
                  >
                    Compare
                  </button>
                </div>
              </div>
            </div>
          </div>

          {comparisonData && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 bg-white border border-[#e4e4e8] rounded-xl shadow-sm space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-[#e4e4e8]">
                  <span className="text-xs font-bold text-[#1a1a2e]">Version {comparisonData.versionA?.version_number}</span>
                  <span className="text-xs font-bold text-slate-700">{comparisonData.versionA?.raw_total} Marks</span>
                </div>
                <div className="text-[11px] text-slate-500">Calculated: {new Date(comparisonData.versionA?.calculated_at).toLocaleString()}</div>
                <div className="text-[11px] text-slate-600">Normalized: {comparisonData.versionA?.normalized_percentage}%</div>
              </div>

              <div className="p-4 bg-white border border-[#e4e4e8] rounded-xl shadow-sm space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-[#e4e4e8]">
                  <span className="text-xs font-bold text-[#1a1a2e]">Version {comparisonData.versionB?.version_number}</span>
                  <span className="text-xs font-bold text-indigo-700">{comparisonData.versionB?.raw_total} Marks</span>
                </div>
                <div className="text-[11px] text-slate-500">Calculated: {new Date(comparisonData.versionB?.calculated_at).toLocaleString()}</div>
                <div className="text-[11px] text-slate-600">Normalized: {comparisonData.versionB?.normalized_percentage}%</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* RESOLVE CASE MODAL */}
      {showResolveModal && selectedCase && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4 border border-[#e4e4e8]">
            <h4 className="text-sm font-bold text-[#1a1a2e] flex items-center gap-2">
              <Scale className="w-5 h-5 text-indigo-600" />
              Resolve Moderation Case
            </h4>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
              <div><strong>Case Type:</strong> {selectedCase.case_type}</div>
              <div><strong>Detected Variance:</strong> {selectedCase.detected_value}% (Threshold: {selectedCase.threshold_snapshot}%)</div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Resolution Action</label>
                <select
                  value={resolveAction}
                  onChange={(e) => setResolveAction(e.target.value as any)}
                  className="w-full text-xs border border-[#d4d4dc] rounded-lg p-2 bg-white"
                >
                  <option value="ACCEPT_AS_IS">Accept As Is (Academically Justified)</option>
                  <option value="WITHHOLD_RESULT">Withhold Result (Block Finalization)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Mandatory Resolution Reason</label>
                <textarea
                  rows={3}
                  placeholder="Provide institutional rationale for this resolution..."
                  value={resolveReason}
                  onChange={(e) => setResolveReason(e.target.value)}
                  className="w-full text-xs border border-[#d4d4dc] rounded-lg p-2 text-[#1a1a2e]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#e4e4e8]">
              <button
                onClick={() => setShowResolveModal(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-[#d4d4dc] rounded-lg text-[#6b6b80] hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleResolveCase}
                disabled={!resolveReason.trim() || loading}
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg disabled:opacity-50"
              >
                Confirm Resolution
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RETURN FOR CORRECTION MODAL */}
      {showCorrectionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4 border border-[#e4e4e8]">
            <h4 className="text-sm font-bold text-[#1a1a2e] flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-amber-500" />
              Return Source for Correction
            </h4>
            <p className="text-xs text-[#6b6b80]">
              Revision 1 remains strictly immutable. A new Revision 2 DRAFT will be issued within a bounded correction window.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Assignment UUID</label>
                <input
                  type="text"
                  placeholder="Evaluator Assignment UUID"
                  value={correctionAssignmentId}
                  onChange={(e) => setCorrectionAssignmentId(e.target.value)}
                  className="w-full text-xs border border-[#d4d4dc] rounded-lg p-2 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Mandatory Correction Reason</label>
                <textarea
                  rows={2}
                  placeholder="Specify correction instructions for examiner..."
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  className="w-full text-xs border border-[#d4d4dc] rounded-lg p-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#1a1a2e] mb-1">Correction Window Start</label>
                  <input
                    type="datetime-local"
                    value={correctionStartAt}
                    onChange={(e) => setCorrectionStartAt(e.target.value)}
                    className="w-full text-xs border border-[#d4d4dc] rounded-lg p-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#1a1a2e] mb-1">Correction Window End</label>
                  <input
                    type="datetime-local"
                    value={correctionEndAt}
                    onChange={(e) => setCorrectionEndAt(e.target.value)}
                    className="w-full text-xs border border-[#d4d4dc] rounded-lg p-1.5"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#e4e4e8]">
              <button
                onClick={() => setShowCorrectionModal(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-[#d4d4dc] rounded-lg text-[#6b6b80]"
              >
                Cancel
              </button>
              <button
                onClick={handleReturnForCorrection}
                disabled={!correctionAssignmentId || !correctionReason.trim() || !correctionStartAt || !correctionEndAt || loading}
                className="px-4 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white rounded-lg disabled:opacity-50"
              >
                Authorize Correction Window
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SERIOUS FINALIZE CONFIRMATION DIALOG (SECTION 33) */}
      {showFinalizeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 border border-[#e4e4e8]">
            <div className="flex items-center gap-3 text-indigo-700">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h4 className="text-base font-bold text-[#1a1a2e]">Finalize Academic Result?</h4>
            </div>

            <p className="text-xs text-[#6b6b80] leading-relaxed">
              You are approving Result Version {readiness?.resultVersionNumber} as the official institutional result for this project.
              Source evaluations and marks cannot be edited through finalization. Any later correction must follow a controlled revision/re-evaluation process.
            </p>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
              <div><strong>Project ID:</strong> {selectedProjectId}</div>
              <div><strong>Result Version:</strong> {selectedResultVersionId}</div>
              <div className="text-[11px] text-slate-500">Immutable snapshot binding strictly enforced.</div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1a1a2e] mb-1">Optional Finalization Remark</label>
              <input
                type="text"
                placeholder="Approval reference or council note..."
                value={finalizationReason}
                onChange={(e) => setFinalizationReason(e.target.value)}
                className="w-full text-xs border border-[#d4d4dc] rounded-lg p-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#e4e4e8]">
              <button
                onClick={() => setShowFinalizeModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-[#d4d4dc] rounded-lg text-[#6b6b80] hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleFinalize}
                disabled={loading}
                className="px-5 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg shadow-sm"
              >
                Finalize Result
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
