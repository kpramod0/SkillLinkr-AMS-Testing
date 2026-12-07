"use client";

import React, { useState, useEffect } from "react";
import { 
  GraduationCap, BookOpen, Users, Award, FileText, 
  ArrowLeft, CheckCircle2, Clock, Calendar, ExternalLink,
  ShieldCheck, AlertCircle, Plus, Send, X, UserPlus, Check, Sparkles
} from "lucide-react";
import { useTenantBranding } from "@/components/branding/TenantBrandingProvider";

interface StudentWorkspaceProps {
  access: {
    domain: string | null;
    institutionId: string | null;
    institutionName: string | null;
    userType?: string;
  };
  user: { id: string; email: string } | null;
}

export function StudentAcademicWorkspace({ access, user }: StudentWorkspaceProps) {
  const { branding } = useTenantBranding();
  const [activeTab, setActiveTab] = useState<"dashboard" | "cycles" | "projects" | "progress" | "results">("dashboard");
  const [cycles, setCycles] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [teamsLoading, setTeamsLoading] = useState(false);

  // Team creation modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [teamForm, setTeamForm] = useState({
    cycle_id: "",
    team_name: "",
    project_title: "",
    problem_statement: "",
    proposed_solution: "",
    project_domain: "",
  });
  const [createError, setCreateError] = useState<string | null>(null);

  // Invitation state
  const [inviteeStudentId, setInviteeStudentId] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [submittingProposal, setSubmittingProposal] = useState(false);
  const [proposalMessage, setProposalMessage] = useState<string | null>(null);

  useEffect(() => {
    loadCycles();
    loadTeams();
  }, []);

  async function loadCycles() {
    try {
      setLoading(true);
      const res = await fetch("/api/ams/cycles");
      if (res.ok) {
        const data = await res.json();
        const activeCycles = data.cycles || [];
        setCycles(activeCycles);
        if (activeCycles.length > 0 && !teamForm.cycle_id) {
          setTeamForm(prev => ({ ...prev, cycle_id: activeCycles[0].id }));
        }
      }
    } catch (err) {
      console.error("Failed to load cycles:", err);
    } finally {
      setLoading(false);
    }
  }

  async function loadTeams() {
    try {
      setTeamsLoading(true);
      const res = await fetch("/api/ams/academic-teams");
      if (res.ok) {
        const data = await res.json();
        // If teams have IDs, fetch detailed breakdown with members
        const rawTeams = data.teams || [];
        const enriched = await Promise.all(
          rawTeams.map(async (t: any) => {
            try {
              const detailRes = await fetch(`/api/ams/academic-teams?team_id=${t.id}`);
              if (detailRes.ok) {
                const detail = await detailRes.json();
                return { ...detail.team, members: detail.members, invitations: detail.invitations };
              }
            } catch {}
            return t;
          })
        );
        setTeams(enriched);
      }
    } catch (err) {
      console.error("Failed to load academic teams:", err);
    } finally {
      setTeamsLoading(false);
    }
  }

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    setCreatingTeam(true);
    setCreateError(null);

    try {
      const res = await fetch("/api/ams/academic-teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(teamForm),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to create academic team");
      }

      setShowCreateModal(false);
      setTeamForm({
        cycle_id: cycles[0]?.id || "",
        team_name: "",
        project_title: "",
        problem_statement: "",
        proposed_solution: "",
        project_domain: "",
      });
      await loadTeams();
    } catch (err: any) {
      setCreateError(err.message || "Failed to create academic team");
    } finally {
      setCreatingTeam(false);
    }
  }

  async function handleInviteTeammate(teamId: string) {
    if (!inviteeStudentId.trim()) return;
    setInviting(true);
    setInviteError(null);

    try {
      const res = await fetch("/api/ams/academic-teams/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          team_id: teamId,
          invited_student_id: inviteeStudentId.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to send invitation");
      }

      setInviteeStudentId("");
      await loadTeams();
    } catch (err: any) {
      setInviteError(err.message || "Failed to send invitation");
    } finally {
      setInviting(false);
    }
  }

  async function handleSubmitTeamProposal(teamId: string) {
    setSubmittingProposal(true);
    setProposalMessage(null);

    try {
      const res = await fetch("/api/ams/academic-teams/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ team_id: teamId }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to submit proposal");
      }

      setProposalMessage("Team proposal successfully submitted for supervisor allocation!");
      await loadTeams();
    } catch (err: any) {
      setProposalMessage(err.message || "Failed to submit proposal");
    } finally {
      setSubmittingProposal(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 font-sans">
      {/* Top University Academic Navigation Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img 
              src={branding?.logoUrl || "/skilllinkr-logo.png"} 
              alt="University Logo" 
              className="w-10 h-10 rounded-xl shadow-xs object-contain border border-slate-200 bg-white p-1 shrink-0" 
              onError={(e) => {
                (e.target as HTMLImageElement).src = "/skilllinkr-logo.png";
              }}
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base text-slate-900">
                  {branding?.displayName || access.institutionName || "University Academic Workspace"}
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
                  {branding?.shortName || "Student"}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {branding?.workspaceTitle || "Academic Workspace"} • {branding?.shortName || access.domain || "kiit"}.skilllinkr.com
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:block text-right">
              <div className="text-xs font-semibold text-slate-800">{user?.email}</div>
              <div className="text-[11px] text-emerald-600 font-medium flex items-center gap-1 justify-end">
                <CheckCircle2 className="w-3 h-3" /> SSO Active
              </div>
            </div>
            <a
              href="http://localhost:3000/main/academic"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-colors shadow-2xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Return to SkillLinkr
            </a>
          </div>
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex gap-6 overflow-x-auto">
          {[
            { id: "dashboard", label: "Dashboard", icon: BookOpen },
            { id: "cycles", label: "Eligible Cycles", icon: Calendar },
            { id: "projects", label: "Academic Teams", icon: Users },
            { id: "progress", label: "Progress & Reviews", icon: Clock },
            { id: "results", label: "Published Results", icon: Award },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  isActive
                    ? "border-amber-600 text-amber-600"
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Workspace Body */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === "dashboard" && (
          <div className="space-y-6">
            {/* Welcome Hero Banner */}
            <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-2xl p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                    Welcome to your Academic Workspace
                  </h1>
                  <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                    Seamlessly connected from SkillLinkr. Manage your institutional cycle eligibility,
                    academic team roster, supervisor coordination, and evaluation results.
                  </p>
                </div>
                <div className="flex items-center gap-2 px-3 py-1.5 bg-white border border-amber-200 rounded-xl shadow-2xs self-start sm:self-auto">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-bold text-slate-800">Tenant Identity Verified</span>
                </div>
              </div>
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Eligible Cycles</span>
                  <div className="p-2 bg-amber-50 rounded-lg text-amber-600">
                    <Calendar className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">{cycles.length}</div>
                <p className="text-xs text-slate-500 mt-1">Institutional academic terms</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Academic Teams</span>
                  <div className="p-2 bg-blue-50 rounded-lg text-blue-600">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">{teams.length}</div>
                <p className="text-xs text-slate-500 mt-1">Active tenant team registrations</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Workspace Mode</span>
                  <div className="p-2 bg-emerald-50 rounded-lg text-emerald-600">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">Light Only</div>
                <p className="text-xs text-slate-500 mt-1">Tenant academic aesthetic standard</p>
              </div>
            </div>

            {/* Active Cycles Listing */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900">Your Institutional Academic Cycles</h2>
                <button
                  onClick={() => setActiveTab("cycles")}
                  className="text-xs font-semibold text-amber-600 hover:text-amber-700 inline-flex items-center gap-1"
                >
                  View Details <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              {loading ? (
                <div className="py-8 text-center text-sm text-slate-500">Loading cycles...</div>
              ) : cycles.length === 0 ? (
                <div className="py-8 text-center">
                  <AlertCircle className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">No active academic cycles found</p>
                  <p className="text-xs text-slate-500 mt-0.5">Please check back when registration opens.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {cycles.slice(0, 4).map((c: any) => (
                    <div key={c.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="font-semibold text-sm text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500">
                          {c.academic_module || "Project Module"} • {c.academic_period || "Current Term"}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {c.status || "active"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "cycles" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
            <h2 className="text-lg font-bold text-slate-900 mb-2">Eligible Academic Cycles</h2>
            <p className="text-xs text-slate-500 mb-6">
              All academic terms authorized by your institution ({access.institutionName}) for project allocations.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {cycles.map((c: any) => (
                <div key={c.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50/50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-sm text-slate-900">{c.name}</span>
                    <span className="px-2 py-0.5 text-xs font-semibold uppercase rounded-md bg-emerald-100 text-emerald-800">
                      {c.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">ID: <code className="text-[11px] font-mono text-slate-700">{c.id}</code></p>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-200/60">
                    <span>Institution: {access.domain?.toUpperCase() || "KIIT"}</span>
                    <span>Student Status: Eligible</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* =========================================================================
                            TAB: ACADEMIC TEAMS & PROJECTS (PHASE 6)
        ========================================================================= */}
        {activeTab === "projects" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Academic Project Teams</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Form your academic project team, invite eligible classmates, and submit proposals for faculty supervisor allocation.
                </p>
              </div>

              <button
                onClick={() => {
                  setCreateError(null);
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold transition-colors shadow-2xs shrink-0 self-start sm:self-auto"
              >
                <Plus className="w-4 h-4" /> Create Academic Team
              </button>
            </div>

            {proposalMessage && (
              <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-800 flex items-center justify-between">
                <span>{proposalMessage}</span>
                <button onClick={() => setProposalMessage(null)} className="font-semibold underline">Dismiss</button>
              </div>
            )}

            {teamsLoading ? (
              <div className="py-12 text-center text-sm text-slate-500 bg-white border border-slate-200 rounded-2xl">
                Loading academic teams...
              </div>
            ) : teams.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h3 className="text-sm font-bold text-slate-800">No Academic Teams Formed</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  You are not currently part of an academic team for this term. Click "Create Academic Team" above to begin team formation.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {teams.map((t: any) => (
                  <div key={t.id} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-6">
                    {/* Team Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <h3 className="text-base font-bold text-slate-900">{t.team_name}</h3>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            t.status === "ACTIVE" || t.status === "ALLOCATED"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : t.status === "SUBMITTED" || t.status === "SUPERVISOR_PENDING"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}>
                            {t.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Project: {t.project_title || "Untitled Academic Project"} • Domain: {t.project_domain || "General Engineering"}
                        </p>
                      </div>

                      {t.status === "FORMING" && (
                        <button
                          onClick={() => handleSubmitTeamProposal(t.id)}
                          disabled={submittingProposal}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-colors shadow-2xs shrink-0"
                        >
                          {submittingProposal ? "Submitting..." : "Submit Proposal for Supervisor Allocation"}
                        </button>
                      )}
                    </div>

                    {/* Proposal Details */}
                    {(t.problem_statement || t.proposed_solution) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-xl border border-slate-200/60 text-xs">
                        {t.problem_statement && (
                          <div>
                            <span className="font-bold text-slate-700 block mb-1">Problem Statement:</span>
                            <p className="text-slate-600 leading-relaxed">{t.problem_statement}</p>
                          </div>
                        )}
                        {t.proposed_solution && (
                          <div>
                            <span className="font-bold text-slate-700 block mb-1">Proposed Methodology:</span>
                            <p className="text-slate-600 leading-relaxed">{t.proposed_solution}</p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Team Members List */}
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">
                        Team Roster ({t.members?.length || 1} members)
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {(t.members || []).map((m: any) => (
                          <div key={m.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                            <div>
                              <p className="font-bold text-slate-900">{m.student?.verified_email || m.student_id}</p>
                              <p className="text-[11px] text-slate-500">Joined: {new Date(m.joined_at).toLocaleDateString()}</p>
                            </div>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              m.role === "LEADER" ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-700"
                            }`}>
                              {m.role}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Leader Controls: Invite Teammates */}
                    {t.status === "FORMING" && (
                      <div className="pt-2 border-t border-slate-100 space-y-3">
                        <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <UserPlus className="w-4 h-4 text-amber-600" /> Invite Eligible Teammate
                        </h4>
                        <div className="flex gap-2 max-w-md">
                          <input
                            type="text"
                            placeholder="Student ID (external_user_id)"
                            value={inviteeStudentId}
                            onChange={(e) => setInviteeStudentId(e.target.value)}
                            className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-amber-600"
                          />
                          <button
                            onClick={() => handleInviteTeammate(t.id)}
                            disabled={inviting || !inviteeStudentId.trim()}
                            className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
                          >
                            {inviting ? "Sending..." : "Send Invite"}
                          </button>
                        </div>
                        {inviteError && (
                          <p className="text-xs text-red-600">{inviteError}</p>
                        )}

                        {/* Pending Invitations */}
                        {t.invitations && t.invitations.length > 0 && (
                          <div className="pt-2">
                            <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                              Invitations History:
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {t.invitations.map((inv: any) => (
                                <span key={inv.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-lg text-[11px]">
                                  <span>{inv.invited_student?.verified_email || inv.invited_student_id}</span>
                                  <span className={`font-bold text-[10px] ${
                                    inv.status === 'ACCEPTED' ? 'text-emerald-600' : inv.status === 'REJECTED' ? 'text-red-500' : 'text-amber-600'
                                  }`}>
                                    ({inv.status})
                                  </span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "progress" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
            <h2 className="text-lg font-bold text-slate-900 mb-2">Progress Reviews & Milestones</h2>
            <p className="text-xs text-slate-500 mb-6">
              Track supervisor review submissions, meeting attendance logs, and feedback notes.
            </p>
            <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center">
              <Clock className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">Supervisor Reviews</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Official review reports submitted by your faculty supervisor will appear here with attendance logs and action items.
              </p>
            </div>
          </div>
        )}

        {activeTab === "results" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
            <h2 className="text-lg font-bold text-slate-900 mb-2">Published Evaluation Results</h2>
            <p className="text-xs text-slate-500 mb-6">
              Rubric scoring and examination committee evaluations published by academic administration.
            </p>
            <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center">
              <Award className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">Evaluation Results Portal</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                When panel evaluations are finalized by your institution, marks breakdown and rubric outcomes will be published here.
              </p>
            </div>
          </div>
        )}
      </main>

      {/* =========================================================================
                          MODAL: CREATE ACADEMIC TEAM (PHASE 6)
      ========================================================================= */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h3 className="font-bold text-base text-slate-900">Create Academic Project Team</h3>
                <p className="text-xs text-slate-500">Official tenant registration for course project allocations.</p>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateTeam} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Academic Cycle *
                </label>
                <select
                  value={teamForm.cycle_id}
                  onChange={(e) => setTeamForm({ ...teamForm, cycle_id: e.target.value })}
                  required
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-slate-900 font-medium focus:outline-none focus:border-amber-600"
                >
                  <option value="">-- Select Eligible Cycle --</option>
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.academic_module || "Standard Module"})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Team Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. AI Vision Labs Group 4"
                  value={teamForm.team_name}
                  onChange={(e) => setTeamForm({ ...teamForm, team_name: e.target.value })}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-slate-900 font-medium focus:outline-none focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Project Title (Proposal)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Real-time Autonomous Navigation using LiDAR"
                  value={teamForm.project_title}
                  onChange={(e) => setTeamForm({ ...teamForm, project_title: e.target.value })}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-slate-900 font-medium focus:outline-none focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Project Domain
                </label>
                <input
                  type="text"
                  placeholder="e.g. Robotics & Machine Learning"
                  value={teamForm.project_domain}
                  onChange={(e) => setTeamForm({ ...teamForm, project_domain: e.target.value })}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-slate-900 font-medium focus:outline-none focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Problem Statement
                </label>
                <textarea
                  rows={2}
                  placeholder="Briefly describe the engineering challenge..."
                  value={teamForm.problem_statement}
                  onChange={(e) => setTeamForm({ ...teamForm, problem_statement: e.target.value })}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-slate-900 font-medium focus:outline-none focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Proposed Solution & Methodology
                </label>
                <textarea
                  rows={2}
                  placeholder="Briefly outline your proposed technical approach..."
                  value={teamForm.proposed_solution}
                  onChange={(e) => setTeamForm({ ...teamForm, proposed_solution: e.target.value })}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-slate-900 font-medium focus:outline-none focus:border-amber-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingTeam}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-medium shadow-2xs transition-colors"
                >
                  {creatingTeam ? "Creating..." : "Confirm & Form Team"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
