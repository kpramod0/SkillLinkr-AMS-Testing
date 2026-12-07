"use client";

import React, { useState, useEffect } from "react";
import { 
  ShieldCheck, Clock, CheckCircle2, History, AlertCircle, 
  BookOpen, LogOut, FileText, ExternalLink, Calendar, 
  Layers, Lock, Eye, Building2, UserCheck, RefreshCw, Award
} from "lucide-react";
import { useRouter } from "next/navigation";

interface WorkspaceAssignment {
  id: string;
  institutionName: string;
  cycleName: string;
  projectCode: string;
  teamName: string;
  projectDomain: string;
  componentName: string;
  componentType: string;
  scoringScope: string;
  maximumContribution: number;
  role: string;
  rosterVersion: number;
  viewFrom: string;
  evaluationStartAt: string;
  evaluationEndAt: string;
  appointmentStatus: string;
  evaluationStatus: string;
  isUpcoming: boolean;
  isCurrent: boolean;
  isExpired: boolean;
  isHistorical: boolean;
  canReadMaterials: boolean;
  canWriteEvaluation: boolean;
  permissions: {
    canViewProjectSummary: boolean;
    canViewFinalReport: boolean;
    canViewRepository: boolean;
    canViewMilestones: boolean;
    canViewProgress: boolean;
    canViewPreviousReviews: boolean;
  };
}

export default function EvaluatorWorkspacePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [evaluatorEmail, setEvaluatorEmail] = useState<string>("");
  const [assignments, setAssignments] = useState<{
    all: WorkspaceAssignment[];
    upcoming: WorkspaceAssignment[];
    current: WorkspaceAssignment[];
    submitted: WorkspaceAssignment[];
    history: WorkspaceAssignment[];
  }>({
    all: [],
    upcoming: [],
    current: [],
    submitted: [],
    history: []
  });

  const [activeTab, setActiveTab] = useState<"overview" | "upcoming" | "current" | "submitted" | "history">("overview");
  const [selectedAssignment, setSelectedAssignment] = useState<WorkspaceAssignment | null>(null);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
      document.documentElement.style.backgroundColor = "#f8fafc";
      document.body.style.backgroundColor = "#f8fafc";
      document.body.style.color = "#1a1a2e";
    }
  }, []);

  const fetchWorkspace = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/ams/evaluator/workspace");
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          router.push("/evaluator/login");
          return;
        }
        throw new Error("Failed to load workspace");
      }

      const data = await res.json();
      setEvaluatorEmail(data.evaluator?.email || "");
      setAssignments(data.workspace || {
        all: [],
        upcoming: [],
        current: [],
        submitted: [],
        history: []
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkspace();
  }, []);

  const handleSignOut = async () => {
        if (typeof window !== 'undefined') { localStorage.removeItem('p473_kc_token'); localStorage.removeItem('p473_kc_user_id'); }
    router.push("/evaluator/login");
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

  const currentTabList = () => {
    switch (activeTab) {
      case "upcoming":
        return assignments.upcoming;
      case "current":
        return assignments.current;
      case "submitted":
        return assignments.submitted;
      case "history":
        return assignments.history;
      default:
        return assignments.all;
    }
  };

  if (loading) {
    return (
      <div 
        className="min-h-screen flex flex-col items-center justify-center text-slate-500"
        style={{ backgroundColor: "#f8fafc" }}
      >
        <RefreshCw className="w-8 h-8 animate-spin text-indigo-600 mb-3" />
        <span className="text-sm font-semibold text-slate-700">Loading Evaluator Workspace...</span>
      </div>
    );
  }

  return (
    <div 
      className="min-h-screen text-slate-800 flex flex-col"
      style={{ backgroundColor: "#f8fafc", color: "#1a1a2e" }}
    >
      {/* Evaluator-Only Header - Minimal Clean White AMS Style */}
      <header 
        className="border-b border-slate-200 sticky top-0 z-30 shadow-xs"
        style={{ backgroundColor: "#ffffff" }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base tracking-tight text-[#1a1a2e]">SkillLinkr AMS</span>
                <span className="text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200/80 px-2.5 py-0.5 rounded-full font-semibold">
                  Evaluator Workspace
                </span>
              </div>
              <p className="text-xs text-[#6b6b80]">
                Official Examination & Verification Console
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <span className="text-[11px] text-slate-400 uppercase font-semibold tracking-wider block">Authenticated Evaluator</span>
              <span className="text-xs font-mono font-semibold text-slate-800">{evaluatorEmail}</span>
            </div>
            <button
              id="evaluator-sign-out-button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 hover:text-slate-900 transition shadow-xs cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Navigation Bar - Clean White Theme */}
      <nav 
        className="border-b border-slate-200"
        style={{ backgroundColor: "#ffffff" }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-2 overflow-x-auto py-2.5">
          <button
            id="tab-overview"
            onClick={() => setActiveTab("overview")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === "overview"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Overview ({assignments.all.length})</span>
          </button>

          <button
            id="tab-upcoming"
            onClick={() => setActiveTab("upcoming")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === "upcoming"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
            }`}
          >
            <Clock className={`w-3.5 h-3.5 ${activeTab === "upcoming" ? "text-white" : "text-amber-500"}`} />
            <span>Upcoming ({assignments.upcoming.length})</span>
          </button>

          <button
            id="tab-current"
            onClick={() => setActiveTab("current")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === "current"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
            }`}
          >
            <UserCheck className={`w-3.5 h-3.5 ${activeTab === "current" ? "text-white" : "text-emerald-500"}`} />
            <span>Current Evaluation Window ({assignments.current.length})</span>
          </button>

          <button
            id="tab-submitted"
            onClick={() => setActiveTab("submitted")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === "submitted"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
            }`}
          >
            <CheckCircle2 className={`w-3.5 h-3.5 ${activeTab === "submitted" ? "text-white" : "text-sky-500"}`} />
            <span>Submitted ({assignments.submitted.length})</span>
          </button>

          <button
            id="tab-history"
            onClick={() => setActiveTab("history")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === "history"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
            }`}
          >
            <History className={`w-3.5 h-3.5 ${activeTab === "history" ? "text-white" : "text-slate-500"}`} />
            <span>History ({assignments.history.length})</span>
          </button>
        </div>
      </nav>

      {/* Main Content Area */}
      <main 
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 w-full"
        style={{ backgroundColor: "#f8fafc" }}
      >
        {/* Metric Cards Banner - Clean White AMS Theme */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div 
            className="border border-slate-200 rounded-xl p-4 shadow-sm hover:shadow transition"
            style={{ backgroundColor: "#ffffff" }}
          >
            <span className="text-[11px] text-slate-500 uppercase tracking-wider font-bold block mb-1">Total Assigned</span>
            <div className="text-2xl font-extrabold text-[#1a1a2e]">{assignments.all.length}</div>
          </div>
          <div 
            className="border border-slate-200 rounded-xl p-4 shadow-sm hover:shadow transition"
            style={{ backgroundColor: "#ffffff" }}
          >
            <span className="text-[11px] text-amber-600 uppercase tracking-wider font-bold block mb-1">Upcoming</span>
            <div className="text-2xl font-extrabold text-amber-600">{assignments.upcoming.length}</div>
          </div>
          <div 
            className="border border-slate-200 rounded-xl p-4 shadow-sm hover:shadow transition"
            style={{ backgroundColor: "#ffffff" }}
          >
            <span className="text-[11px] text-emerald-600 uppercase tracking-wider font-bold block mb-1">Evaluation Open</span>
            <div className="text-2xl font-extrabold text-emerald-600">{assignments.current.length}</div>
          </div>
          <div 
            className="border border-slate-200 rounded-xl p-4 shadow-sm hover:shadow transition"
            style={{ backgroundColor: "#ffffff" }}
          >
            <span className="text-[11px] text-slate-500 uppercase tracking-wider font-bold block mb-1">Historical / Finalized</span>
            <div className="text-2xl font-extrabold text-slate-700">{assignments.history.length}</div>
          </div>
        </div>

        {/* Assignments List */}
        {currentTabList().length === 0 ? (
          <div 
            className="border border-slate-200 rounded-2xl p-12 text-center shadow-sm"
            style={{ backgroundColor: "#ffffff" }}
          >
            <BookOpen className="w-12 h-12 text-slate-300 mx-auto mb-4" />
            <h3 className="text-base font-bold text-slate-800">No Evaluation Assignments Found</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              There are currently no assignments matching this status. Institutional appointments will appear here once authorized by Academic Administration.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {currentTabList().map((a) => (
              <div
                key={a.id}
                className="border border-slate-200 hover:border-indigo-300 rounded-2xl p-6 transition flex flex-col justify-between shadow-sm hover:shadow-md relative overflow-hidden group"
                style={{ backgroundColor: "#ffffff" }}
              >
                {/* Institution & Domain Header */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-indigo-700 bg-indigo-50 border border-indigo-200/80 px-2.5 py-1 rounded-full font-semibold">
                      <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                      <span className="truncate max-w-[180px]">{a.institutionName}</span>
                    </span>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                        a.isCurrent
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : a.isUpcoming
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {a.isCurrent ? "Active Window" : a.isUpcoming ? "Upcoming" : a.isExpired ? "Closed" : a.appointmentStatus}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-[#1a1a2e] group-hover:text-indigo-600 transition tracking-tight">
                    {a.projectCode} &bull; {a.teamName}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 mb-4 flex items-center gap-1.5">
                    <span>Domain:</span>
                    <span className="text-slate-800 font-semibold">{a.projectDomain}</span>
                  </p>

                  {/* Component & Marks Badge */}
                  <div 
                    className="border border-slate-200/80 rounded-xl p-3.5 mb-4 space-y-2"
                    style={{ backgroundColor: "#f8fafc" }}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Component:</span>
                      <span className="font-semibold text-slate-800">{a.componentName}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Contribution Weight:</span>
                      <span className="font-extrabold text-indigo-600">{a.maximumContribution} marks</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Appointment Role:</span>
                      <span className="text-slate-700 font-semibold">{a.role.replace(/_/g, " ")}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Roster Version:</span>
                      <span className="text-slate-700 font-semibold">v{a.rosterVersion}</span>
                    </div>
                  </div>

                  {/* Timeline */}
                  <div className="space-y-1.5 text-xs text-slate-500 mb-4 border-t border-slate-100 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-400">
                        <Eye className="w-3.5 h-3.5" /> View Opens:
                      </span>
                      <span className="text-slate-700 font-medium">{formatDate(a.viewFrom)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-400">
                        <Calendar className="w-3.5 h-3.5" /> Eval Window:
                      </span>
                      <span className="text-emerald-700 font-semibold">
                        {formatDate(a.evaluationStartAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-400">
                        <Clock className="w-3.5 h-3.5" /> Closes:
                      </span>
                      <span className="text-slate-700 font-medium">{formatDate(a.evaluationEndAt)}</span>
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-2">
                  <button
                    onClick={() => setSelectedAssignment(a)}
                    className="w-full py-2.5 px-3 bg-white hover:bg-slate-50 text-slate-700 hover:text-indigo-600 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 border border-slate-200 shadow-sm hover:border-indigo-200 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View Project & Materials</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Assignment Detail & Material Modal - Clean White Theme */}
      {selectedAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div 
            className="border border-slate-200 rounded-2xl max-w-2xl w-full p-6 shadow-2xl overflow-y-auto max-h-[90vh]"
            style={{ backgroundColor: "#ffffff" }}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-4 mb-5">
              <div>
                <span className="text-xs uppercase font-bold text-indigo-600 tracking-wider">
                  {selectedAssignment.institutionName} &bull; {selectedAssignment.cycleName}
                </span>
                <h2 className="text-xl font-extrabold text-[#1a1a2e] mt-1">
                  {selectedAssignment.projectCode} &bull; {selectedAssignment.teamName}
                </h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  Component: <span className="text-slate-800 font-semibold">{selectedAssignment.componentName}</span> ({selectedAssignment.maximumContribution} marks max)
                </p>
              </div>
              <button
                onClick={() => setSelectedAssignment(null)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                &times;
              </button>
            </div>

            {/* Timeline status indicator */}
            <div 
              className="mb-6 p-4 rounded-xl border border-slate-200 space-y-2"
              style={{ backgroundColor: "#f8fafc" }}
            >
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                Evaluation Window Status
              </span>
              {selectedAssignment.isUpcoming && (
                <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 p-3 rounded-lg border border-amber-200">
                  <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>
                    Upcoming: Scoring window opens on <strong>{formatDate(selectedAssignment.evaluationStartAt)}</strong>.
                  </span>
                </div>
              )}
              {selectedAssignment.isCurrent && (
                <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 p-3 rounded-lg border border-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>
                    Evaluation window is active until <strong>{formatDate(selectedAssignment.evaluationEndAt)}</strong>.
                  </span>
                </div>
              )}
              {selectedAssignment.isExpired && (
                <div className="flex items-center gap-2 text-xs text-slate-700 bg-slate-100 p-3 rounded-lg border border-slate-200">
                  <Lock className="w-4 h-4 text-slate-500 flex-shrink-0" />
                  <span>
                    Evaluation window closed on {formatDate(selectedAssignment.evaluationEndAt)}. Read-only historical access.
                  </span>
                </div>
              )}
            </div>

            {/* Permitted Materials Section */}
            <div className="mb-6">
              <h4 className="text-xs uppercase font-bold text-slate-600 tracking-wider mb-3">
                Authorized Evaluation Materials
              </h4>

              {!selectedAssignment.canReadMaterials ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <span>
                    Materials review window opens on <strong>{formatDate(selectedAssignment.viewFrom)}</strong>. Access is restricted until that date.
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                    selectedAssignment.permissions.canViewProjectSummary 
                      ? "bg-slate-50/80 border-slate-200 text-slate-800" 
                      : "bg-slate-50/40 border-slate-100 text-slate-400"
                  }`}>
                    <span className="font-semibold">Project Summary & Abstract</span>
                    {selectedAssignment.permissions.canViewProjectSummary ? (
                      <span className="text-emerald-700 font-semibold text-[10px] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Granted</span>
                    ) : (
                      <span className="text-slate-400 text-[10px]">Restricted</span>
                    )}
                  </div>

                  <div className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                    selectedAssignment.permissions.canViewFinalReport 
                      ? "bg-slate-50/80 border-slate-200 text-slate-800" 
                      : "bg-slate-50/40 border-slate-100 text-slate-400"
                  }`}>
                    <span className="font-semibold">Final Project Report / PDF</span>
                    {selectedAssignment.permissions.canViewFinalReport ? (
                      <span className="text-emerald-700 font-semibold text-[10px] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Granted</span>
                    ) : (
                      <span className="text-slate-400 text-[10px]">Restricted</span>
                    )}
                  </div>

                  <div className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                    selectedAssignment.permissions.canViewRepository 
                      ? "bg-slate-50/80 border-slate-200 text-slate-800" 
                      : "bg-slate-50/40 border-slate-100 text-slate-400"
                  }`}>
                    <span className="font-semibold">Code Repository & Artefacts</span>
                    {selectedAssignment.permissions.canViewRepository ? (
                      <span className="text-emerald-700 font-semibold text-[10px] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Granted</span>
                    ) : (
                      <span className="text-slate-400 text-[10px]">Restricted</span>
                    )}
                  </div>

                  <div className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                    selectedAssignment.permissions.canViewMilestones 
                      ? "bg-slate-50/80 border-slate-200 text-slate-800" 
                      : "bg-slate-50/40 border-slate-100 text-slate-400"
                  }`}>
                    <span className="font-semibold">Milestones & Submissions</span>
                    {selectedAssignment.permissions.canViewMilestones ? (
                      <span className="text-emerald-700 font-semibold text-[10px] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Granted</span>
                    ) : (
                      <span className="text-slate-400 text-[10px]">Restricted</span>
                    )}
                  </div>

                  <div className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                    selectedAssignment.permissions.canViewProgress 
                      ? "bg-slate-50/80 border-slate-200 text-slate-800" 
                      : "bg-slate-50/40 border-slate-100 text-slate-400"
                  }`}>
                    <span className="font-semibold">Progress Reviews & Attendance</span>
                    {selectedAssignment.permissions.canViewProgress ? (
                      <span className="text-emerald-700 font-semibold text-[10px] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Granted</span>
                    ) : (
                      <span className="text-slate-400 text-[10px]">Restricted</span>
                    )}
                  </div>

                  <div className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                    selectedAssignment.permissions.canViewPreviousReviews 
                      ? "bg-slate-50/80 border-slate-200 text-slate-800" 
                      : "bg-slate-50/40 border-slate-100 text-slate-400"
                  }`}>
                    <span className="font-semibold">Prior Review Records</span>
                    {selectedAssignment.permissions.canViewPreviousReviews ? (
                      <span className="text-emerald-700 font-semibold text-[10px] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Granted</span>
                    ) : (
                      <span className="text-slate-400 text-[10px]">Restricted</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
              <button
                onClick={() => setSelectedAssignment(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition shadow-xs cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={() => router.push(`/evaluator/assignments/${selectedAssignment.id}`)}
                className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition shadow-sm cursor-pointer"
              >
                <Award className="w-4 h-4" />
                {selectedAssignment.evaluationStatus === "SUBMITTED" ? "View Official Assessment Record" : "Proceed to Mark Entry"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
