"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { 
  ArrowLeft, CheckCircle2, AlertCircle, Clock, ShieldCheck, 
  FileText, Users, Award, ExternalLink, Save, Send, AlertTriangle, 
  Info, Check, X, Lock, Building2, Calendar, BookOpen
} from "lucide-react";

interface Criterion {
  id: string;
  name: string;
  description: string | null;
  maxMarks: number;
  displayOrder: number;
  scope: "GROUP" | "INDIVIDUAL";
}

interface Student {
  rosterMemberId: string;
  studentId: string;
  email: string;
  role: string;
}

interface AssessmentContext {
  assignment: {
    id: string;
    institutionId: string;
    institutionName: string;
    cycleId: string;
    cycleName: string;
    projectId: string;
    projectCode: string;
    teamName: string;
    projectDomain: string;
    supervisorEmail?: string;
    componentId: string;
    componentName: string;
    componentType: string;
    scoringScope: "GROUP" | "INDIVIDUAL" | "HYBRID";
    maximumContribution: number;
    role: string;
    rosterVersion: number;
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
  };
  timing: {
    isUpcoming: boolean;
    isCurrent: boolean;
    isExpired: boolean;
    isSubmitted: boolean;
    canReadMaterials: boolean;
    canWriteEvaluation: boolean;
    hasRosterDrift: boolean;
  };
  roster: Student[];
  rubric: {
    rubricVersionId: string;
    criteria: Criterion[];
    rubricMaximum: number;
  };
  submission: {
    id: string;
    revisionNumber: number;
    status: string;
    generalComments: string | null;
    rawScore: number | null;
    rubricMaximum: number | null;
    normalizedComponentContribution: number | null;
    submittedAt: string | null;
    attendance: Array<{
      rosterMemberId: string;
      attendanceStatus: "PRESENT" | "ABSENT" | "WITHHELD";
      remarks: string | null;
    }>;
    scores: Array<{
      criterionId: string;
      rosterMemberId: string | null;
      score: number;
      comment: string | null;
    }>;
  } | null;
}

export default function EvaluatorAssignmentAssessmentPage() {
  const params = useParams();
  const router = useRouter();
  const assignmentId = params?.assignmentId as string;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<AssessmentContext | null>(null);

  // Form State
  const [attendance, setAttendance] = useState<Record<string, { status: "PRESENT" | "ABSENT" | "WITHHELD"; remarks: string }>>({});
  const [groupScores, setGroupScores] = useState<Record<string, { score: string; comment: string }>>({});
  const [individualScores, setIndividualScores] = useState<Record<string, Record<string, { score: string; comment: string }>>>({});
  const [generalComments, setGeneralComments] = useState<string>("");

  // Action states
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  // Enforce light theme
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
      document.documentElement.style.backgroundColor = "#f8fafc";
      document.body.style.backgroundColor = "#f8fafc";
      document.body.style.color = "#1a1a2e";
    }
  }, []);

  // Fetch assessment context
  useEffect(() => {
    if (!assignmentId) return;
    loadContext();
  }, [assignmentId]);

  async function loadContext() {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/ams/evaluator/assignments/${assignmentId}/assessment`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to load evaluation assignment");
      }
      const data: AssessmentContext = await res.json();
      setContext(data);

      // Initialize attendance
      const initialAtt: Record<string, { status: "PRESENT" | "ABSENT" | "WITHHELD"; remarks: string }> = {};
      data.roster.forEach(st => {
        const existing = data.submission?.attendance.find(a => a.rosterMemberId === st.rosterMemberId);
        initialAtt[st.rosterMemberId] = {
          status: existing?.attendanceStatus || "PRESENT",
          remarks: existing?.remarks || ""
        };
      });
      setAttendance(initialAtt);

      // Initialize scores
      const initialGroup: Record<string, { score: string; comment: string }> = {};
      const initialInd: Record<string, Record<string, { score: string; comment: string }>> = {};

      data.roster.forEach(st => {
        initialInd[st.rosterMemberId] = {};
      });

      if (data.submission?.scores) {
        data.submission.scores.forEach(s => {
          if (!s.rosterMemberId) {
            initialGroup[s.criterionId] = {
              score: s.score !== null ? String(s.score) : "",
              comment: s.comment || ""
            };
          } else {
            if (!initialInd[s.rosterMemberId]) initialInd[s.rosterMemberId] = {};
            initialInd[s.rosterMemberId][s.criterionId] = {
              score: s.score !== null ? String(s.score) : "",
              comment: s.comment || ""
            };
          }
        });
      }

      setGroupScores(initialGroup);
      setIndividualScores(initialInd);
      setGeneralComments(data.submission?.generalComments || "");

    } catch (err: any) {
      setError(err.message || "Failed to load assessment data");
    } finally {
      setLoading(false);
    }
  }

  // Calculate live scores
  const scoreSummary = useMemo(() => {
    if (!context) return { rawRubricScore: 0, rubricMax: 0, normalizedContribution: 0 };
    const rubricMax = context.rubric.rubricMaximum || 100;
    const compMax = context.assignment.maximumContribution || 70;

    const groupCrits = context.rubric.criteria.filter(c => c.scope === "GROUP");
    const indCrits = context.rubric.criteria.filter(c => c.scope === "INDIVIDUAL");

    const groupSum = groupCrits.reduce((acc, c) => {
      const val = parseFloat(groupScores[c.id]?.score || "0");
      return acc + (isNaN(val) ? 0 : val);
    }, 0);

    const presentStudents = context.roster.filter(st => attendance[st.rosterMemberId]?.status === "PRESENT");

    let indAvg = 0;
    if (presentStudents.length > 0 && indCrits.length > 0) {
      const studentTotals = presentStudents.map(st => {
        return indCrits.reduce((acc, c) => {
          const val = parseFloat(individualScores[st.rosterMemberId]?.[c.id]?.score || "0");
          return acc + (isNaN(val) ? 0 : val);
        }, 0);
      });
      indAvg = studentTotals.reduce((a, b) => a + b, 0) / presentStudents.length;
    }

    let raw = 0;
    if (context.assignment.scoringScope === "GROUP") {
      raw = groupSum;
    } else if (context.assignment.scoringScope === "INDIVIDUAL") {
      raw = indAvg;
    } else {
      raw = groupSum + indAvg;
    }

    const unrounded = rubricMax > 0 ? (raw / rubricMax) * compMax : 0;
    const normalized = Math.round((unrounded + Number.EPSILON) * 100) / 100;

    return {
      rawRubricScore: Math.round((raw + Number.EPSILON) * 100) / 100,
      rubricMax,
      normalizedContribution: normalized
    };
  }, [context, groupScores, individualScores, attendance]);

  // Build payload
  function preparePayload() {
    if (!context) return { attendancePayload: [], scorePayload: [] };

    const attendancePayload = context.roster.map(st => {
      const att = attendance[st.rosterMemberId] || { status: "PRESENT", remarks: "" };
      return {
        rosterMemberId: st.rosterMemberId,
        attendanceStatus: att.status,
        remarks: att.status === "WITHHELD" ? att.remarks : undefined
      };
    });

    const scorePayload: Array<{ criterionId: string; rosterMemberId?: string | null; score: number; comment?: string }> = [];

    // Group criteria
    context.rubric.criteria.filter(c => c.scope === "GROUP").forEach(c => {
      const row = groupScores[c.id];
      if (row && row.score.trim() !== "") {
        const num = parseFloat(row.score);
        if (!isNaN(num)) {
          scorePayload.push({
            criterionId: c.id,
            rosterMemberId: null,
            score: num,
            comment: row.comment ? row.comment.trim() : undefined
          });
        }
      }
    });

    // Individual criteria
    const indCrits = context.rubric.criteria.filter(c => c.scope === "INDIVIDUAL");
    context.roster.forEach(st => {
      const att = attendance[st.rosterMemberId]?.status;
      if (att === "PRESENT") {
        indCrits.forEach(c => {
          const row = individualScores[st.rosterMemberId]?.[c.id];
          if (row && row.score.trim() !== "") {
            const num = parseFloat(row.score);
            if (!isNaN(num)) {
              scorePayload.push({
                criterionId: c.id,
                rosterMemberId: st.rosterMemberId,
                score: num,
                comment: row.comment ? row.comment.trim() : undefined
              });
            }
          }
        });
      }
    });

    return { attendancePayload, scorePayload };
  }

  // Handle Save Draft
  async function handleSaveDraft() {
    try {
      setSavingDraft(true);
      setActionMessage(null);
      const { attendancePayload, scorePayload } = preparePayload();

      const res = await fetch(`/api/ams/evaluator/assignments/${assignmentId}/assessment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DRAFT",
          comments: generalComments,
          attendance: attendancePayload,
          scores: scorePayload
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save draft evaluation");
      }

      setActionMessage({ type: "success", text: "Draft saved successfully. You may safely resume or edit anytime before submission." });
      await loadContext();
    } catch (err: any) {
      setActionMessage({ type: "error", text: err.message || "Failed to save draft" });
    } finally {
      setSavingDraft(false);
    }
  }

  // Handle Submit
  async function handleFinalSubmit() {
    try {
      setSubmitting(true);
      setActionMessage(null);
      const { attendancePayload, scorePayload } = preparePayload();

      const res = await fetch(`/api/ams/evaluator/assignments/${assignmentId}/assessment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SUBMIT",
          comments: generalComments,
          attendance: attendancePayload,
          scores: scorePayload
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit official evaluation");
      }

      setShowSubmitModal(false);
      setActionMessage({ type: "success", text: "Official evaluation submitted successfully! Record is now permanently immutable." });
      await loadContext();
    } catch (err: any) {
      setShowSubmitModal(false);
      setActionMessage({ type: "error", text: err.message || "Submission failed" });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-6 text-slate-800">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-slate-500 font-medium">Loading academic assessment...</p>
        </div>
      </div>
    );
  }

  if (error || !context) {
    return (
      <div className="min-h-screen bg-[#f8fafc] p-6 text-slate-800">
        <div className="max-w-4xl mx-auto bg-white rounded-xl border border-red-200 p-8 shadow-sm">
          <div className="flex items-center gap-3 text-red-600 mb-4">
            <AlertCircle className="w-6 h-6" />
            <h2 className="text-lg font-bold">Assessment Access Error</h2>
          </div>
          <p className="text-sm text-slate-600 mb-6">{error || "Assignment not available"}</p>
          <button
            onClick={() => router.push("/evaluator")}
            className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-medium transition"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Evaluator Portal
          </button>
        </div>
      </div>
    );
  }

  const { assignment, timing, roster, rubric, submission } = context;
  const isReadOnly = timing.isSubmitted || !timing.canWriteEvaluation;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#1a1a2e] pb-16">
      {/* Top Navigation */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 px-6 py-4 shadow-xs">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.push("/evaluator")}
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
              title="Return to Evaluator Portal"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <span>{assignment.institutionName}</span>
                <span>•</span>
                <span>{assignment.cycleName}</span>
              </div>
              <h1 className="text-lg font-bold text-[#1a1a2e] flex items-center gap-2">
                <span>{assignment.projectCode}: {assignment.teamName}</span>
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {timing.isSubmitted ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" /> SUBMITTED (Official Record)
              </span>
            ) : timing.isExpired ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-full text-xs font-semibold">
                <Clock className="w-3.5 h-3.5" /> Evaluation Window Closed
              </span>
            ) : timing.isUpcoming ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-xs font-semibold">
                <Clock className="w-3.5 h-3.5" /> Upcoming
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-full text-xs font-semibold">
                <Clock className="w-3.5 h-3.5" /> Open for Mark Entry
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-6xl mx-auto px-6 pt-6 space-y-6">

        {/* Action Message Banner */}
        {actionMessage && (
          <div className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            actionMessage.type === "success" 
              ? "bg-emerald-50 border-emerald-200 text-emerald-800" 
              : "bg-red-50 border-red-200 text-red-800"
          }`}>
            <div className="flex items-center gap-3">
              {actionMessage.type === "success" ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <AlertCircle className="w-5 h-5 text-red-600" />}
              <span>{actionMessage.text}</span>
            </div>
            <button onClick={() => setActionMessage(null)} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Immutability Banner */}
        {timing.isSubmitted && submission && (
          <div className="bg-emerald-50 border border-emerald-200/80 rounded-xl p-5 flex items-start gap-4">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-semibold text-emerald-900 text-sm">Official Academic Evaluation Submitted</h3>
              <p className="text-xs text-emerald-700 mt-1 leading-relaxed">
                Submitted on {new Date(submission.submittedAt!).toLocaleString()}. This academic evaluation is finalized, locked, and permanently immutable. Criterion marks, student attendance, and remarks can no longer be updated.
              </p>
              <div className="flex flex-wrap gap-4 mt-3 text-xs font-medium text-emerald-800">
                <span>Raw Rubric Score: <strong className="font-bold">{submission.rawScore?.toFixed(2)} / {submission.rubricMaximum?.toFixed(2)}</strong></span>
                <span>•</span>
                <span>Component Contribution: <strong className="font-bold">{submission.normalizedComponentContribution?.toFixed(2)} / {assignment.maximumContribution.toFixed(2)}</strong></span>
              </div>
            </div>
          </div>
        )}

        {/* Roster Drift Alert */}
        {timing.hasRosterDrift && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-amber-900 text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Roster Version Notice:</strong> The active project roster has been updated since this evaluation was assigned. Your evaluation binds to the frozen official roster (v{assignment.rosterVersion}) to preserve academic integrity.
            </div>
          </div>
        )}

        {/* 1. Evaluation Header Card */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Official Project ID</span>
              <p className="text-base font-bold text-[#1a1a2e] mt-1">{assignment.projectCode}</p>
              <span className="text-xs text-slate-500 mt-0.5 block">{assignment.projectDomain}</span>
            </div>

            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Evaluation Component</span>
              <p className="text-base font-bold text-[#1a1a2e] mt-1">{assignment.componentName}</p>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="px-2 py-0.5 bg-slate-100 text-slate-700 text-xs font-medium rounded">
                  {assignment.scoringScope}
                </span>
                <span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-xs font-semibold rounded">
                  Max: {assignment.maximumContribution} marks
                </span>
              </div>
            </div>

            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Assigned Role</span>
              <p className="text-base font-bold text-[#1a1a2e] mt-1">{assignment.role.replace(/_/g, " ")}</p>
              {assignment.supervisorEmail && (
                <span className="text-xs text-slate-500 mt-0.5 block">
                  Supervisor: {assignment.supervisorEmail}
                </span>
              )}
            </div>

            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Evaluation Window</span>
              <p className="text-xs font-medium text-slate-700 mt-1">
                {new Date(assignment.evaluationStartAt).toLocaleDateString()} – {new Date(assignment.evaluationEndAt).toLocaleDateString()}
              </p>
              <span className="text-xs text-slate-500 mt-0.5 block">
                Ends at {new Date(assignment.evaluationEndAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          </div>
        </section>

        {/* 2. Project Summary */}
        {assignment.permissions.canViewProjectSummary && (
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" /> Project Summary & Defense Scope
            </h2>
            <div className="bg-slate-50 rounded-lg p-4 border border-slate-100 text-sm text-slate-700 leading-relaxed">
              <p className="font-semibold text-slate-900 mb-1">{assignment.teamName}</p>
              <p className="text-slate-600">
                Official capstone academic project for {assignment.cycleName} under domain {assignment.projectDomain}.
                This evaluation covers technical rigor, methodology, implementation, and oral defense viva according to institutional criteria.
              </p>
            </div>
          </section>
        )}

        {/* 3. Authorized Project Materials */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-600" /> Authorized Academic Materials
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <div className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
              assignment.permissions.canViewFinalReport ? "bg-blue-50/50 border-blue-200 text-blue-900" : "bg-slate-50 border-slate-200 text-slate-400"
            }`}>
              <span className="font-medium">Project Final Report</span>
              {assignment.permissions.canViewFinalReport ? (
                <span className="text-blue-700 font-semibold flex items-center gap-1">Available <ExternalLink className="w-3 h-3" /></span>
              ) : (
                <span className="text-slate-400">Restricted</span>
              )}
            </div>

            <div className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
              assignment.permissions.canViewRepository ? "bg-blue-50/50 border-blue-200 text-blue-900" : "bg-slate-50 border-slate-200 text-slate-400"
            }`}>
              <span className="font-medium">Code Repository</span>
              {assignment.permissions.canViewRepository ? (
                <span className="text-blue-700 font-semibold flex items-center gap-1">Authorized <ExternalLink className="w-3 h-3" /></span>
              ) : (
                <span className="text-slate-400">Restricted</span>
              )}
            </div>

            <div className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
              assignment.permissions.canViewProgress ? "bg-blue-50/50 border-blue-200 text-blue-900" : "bg-slate-50 border-slate-200 text-slate-400"
            }`}>
              <span className="font-medium">Progress Reviews</span>
              {assignment.permissions.canViewProgress ? (
                <span className="text-blue-700 font-semibold flex items-center gap-1">Authorized <ExternalLink className="w-3 h-3" /></span>
              ) : (
                <span className="text-slate-400">Restricted</span>
              )}
            </div>
          </div>
        </section>

        {/* 4. Roster & Attendance */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" /> Frozen Roster & Attendance (Roster v{assignment.rosterVersion})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Record attendance state for each student before submitting. Zero is not Absent.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-500 uppercase">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Attendance Status</th>
                  <th className="py-3 px-4">Remarks (Required if Withheld)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {roster.map(st => {
                  const currentAtt = attendance[st.rosterMemberId] || { status: "PRESENT", remarks: "" };
                  return (
                    <tr key={st.rosterMemberId} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {st.email}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        <span className={`px-2 py-0.5 rounded font-medium ${st.role === "Leader" ? "bg-purple-50 text-purple-700" : "bg-slate-100 text-slate-600"}`}>
                          {st.role}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs font-semibold">
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => setAttendance(prev => ({ ...prev, [st.rosterMemberId]: { ...currentAtt, status: "PRESENT" } }))}
                            className={`px-3 py-1 rounded-md transition ${
                              currentAtt.status === "PRESENT" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            PRESENT
                          </button>
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => setAttendance(prev => ({ ...prev, [st.rosterMemberId]: { ...currentAtt, status: "ABSENT" } }))}
                            className={`px-3 py-1 rounded-md transition ${
                              currentAtt.status === "ABSENT" ? "bg-amber-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            ABSENT
                          </button>
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => setAttendance(prev => ({ ...prev, [st.rosterMemberId]: { ...currentAtt, status: "WITHHELD" } }))}
                            className={`px-3 py-1 rounded-md transition ${
                              currentAtt.status === "WITHHELD" ? "bg-rose-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            WITHHELD
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {currentAtt.status === "WITHHELD" ? (
                          <input
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter administrative withholding reason..."
                            value={currentAtt.remarks}
                            onChange={(e) => setAttendance(prev => ({ ...prev, [st.rosterMemberId]: { ...currentAtt, remarks: e.target.value } }))}
                            className="w-full text-xs px-3 py-1.5 bg-white border border-rose-300 rounded focus:outline-none focus:ring-1 focus:ring-rose-500 text-slate-800"
                          />
                        ) : (
                          <span className="text-xs text-slate-400 italic">None required</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 5. Rubric Mark Entry */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-6">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
              <Award className="w-4 h-4 text-blue-600" /> Rubric Marks Entry ({rubric.rubricMaximum} Rubric Total)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter criterion scores within their stated maxima. Scores are calculated out of {rubric.rubricMaximum} and normalized to {assignment.maximumContribution} marks.
            </p>
          </div>

          {/* GROUP Criteria */}
          {rubric.criteria.filter(c => c.scope === "GROUP").length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-50 px-2 py-0.5 rounded">
                  Group Criteria (Assessed Once for Team)
                </span>
              </div>

              <div className="space-y-3">
                {rubric.criteria.filter(c => c.scope === "GROUP").map(c => {
                  const currentVal = groupScores[c.id] || { score: "", comment: "" };
                  const scoreNum = parseFloat(currentVal.score);
                  const isOutOfRange = !isNaN(scoreNum) && (scoreNum < 0 || scoreNum > c.maxMarks);

                  return (
                    <div key={c.id} className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-slate-50 transition">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="max-w-xl">
                          <h4 className="text-sm font-bold text-slate-900">{c.name}</h4>
                          {c.description && <p className="text-xs text-slate-500 mt-0.5">{c.description}</p>}
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="text-xs font-semibold text-slate-500">Score:</label>
                          <input
                            type="number"
                            min="0"
                            max={c.maxMarks}
                            step="0.5"
                            disabled={isReadOnly}
                            value={currentVal.score}
                            onChange={(e) => setGroupScores(prev => ({ ...prev, [c.id]: { ...currentVal, score: e.target.value } }))}
                            className={`w-24 px-3 py-1.5 text-sm font-bold text-center bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                              isOutOfRange ? "border-red-400 ring-red-200 text-red-600" : "border-slate-300 focus:ring-blue-200 text-slate-900"
                            }`}
                            placeholder="0.0"
                          />
                          <span className="text-xs font-bold text-slate-400">/ {c.maxMarks}</span>
                        </div>
                      </div>

                      <div className="mt-2">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Examiner comments for this criterion (optional)..."
                          value={currentVal.comment}
                          onChange={(e) => setGroupScores(prev => ({ ...prev, [c.id]: { ...currentVal, comment: e.target.value } }))}
                          className="w-full text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-300 text-slate-700 placeholder-slate-400"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* INDIVIDUAL Criteria */}
          {rubric.criteria.filter(c => c.scope === "INDIVIDUAL").length > 0 && (
            <div className="space-y-6 pt-2">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                  Individual Criteria (Assessed per Present Student)
                </span>
              </div>

              {roster.map(st => {
                const att = attendance[st.rosterMemberId]?.status || "PRESENT";
                const isPresent = att === "PRESENT";

                return (
                  <div key={st.rosterMemberId} className={`p-5 rounded-xl border ${isPresent ? "bg-white border-slate-200 shadow-2xs" : "bg-slate-50/80 border-slate-200 opacity-60"}`}>
                    <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                          {st.email.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">{st.email}</p>
                          <span className="text-xs text-slate-400">Role: {st.role}</span>
                        </div>
                      </div>

                      <div>
                        {isPresent ? (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            PRESENT
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                            {att} — Individual Marks Skipped
                          </span>
                        )}
                      </div>
                    </div>

                    {isPresent ? (
                      <div className="space-y-3">
                        {rubric.criteria.filter(c => c.scope === "INDIVIDUAL").map(c => {
                          const currentVal = individualScores[st.rosterMemberId]?.[c.id] || { score: "", comment: "" };
                          const scoreNum = parseFloat(currentVal.score);
                          const isOutOfRange = !isNaN(scoreNum) && (scoreNum < 0 || scoreNum > c.maxMarks);

                          return (
                            <div key={c.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="max-w-md">
                                <h5 className="text-xs font-bold text-slate-900">{c.name}</h5>
                                {c.description && <p className="text-2xs text-slate-500 mt-0.5">{c.description}</p>}
                              </div>

                              <div className="flex items-center gap-2">
                                <label className="text-xs font-semibold text-slate-500">Score:</label>
                                <input
                                  type="number"
                                  min="0"
                                  max={c.maxMarks}
                                  step="0.5"
                                  disabled={isReadOnly}
                                  value={currentVal.score}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setIndividualScores(prev => ({
                                      ...prev,
                                      [st.rosterMemberId]: {
                                        ...prev[st.rosterMemberId],
                                        [c.id]: { ...currentVal, score: val }
                                      }
                                    }));
                                  }}
                                  className={`w-20 px-2 py-1 text-xs font-bold text-center bg-white border rounded focus:outline-none ${
                                    isOutOfRange ? "border-red-400 text-red-600" : "border-slate-300 text-slate-900"
                                  }`}
                                  placeholder="0.0"
                                />
                                <span className="text-xs font-bold text-slate-400">/ {c.maxMarks}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 italic py-2">
                        Student is marked {att}. Individual criterion scores are not required and will not be recorded.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 6. Overall Comments */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-2">
            Overall Evaluator Comments & Defense Observations
          </h2>
          <textarea
            disabled={isReadOnly}
            rows={3}
            value={generalComments}
            onChange={(e) => setGeneralComments(e.target.value)}
            placeholder="Enter academic feedback, defense notes, strengths, and areas for improvement..."
            className="w-full p-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 text-slate-800 placeholder-slate-400"
          />
        </section>

        {/* 7. Score Summary Card & Actions */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Official Score Computation</span>
              <div className="flex items-baseline gap-4 mt-2">
                <div>
                  <span className="text-xs text-slate-500 block">Raw Rubric Result</span>
                  <span className="text-2xl font-black text-slate-900">
                    {scoreSummary.rawRubricScore.toFixed(2)}
                  </span>
                  <span className="text-sm font-bold text-slate-400"> / {scoreSummary.rubricMax}</span>
                </div>

                <div className="h-8 w-px bg-slate-200 mx-2" />

                <div>
                  <span className="text-xs text-slate-500 block">Component Contribution</span>
                  <span className="text-2xl font-black text-blue-700">
                    {scoreSummary.normalizedContribution.toFixed(2)}
                  </span>
                  <span className="text-sm font-bold text-slate-400"> / {assignment.maximumContribution.toFixed(2)}</span>
                </div>
              </div>
              <p className="text-2xs text-slate-400 mt-2">
                Normalized formula: (Raw Score ÷ {scoreSummary.rubricMax}) × {assignment.maximumContribution} marks (HALF_UP rounding).
              </p>
            </div>

            {/* Action Buttons */}
            {!isReadOnly && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={savingDraft || submitting}
                  onClick={handleSaveDraft}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-sm transition shadow-2xs cursor-pointer"
                >
                  <Save className="w-4 h-4 text-slate-500" />
                  {savingDraft ? "Saving..." : "Save Draft"}
                </button>

                <button
                  type="button"
                  disabled={savingDraft || submitting}
                  onClick={() => setShowSubmitModal(true)}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm transition shadow-sm cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Submit Evaluation
                </button>
              </div>
            )}
          </div>
        </section>

      </main>

      {/* Confirmation Modal (Section 46) */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 text-blue-600 mb-4">
              <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-blue-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Submit Official Evaluation?</h3>
                <span className="text-xs text-slate-500">{assignment.projectCode} • {assignment.componentName}</span>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 mb-5 leading-relaxed">
              <strong className="font-semibold block mb-1">Important Academic Integrity Notice:</strong>
              You are submitting an official university evaluation. Once submitted, this evaluation becomes permanently locked and cannot be edited, rescinded, or overwritten.
            </div>

            <div className="bg-slate-50 rounded-xl p-4 space-y-2 text-xs text-slate-600 mb-6 border border-slate-100">
              <div className="flex justify-between">
                <span>Roster Students Assessed:</span>
                <strong className="font-semibold text-slate-900">{roster.length} students</strong>
              </div>
              <div className="flex justify-between">
                <span>Calculated Raw Rubric Score:</span>
                <strong className="font-semibold text-slate-900">{scoreSummary.rawRubricScore.toFixed(2)} / {scoreSummary.rubricMax}</strong>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-blue-700">
                <span>Final Component Contribution:</span>
                <span>{scoreSummary.normalizedContribution.toFixed(2)} / {assignment.maximumContribution.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-50 font-medium transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition shadow-xs"
              >
                {submitting ? "Submitting..." : "Confirm & Submit"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
