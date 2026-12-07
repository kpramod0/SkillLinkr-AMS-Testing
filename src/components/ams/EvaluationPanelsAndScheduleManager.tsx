"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Users, Calendar, Clock, Award, CheckCircle2, AlertCircle, RefreshCw,
  Plus, ArrowRight, ShieldCheck, UserCheck, Layers, ChevronRight,
  Building2, Hash, FileText, Check, X, AlertTriangle, Send, Search
} from "lucide-react";

interface EvaluationPanelsAndScheduleManagerProps {
  institutionId: string;
  isSuperAdmin: boolean;
  academicCycles?: Array<{ id: string; name: string; status: string }>;
  userEmail?: string;
}

export function EvaluationPanelsAndScheduleManager({
  institutionId,
  isSuperAdmin,
  academicCycles = [],
  userEmail = "admin@kiit.ac.in"
}: EvaluationPanelsAndScheduleManagerProps) {
  const [activeSubTab, setActiveSubTab] = useState<"panels" | "assignments" | "schedules">("panels");
  const [selectedCycleId, setSelectedCycleId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Panels Data
  const [panels, setPanels] = useState<any[]>([]);
  const [selectedPanel, setSelectedPanel] = useState<any | null>(null);
  const [showCreatePanelModal, setShowCreatePanelModal] = useState(false);
  const [panelName, setPanelName] = useState("");
  const [panelDesc, setPanelDesc] = useState("");

  // Evaluators directory for adding members
  const [directoryEvaluators, setDirectoryEvaluators] = useState<any[]>([]);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [selectedInstEvalId, setSelectedInstEvalId] = useState("");
  const [selectedMemberRole, setSelectedMemberRole] = useState<"CHAIR" | "MEMBER">("MEMBER");
  const [selectedWeight, setSelectedWeight] = useState<string>("");
  const [evaluatorSearchQuery, setEvaluatorSearchQuery] = useState("");

  const filteredDirectoryEvaluators = useMemo(() => {
    if (!evaluatorSearchQuery.trim()) return directoryEvaluators;
    const q = evaluatorSearchQuery.toLowerCase().trim();
    return directoryEvaluators.filter(ev => {
      const name = (ev.display_name || ev.displayName || "").toLowerCase();
      const cat = (ev.evaluator_category || ev.evaluatorCategory || "").toLowerCase();
      const email = (ev.evaluators?.verified_email || ev.evaluators?.normalized_email || ev.evaluatorEmail || ev.email || "").toLowerCase();
      const dept = (ev.department || "").toLowerCase();
      return name.includes(q) || cat.includes(q) || email.includes(q) || dept.includes(q);
    });
  }, [directoryEvaluators, evaluatorSearchQuery]);

  // Project Panel Assignments Data
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [panelAssignments, setPanelAssignments] = useState<any[]>([]);
  const [selectedPanelAssignment, setSelectedPanelAssignment] = useState<any | null>(null);
  const [panelReadiness, setPanelReadiness] = useState<any | null>(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignForm, setAssignForm] = useState({
    panelId: "",
    componentId: "",
    aggregationMethod: "AVERAGE"
  });
  const [policyComponents, setPolicyComponents] = useState<any[]>([]);
  const [activePolicyVersionId, setActivePolicyVersionId] = useState<string>("");

  // Schedule Data
  const [sessions, setSessions] = useState<any[]>([]);
  const [showCreateSessionModal, setShowCreateSessionModal] = useState(false);
  const [sessionForm, setSessionForm] = useState({
    name: "",
    mode: "OFFLINE" as "OFFLINE" | "ONLINE" | "HYBRID",
    venue: "",
    onlineUrl: "",
    timezone: "Asia/Kolkata",
    startsAt: "",
    endsAt: ""
  });
  const [showCreateSlotModal, setShowCreateSlotModal] = useState(false);
  const [targetSessionId, setTargetSessionId] = useState("");
  const [slotForm, setSlotForm] = useState({
    projectId: "",
    componentId: "",
    panelAssignmentId: "",
    slotStartAt: "",
    slotEndAt: "",
    venueOverride: ""
  });

  // Reschedule Modal
  const [showRescheduleModal, setShowRescheduleModal] = useState(false);
  const [targetSlotId, setTargetSlotId] = useState("");
  const [rescheduleForm, setRescheduleForm] = useState({
    newStartAt: "",
    newEndAt: "",
    reason: ""
  });

  useEffect(() => {
    if (academicCycles.length > 0 && !selectedCycleId) {
      const active = academicCycles.find(c => c.status === "ACTIVE") || academicCycles[0];
      setSelectedCycleId(active.id);
    }
  }, [academicCycles, selectedCycleId]);

  useEffect(() => {
    if (institutionId && selectedCycleId) {
      loadPanels();
      loadDirectoryEvaluators();
      loadSessions();
      loadProjects();
    }
  }, [institutionId, selectedCycleId]);

  async function loadPanels() {
    setLoading(true);
    try {
      const res = await fetch(`/api/ams/evaluations/panels?institution_id=${institutionId}&cycle_id=${selectedCycleId}`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      const data = await res.json();
      if (res.ok) {
        setPanels(data.panels || []);
        if (data.panels?.length > 0 && !selectedPanel) {
          setSelectedPanel(data.panels[0]);
        }
      }
    } catch (err: any) {
      console.error("Failed to load panels:", err);
    } finally {
      setLoading(false);
    }
  }

  async function loadDirectoryEvaluators() {
    try {
      const res = await fetch(`/api/ams/evaluators?institution_id=${institutionId}&page=1&limit=100`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      const data = await res.json();
      if (res.ok) {
        setDirectoryEvaluators(data.evaluators || []);
      }
    } catch (err) {
      console.error("Failed to load evaluators:", err);
    }
  }

  async function loadSessions() {
    try {
      const res = await fetch(`/api/ams/evaluations/sessions?institution_id=${institutionId}&cycle_id=${selectedCycleId}`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      const data = await res.json();
      if (res.ok) {
        setSessions(data.sessions || []);
      }
    } catch (err) {
      console.error("Failed to load sessions:", err);
    }
  }

  async function loadProjects() {
    try {
      const res = await fetch(`/api/ams/allocations?cycle_id=${selectedCycleId}`, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      const data = await res.json();
      if (res.ok) {
        setProjects(data.allocations || data.projects || []);
      }
    } catch (err) {
      console.error("Failed to load projects:", err);
    }
  }

  async function handleCreatePanel(e: React.FormEvent) {
    e.preventDefault();
    if (!panelName.trim()) return;
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ams/evaluations/panels", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({
          institutionId,
          cycleId: selectedCycleId,
          name: panelName.trim(),
          description: panelDesc.trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create panel");
      setShowCreatePanelModal(false);
      setPanelName("");
      setPanelDesc("");
      setSuccessMsg("Panel created successfully.");
      await loadPanels();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPanel || !selectedInstEvalId) return;
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/ams/evaluations/panels/${selectedPanel.id}/members`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({
          institutionEvaluatorId: selectedInstEvalId,
          memberRole: selectedMemberRole,
          weight: selectedWeight ? Number(selectedWeight) : undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add member");
      setShowAddMemberModal(false);
      setSelectedInstEvalId("");
      setSelectedWeight("");
      setEvaluatorSearchQuery("");
      setSuccessMsg("Evaluator added to panel.");
      await loadPanels();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleSetChair(panelMemberId: string) {
    if (!selectedPanel) return;
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/ams/evaluations/panels/${selectedPanel.id}/chair`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({ panelMemberId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to set chair");
      setSuccessMsg("Panel Chair designated.");
      await loadPanels();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleActivatePanel(panelId: string) {
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/ams/evaluations/panels/${panelId}/activate`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include"
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to activate panel");
      setSuccessMsg("Panel activated and ready for project assignment.");
      await loadPanels();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ams/evaluations/sessions", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({
          institutionId,
          cycleId: selectedCycleId,
          ...sessionForm
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create session");
      setShowCreateSessionModal(false);
      setSessionForm({
        name: "",
        mode: "OFFLINE",
        venue: "",
        onlineUrl: "",
        timezone: "Asia/Kolkata",
        startsAt: "",
        endsAt: ""
      });
      setSuccessMsg("Evaluation session created.");
      await loadSessions();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handlePublishSession(sessionId: string) {
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/ams/evaluations/sessions/${sessionId}/publish`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include"
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to publish session");
      setSuccessMsg("Session schedule published to evaluators.");
      await loadSessions();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCreateSlot(e: React.FormEvent) {
    e.preventDefault();
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ams/evaluations/slots", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({
          sessionId: targetSessionId,
          ...slotForm
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create schedule slot");
      setShowCreateSlotModal(false);
      setSuccessMsg("Project slot scheduled successfully.");
      await loadSessions();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleRescheduleSlot(e: React.FormEvent) {
    e.preventDefault();
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/ams/evaluations/slots/${targetSlotId}/reschedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rescheduleForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reschedule slot");
      setShowRescheduleModal(false);
      setSuccessMsg("Slot rescheduled successfully.");
      await loadSessions();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Cycle Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#1a1a2e] flex items-center gap-2">
            <Users className="w-6 h-6 text-indigo-600" />
            Evaluation Panels & Examination Schedules
          </h2>
          <p className="text-xs text-[#6b6b80] mt-1">
            Formal Multi-Examiner Panels &bull; Viva Scheduling &bull; Criterion-Level Aggregation &bull; Conflict Protection
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-500">Academic Cycle:</label>
          <select
            value={selectedCycleId}
            onChange={(e) => setSelectedCycleId(e.target.value)}
            className="text-xs font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl shadow-xs focus:ring-2 focus:ring-indigo-500"
          >
            {academicCycles.map(c => (
              <option key={c.id} value={c.id}>{c.name} ({c.status})</option>
            ))}
          </select>
        </div>
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-red-500 hover:text-red-700 font-bold">&times;</button>
        </div>
      )}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-500 hover:text-emerald-700 font-bold">&times;</button>
        </div>
      )}

      {/* Tab Navigation */}
      <div className="flex border-b border-slate-200 gap-6 text-xs font-bold text-slate-500">
        <button
          onClick={() => setActiveSubTab("panels")}
          className={`pb-3 border-b-2 flex items-center gap-2 transition cursor-pointer ${
            activeSubTab === "panels" ? "border-indigo-600 text-indigo-600" : "border-transparent hover:text-slate-800"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Panels Directory ({panels.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab("schedules")}
          className={`pb-3 border-b-2 flex items-center gap-2 transition cursor-pointer ${
            activeSubTab === "schedules" ? "border-indigo-600 text-indigo-600" : "border-transparent hover:text-slate-800"
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Examination Sessions & Schedules ({sessions.length})</span>
        </button>
      </div>

      {/* TAB 1: PANELS DIRECTORY */}
      {activeSubTab === "panels" && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Formal Evaluation Panels</h3>
              <p className="text-xs text-slate-500 mt-0.5">Reusable and cycle-specific panel groups with appointed Chairs and weighting.</p>
            </div>
            <button
              onClick={() => setShowCreatePanelModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Panel</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Panel Selector List */}
            <div className="space-y-3">
              {panels.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setSelectedPanel(p)}
                  className={`p-4 rounded-xl border transition cursor-pointer ${
                    selectedPanel?.id === p.id
                      ? "border-indigo-600 bg-indigo-50/40 shadow-xs"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-xs text-slate-900">{p.name}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                      p.status === "ACTIVE"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-600"
                    }`}>
                      {p.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 line-clamp-2">{p.description || "No description provided."}</p>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-100 pt-2">
                    <span>Members: {p.members?.filter((m: any) => m.status === "ACTIVE").length || 0}</span>
                    <span>{new Date(p.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Selected Panel Detail */}
            {selectedPanel && (
              <div className="md:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-xs">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-base font-bold text-slate-900">{selectedPanel.name}</h4>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                        selectedPanel.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-600"
                      }`}>
                        {selectedPanel.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{selectedPanel.description || "No description"}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedPanel.status === "DRAFT" && (
                      <button
                        onClick={() => handleActivatePanel(selectedPanel.id)}
                        disabled={actionLoading}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs transition cursor-pointer"
                      >
                        Activate Panel
                      </button>
                    )}
                    <button
                      onClick={() => setShowAddMemberModal(true)}
                      className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Evaluator</span>
                    </button>
                  </div>
                </div>

                {/* Panel Members List */}
                <div className="space-y-3">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400">Panel Members</h5>
                  <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                    {(selectedPanel.members?.filter((m: any) => m.status === "ACTIVE") || []).map((m: any) => (
                      <div key={m.id} className="p-3.5 flex items-center justify-between hover:bg-slate-50">
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs ${
                            m.member_role === "CHAIR" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"
                          }`}>
                            {m.member_role === "CHAIR" ? "CH" : "MB"}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-800">
                                {m.institution_evaluator?.display_name || "Examiner"}
                              </span>
                              {m.member_role === "CHAIR" && (
                                <span className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px] px-1.5 py-0.2 rounded font-bold">
                                  CHAIR
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono">
                              {m.institution_evaluator?.evaluator?.normalized_email}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          {m.weight && (
                            <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                              Weight: {m.weight}
                            </span>
                          )}
                          {m.member_role !== "CHAIR" && selectedPanel.status === "DRAFT" && (
                            <button
                              onClick={() => handleSetChair(m.id)}
                              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                            >
                              Designate Chair
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: EXAMINATION SESSIONS */}
      {activeSubTab === "schedules" && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Examination Sessions & Viva Schedules</h3>
              <p className="text-xs text-slate-500 mt-0.5">Formal Viva presentations, session bounds, and multi-examiner schedule conflict protection.</p>
            </div>
            <button
              onClick={() => setShowCreateSessionModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Examination Session</span>
            </button>
          </div>

          <div className="space-y-4">
            {sessions.map((sess) => (
              <div key={sess.id} className="border border-slate-200 rounded-2xl p-5 bg-white space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900">{sess.name}</h4>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                        sess.status === "PUBLISHED"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-600"
                      }`}>
                        {sess.status}
                      </span>
                      <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded font-medium">
                        Mode: {sess.mode}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                      <span>Window: {new Date(sess.starts_at).toLocaleString()} &ndash; {new Date(sess.ends_at).toLocaleString()}</span>
                      {sess.venue && <span>&bull; Venue: {sess.venue}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {sess.status === "DRAFT" && (
                      <button
                        onClick={() => handlePublishSession(sess.id)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs transition cursor-pointer"
                      >
                        Publish Schedule
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setTargetSessionId(sess.id);
                        setShowCreateSlotModal(true);
                      }}
                      className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Schedule Project Slot</span>
                    </button>
                  </div>
                </div>

                {/* Slots List */}
                <div className="space-y-2">
                  <h5 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Scheduled Project Slots ({sess.slots?.length || 0})</h5>
                  {(sess.slots?.length || 0) === 0 ? (
                    <div className="text-center py-6 border border-dashed border-slate-200 rounded-xl text-xs text-slate-400">
                      No project slots scheduled for this session yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {sess.slots.map((sl: any) => (
                        <div key={sl.id} className="border border-slate-200 rounded-xl p-3.5 bg-slate-50 flex justify-between items-start">
                          <div>
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="font-bold text-xs text-slate-900">
                                {sl.project?.project_id_code} &bull; {sl.project?.team_name_snapshot}
                              </span>
                              <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${
                                sl.status === "RESCHEDULED" ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-700"
                              }`}>
                                {sl.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 space-y-0.5">
                              <div>Time: {new Date(sl.slot_start_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} &ndash; {new Date(sl.slot_end_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                              {sl.venue_override && <div>Venue: {sl.venue_override}</div>}
                            </div>
                          </div>

                          {sl.status !== "COMPLETED" && (
                            <button
                              onClick={() => {
                                setTargetSlotId(sl.id);
                                setShowRescheduleModal(true);
                              }}
                              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                            >
                              Reschedule
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CREATE PANEL MODAL */}
      {showCreatePanelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden p-6 space-y-4">
            <h3 className="font-bold text-sm text-slate-900">Create Formal Evaluation Panel</h3>
            <form onSubmit={handleCreatePanel} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Panel Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Capstone External Viva Panel A"
                  value={panelName}
                  onChange={e => setPanelName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Brief note about the panel purpose"
                  value={panelDesc}
                  onChange={e => setPanelDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePanelModal(false)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  Create Panel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD MEMBER MODAL */}
      {showAddMemberModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden p-6 space-y-4">
            <h3 className="font-bold text-sm text-slate-900">Add Evaluator to Panel</h3>
            <form onSubmit={handleAddMember} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select Evaluator</label>
                <div className="relative flex items-center mb-2">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search by name, email, or category..."
                    value={evaluatorSearchQuery}
                    onChange={e => setEvaluatorSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-20 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
                  />
                  {evaluatorSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setEvaluatorSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200/80 rounded-lg transition cursor-pointer shadow-2xs"
                    >
                      <X className="w-3 h-3 text-slate-500" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
                <select
                  required
                  value={selectedInstEvalId}
                  onChange={e => setSelectedInstEvalId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                >
                  <option value="">
                    {filteredDirectoryEvaluators.length === 0
                      ? "-- No matching evaluators --"
                      : `-- Choose Evaluator (${filteredDirectoryEvaluators.length} available) --`}
                  </option>
                  {filteredDirectoryEvaluators.map(ev => {
                    const name = ev.display_name || ev.displayName || "Evaluator";
                    const cat = ev.evaluator_category || ev.evaluatorCategory || "EXAMINER";
                    const email = ev.evaluators?.verified_email || ev.evaluators?.normalized_email || ev.evaluatorEmail || ev.email || "";
                    return (
                      <option key={ev.id} value={ev.id}>
                        {name} ({cat}){email ? ` • ${email}` : ""}
                      </option>
                    );
                  })}
                </select>
                {evaluatorSearchQuery && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Found {filteredDirectoryEvaluators.length} of {directoryEvaluators.length} evaluators
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Member Role</label>
                <select
                  value={selectedMemberRole}
                  onChange={e => setSelectedMemberRole(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                >
                  <option value="MEMBER">Panel Member</option>
                  <option value="CHAIR">Panel Chair</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Weight (Optional for Weighted Average)</label>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  placeholder="e.g. 50 or 1"
                  value={selectedWeight}
                  onChange={e => setSelectedWeight(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddMemberModal(false)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  Add Member
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE SESSION MODAL */}
      {showCreateSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden p-6 space-y-4">
            <h3 className="font-bold text-sm text-slate-900">Create Examination Session</h3>
            <form onSubmit={handleCreateSession} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Session Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Final Capstone Viva Day 1"
                  value={sessionForm.name}
                  onChange={e => setSessionForm({...sessionForm, name: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Examination Mode</label>
                  <select
                    value={sessionForm.mode}
                    onChange={e => setSessionForm({...sessionForm, mode: e.target.value as any})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                  >
                    <option value="OFFLINE">Offline</option>
                    <option value="ONLINE">Online</option>
                    <option value="HYBRID">Hybrid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Timezone</label>
                  <input
                    type="text"
                    value={sessionForm.timezone}
                    onChange={e => setSessionForm({...sessionForm, timezone: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Starts At</label>
                  <input
                    type="datetime-local"
                    required
                    value={sessionForm.startsAt}
                    onChange={e => setSessionForm({...sessionForm, startsAt: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ends At</label>
                  <input
                    type="datetime-local"
                    required
                    value={sessionForm.endsAt}
                    onChange={e => setSessionForm({...sessionForm, endsAt: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Venue / Online Link</label>
                <input
                  type="text"
                  placeholder="Lab 402 / Meet URL"
                  value={sessionForm.venue}
                  onChange={e => setSessionForm({...sessionForm, venue: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateSessionModal(false)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  Create Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE SLOT MODAL */}
      {showCreateSlotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden p-6 space-y-4">
            <h3 className="font-bold text-sm text-slate-900">Schedule Project Slot</h3>
            <form onSubmit={handleCreateSlot} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Project</label>
                <select
                  required
                  value={slotForm.projectId}
                  onChange={e => setSlotForm({...slotForm, projectId: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                >
                  <option value="">-- Choose Project --</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.project_id_code || p.code} &bull; {p.team_name_snapshot || p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Slot Start</label>
                  <input
                    type="datetime-local"
                    required
                    value={slotForm.slotStartAt}
                    onChange={e => setSlotForm({...slotForm, slotStartAt: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Slot End</label>
                  <input
                    type="datetime-local"
                    required
                    value={slotForm.slotEndAt}
                    onChange={e => setSlotForm({...slotForm, slotEndAt: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateSlotModal(false)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  Schedule Slot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESCHEDULE SLOT MODAL */}
      {showRescheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden p-6 space-y-4">
            <h3 className="font-bold text-sm text-slate-900">Reschedule Project Slot</h3>
            <form onSubmit={handleRescheduleSlot} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">New Start</label>
                  <input
                    type="datetime-local"
                    required
                    value={rescheduleForm.newStartAt}
                    onChange={e => setRescheduleForm({...rescheduleForm, newStartAt: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">New End</label>
                  <input
                    type="datetime-local"
                    required
                    value={rescheduleForm.newEndAt}
                    onChange={e => setRescheduleForm({...rescheduleForm, newEndAt: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reschedule Reason</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Panel member requested later viva slot"
                  value={rescheduleForm.reason}
                  onChange={e => setRescheduleForm({...rescheduleForm, reason: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRescheduleModal(false)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  Confirm Reschedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
