"use client";

import React, { useState, useEffect } from "react";
import { 
  Briefcase, BookOpen, Users, Award, FileText, 
  ArrowLeft, CheckCircle2, Clock, Calendar, ExternalLink,
  ShieldCheck, AlertCircle, UserCheck
} from "lucide-react";
import { useTenantBranding } from "@/components/branding/TenantBrandingProvider";

interface FacultyWorkspaceProps {
  access: {
    domain: string | null;
    institutionId: string | null;
    institutionName: string | null;
    userType?: string;
  };
  user: { id: string; email: string } | null;
}

export function FacultyAcademicWorkspace({ access, user }: FacultyWorkspaceProps) {
  const { branding } = useTenantBranding();
  const [activeTab, setActiveTab] = useState<"dashboard" | "supervision" | "reviews" | "evaluations">("dashboard");
  const [verificationStatus, setVerificationStatus] = useState<string>("verified");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function loadVerification() {
      if (!user?.id) return;
      try {
        setLoading(true);
        const res = await fetch(`/api/ams/internal/academic/faculty-verification?faculty_main_auth_id=${user.id}&faculty_email=${encodeURIComponent(user.email || "")}`);
        if (res.ok) {
          const data = await res.json();
          if (data.status) setVerificationStatus(data.status);
        }
      } catch (err) {
        console.error("Failed to load faculty verification:", err);
      } finally {
        setLoading(false);
      }
    }
    loadVerification();
  }, [user]);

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
                  {branding?.shortName || "Faculty"}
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
                <UserCheck className="w-3 h-3" /> Status: {verificationStatus.toUpperCase()}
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
            { id: "supervision", label: "Assigned Projects", icon: Users },
            { id: "reviews", label: "Progress Reviews", icon: Clock },
            { id: "evaluations", label: "Evaluation Sessions", icon: Award },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  isActive
                    ? "border-blue-600 text-blue-600"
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
            {/* Welcome Banner */}
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/80 rounded-2xl p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                    Faculty Academic Workspace
                  </h1>
                  <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                    Authorized academic workspace for project supervision, bi-weekly progress review logs,
                    student attendance reporting, and rubric-based evaluations.
                  </p>
                </div>
                <div className="flex items-center gap-2 px-3 py-1.5 bg-white border border-blue-200 rounded-xl shadow-2xs self-start sm:self-auto">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-bold text-slate-800">Faculty Verified</span>
                </div>
              </div>
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Supervision Capacity</span>
                  <div className="p-2 bg-blue-50 rounded-lg text-blue-600">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">Active</div>
                <p className="text-xs text-slate-500 mt-1">Managed per academic cycle limits</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Verification Status</span>
                  <div className="p-2 bg-emerald-50 rounded-lg text-emerald-600">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2 capitalize">{verificationStatus}</div>
                <p className="text-xs text-slate-500 mt-1">Institutional verification confirmed</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Workspace Mode</span>
                  <div className="p-2 bg-amber-50 rounded-lg text-amber-600">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">Light Only</div>
                <p className="text-xs text-slate-500 mt-1">Tenant academic aesthetic standard</p>
              </div>
            </div>

            {/* Supervised Projects Overview */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
              <h2 className="text-base font-bold text-slate-900 mb-2">Supervised Project Teams</h2>
              <p className="text-xs text-slate-500 mb-4">
                Active academic projects where you are assigned as the primary faculty supervisor.
              </p>
              <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center">
                <Users className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-slate-800">Assigned Project Roster</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Allocated project teams appear here once accepted. Use Progress Reviews tab to submit meeting notes and attendance.
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === "supervision" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
            <h2 className="text-lg font-bold text-slate-900 mb-2">Supervised Projects & Capacity</h2>
            <p className="text-xs text-slate-500 mb-6">
              Review and manage student allocations assigned to your supervision scope.
            </p>
            <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl">
              <Users className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">Supervision Allocation Scope</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                All team allocations and capacity boundaries are enforced strictly within {access.institutionName}.
              </p>
            </div>
          </div>
        )}

        {activeTab === "reviews" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
            <h2 className="text-lg font-bold text-slate-900 mb-2">Progress Reviews & Attendance Logging</h2>
            <p className="text-xs text-slate-500 mb-6">
              Submit bi-weekly progress reports, student attendance records, qualitative ratings, and next action items.
            </p>
            <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl">
              <Clock className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">Official Progress Review Logs</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Reports submitted here are stored in the authoritative AMS progress report registry and shared with academic administration.
              </p>
            </div>
          </div>
        )}

        {activeTab === "evaluations" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
            <h2 className="text-lg font-bold text-slate-900 mb-2">Evaluation Sessions & Rubrics</h2>
            <p className="text-xs text-slate-500 mb-6">
              Evaluation committees, panel schedules, and criteria scoring.
            </p>
            <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl">
              <Award className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-800">Evaluation Sessions</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Panels and published scoring rubrics for your department's active cycles will appear here when evaluation rounds begin.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
