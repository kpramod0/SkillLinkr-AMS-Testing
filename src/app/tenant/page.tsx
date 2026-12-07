"use client";

import React, { useState, useEffect } from "react";
import { 
  ShieldCheck, Users, BookOpen, FileSpreadsheet, CheckCircle, 
  Download, Mail, AlertCircle, Clock, Layers, Award,
  Building2, UserCog, Briefcase, History, Search, Plus,
  Target, AlertTriangle, ArrowRight, Shield, AlertOctagon
} from "lucide-react";
import { TenantAmsShell, TenantTab } from "@/components/ams/TenantAmsShell";
import { StudentsFacultyManager } from "@/components/ams/StudentsFacultyManager";
import { FacultyExpertiseManager } from "@/components/ams/FacultyExpertiseManager";
import { AcademicUsersManager } from "@/components/ams/AcademicUsersManager";
import { FacultyCapacityManager } from "@/components/ams/FacultyCapacityManager";
import { EvaluationsPublicationManager } from "@/components/ams/EvaluationsPublicationManager";
import { AmsEvaluationSchemesManager } from "@/components/ams/AmsEvaluationSchemesManager";
import { AmsProjectsManager } from "@/components/ams/AmsProjectsManager";
import { AmsSharedReportsManager } from "@/components/ams/AmsSharedReportsManager";
import { AmsExportsManager } from "@/components/ams/AmsExportsManager";
import { EvaluatorsManager } from "@/components/ams/EvaluatorsManager";
import { EvaluationPoliciesManager } from "@/components/ams/EvaluationPoliciesManager";
import { EvaluatorAssignmentsManager } from "@/components/ams/EvaluatorAssignmentsManager";
import { EvaluationResultsManager } from "@/components/ams/EvaluationResultsManager";
import { EvaluationModerationAndFinalizationManager } from "@/components/ams/EvaluationModerationAndFinalizationManager";
import { EvaluationPanelsAndScheduleManager } from "@/components/ams/EvaluationPanelsAndScheduleManager";
import { ObeOutcomeAndAttainmentManager } from "@/components/ams/ObeOutcomeAndAttainmentManager";
import { InstitutionalComplianceAndPoliciesManager } from "@/components/ams/InstitutionalComplianceAndPoliciesManager";
import { CustomNotificationCenter } from "@/components/ams/CustomNotificationCenter";
import { StudentAcademicWorkspace } from "@/components/academic/StudentAcademicWorkspace";
import { FacultyAcademicWorkspace } from "@/components/academic/FacultyAcademicWorkspace";
import { TenantBrandingProvider } from "@/components/branding/TenantBrandingProvider";
import { TenantBrandingManager } from "@/components/branding/TenantBrandingManager";
import { UsersAndAccessManager } from "@/components/ams/UsersAndAccessManager";
import Link from "next/link";

export default function TenantAmsPage() {
  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState<{
    isSuperAdmin: boolean;
    isAdmin: boolean;
    isStudent?: boolean;
    isFaculty?: boolean;
    userType?: string;
    isInstitutionAdmin?: boolean;
    isSuperAcademicAdmin?: boolean;
    isBranchAdmin?: boolean;
    branchScopeProgramId?: string | null;
    allowedModules?: string[] | null;
    userVisibilityMode?: string | null;
    domain: string | null;
    institutionId: string | null;
    institutionName: string | null;
    name?: string | null;
    status: string;
  } | null>(null);
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [activeTab, setActiveTab] = useState<TenantTab>("dashboard");
  const [schemesSubTab, setSchemesSubTab] = useState<"definition" | "publication">("definition");

  // Operational State
  const [adminMetrics, setAdminMetrics] = useState<{ eligibleStudents: number; allocatedProjects: number; activeCycles: number } | null>(null);
  const [academicCycles, setAcademicCycles] = useState<any[]>([]);
  const [isLoadingCycles, setIsLoadingCycles] = useState(false);
  const [showCycleModal, setShowCycleModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferCycle, setTransferCycle] = useState<any>(null);
  const [transferNewOwnerId, setTransferNewOwnerId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [eligibleAdmins, setEligibleAdmins] = useState<any[]>([]);

  // Cycle Create/Edit Form
  const [cycleForm, setCycleForm] = useState({ 
    name: "", academic_module: "", academic_period: "", start_date: "", end_date: "", status: "active" 
  });
  const [editingCycle, setEditingCycle] = useState<any | null>(null);

  // Roster Requests
  const [rosterRequests, setRosterRequests] = useState<any[]>([]);
  const [rosterSearch, setRosterSearch] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Tenant Status & Deactivation State
  const [tenantInfo, setTenantInfo] = useState<{
    status?: string;
    academic_projects_enabled?: boolean;
  } | null>(null);
  const [errorState, setErrorState] = useState<{ title: string; message: string; code?: string } | null>(null);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    let tab = urlParams.get("tab") as TenantTab;
    if (tab === ("custom-domains" as any)) {
      tab = "branding";
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", "?tab=branding");
      }
    }
    if (tab) setActiveTab(tab);

    fetchTenantAccess();
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && !loading) {
      if (activeTab !== "dashboard") {
        window.history.replaceState(null, "", `?tab=${activeTab}`);
      } else {
        window.history.replaceState(null, "", window.location.pathname);
      }
      if (activeTab === "roster") {
        fetchRosterRequests();
      }
    }
  }, [activeTab]);

  const fetchTenantAccess = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/ams/auth/check");
      const data = await res.json();

      if (res.ok && data.access) {
        if (data.access.status === 'pending_onboarding') {
          window.location.href = '/ams/onboarding';
          return;
        }

        setAccess(data.access);
        setUser(data.user);

        // Fetch tenant-scoped operational data
        fetchAcademicCycles();
        fetchAdminMetrics();
        fetchRosterRequests();
      } else {
        if (data?.mustResetPassword) {
          window.location.href = `/ams/password-setup?email=${encodeURIComponent(data.user?.email || '')}`;
          return;
        }
        if (data?.code === 'TENANT_NOT_FOUND' || res.status === 404) {
          setErrorState({
            title: "Tenant Workspace Not Found",
            message: data?.error || "No university academic workspace is registered for this address.",
            code: "TENANT_NOT_FOUND"
          });
          setAccess(null);
          return;
        }
        if (data?.code === 'TENANT_HOSTNAME_DISABLED') {
          setErrorState({
            title: "Workspace Address Disabled",
            message: data?.error || "This university workspace address is currently disabled.",
            code: "TENANT_HOSTNAME_DISABLED"
          });
          setAccess(null);
          return;
        }
        if (data?.code === 'TENANT_SUSPENDED') {
          setErrorState({
            title: "Workspace Suspended",
            message: data?.error || "This university workspace has been temporarily suspended.",
            code: "TENANT_SUSPENDED"
          });
          setAccess(null);
          return;
        }
        if (data?.code === 'TENANT_INACTIVE') {
          setErrorState({
            title: "Workspace Unavailable",
            message: data?.error || "This university workspace is currently inactive.",
            code: "TENANT_INACTIVE"
          });
          setAccess(null);
          return;
        }
        if (data?.code === 'CROSS_TENANT_ACCESS_DENIED') {
          setErrorState({
            title: "Cross-Tenant Access Denied",
            message: data?.error || "Your account belongs to a different university and cannot access this workspace.",
            code: "CROSS_TENANT_ACCESS_DENIED"
          });
          setAccess(null);
          return;
        }
        if (res.status === 401) {
          window.location.href = '/ams/login';
          return;
        }
        setAccess(null);
      }
    } catch (err) {
      setAccess(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchAcademicCycles = async () => {
    setIsLoadingCycles(true);
    try {
      const res = await fetch("/api/ams/cycles");
      if (res.ok) {
        const data = await res.json();
        setAcademicCycles(data.cycles || []);
      }
    } catch (err) {
      console.error("Cycles load error:", err);
    } finally {
      setIsLoadingCycles(false);
    }
  };

  const fetchAdminMetrics = async () => {
    try {
      const res = await fetch("/api/ams/admin/dashboard-metrics");
      if (res.ok) {
        const data = await res.json();
        setAdminMetrics(data);
      }
    } catch (e) {
      console.error("Metrics load error:", e);
    }
  };

  const fetchRosterRequests = async () => {
    try {
      const email = user?.email || (typeof window !== 'undefined' ? localStorage.getItem('ams_user_email') || localStorage.getItem('auth_email') : '') || 'admin@kiit.ac.in';
      const res = await fetch("/api/ams/roster-changes", {
        credentials: "include",
        headers: { "x-user-email": email }
      });
      if (res.ok) {
        const data = await res.json();
        setRosterRequests(data.requests || []);
      }
    } catch (e) {
      console.error("Roster requests load error:", e);
    }
  };

  const [reviewingRosterId, setReviewingRosterId] = useState<string | null>(null);

  const handleReviewRosterRequest = async (requestId: string, action: 'approved' | 'rejected') => {
    const targetReq = rosterRequests.find((r: any) => r.id === requestId);
    if (action === 'approved' && targetReq && (targetReq.change_type === 'add' || targetReq.change_type === 'replace')) {
      if (targetReq.student_consent_status !== 'accepted') {
        alert("The student must accept the invitation before admin approval can be granted.");
        return;
      }
    }

    const reasonPrompt = action === 'rejected' ? prompt("Please enter a reason for rejecting this request:") : null;
    if (action === 'rejected' && reasonPrompt === null) return;

    setReviewingRosterId(requestId);
    try {
      const email = user?.email || 'admin@kiit.ac.in';
      const res = await fetch("/api/ams/roster-changes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-email": email
        },
        credentials: "include",
        body: JSON.stringify({
          requestId,
          status: action,
          reviewNote: reasonPrompt || (action === 'approved' ? 'Approved by Academic Admin' : 'Rejected')
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Failed to update roster change request");
      } else {
        alert(`Roster request ${action} successfully!`);
        await fetchRosterRequests();
        await fetchAdminMetrics();
      }
    } catch (err: any) {
      alert(err.message || "Failed to process request");
    } finally {
      setReviewingRosterId(null);
    }
  };

  const handleOpenTransferModal = async (cycle: any) => {
    setTransferCycle(cycle);
    setTransferReason("");
    setTransferError(null);
    setTransferNewOwnerId("");
    setShowTransferModal(true);

    try {
      const res = await fetch("/api/ams/super/admins");
      if (res.ok) {
        const data = await res.json();
        setEligibleAdmins((data.admins || []).filter((a: any) => a.status === 'ACTIVE' && a.id !== cycle.owner_admin_id));
      }
    } catch (e) {}
  };

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferCycle || !transferNewOwnerId || !transferReason.trim()) {
      setTransferError("Please select a new owner and provide a transfer reason");
      return;
    }

    setTransferSubmitting(true);
    setTransferError(null);
    try {
      const res = await fetch("/api/ams/cycles/transfer-ownership", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycle_id: transferCycle.id,
          new_owner_assignment_id: transferNewOwnerId,
          reason: transferReason.trim()
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to transfer cycle ownership");
      }

      setShowTransferModal(false);
      fetchAcademicCycles();
      setMessage({ type: "success", text: "Cycle ownership transferred successfully." });
    } catch (err: any) {
      setTransferError(err.message || "Failed to transfer cycle ownership");
    } finally {
      setTransferSubmitting(false);
    }
  };

  const handleSaveCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const method = editingCycle ? "PATCH" : "POST";
      const payload = editingCycle ? { id: editingCycle.id, ...cycleForm } : cycleForm;
      const res = await fetch("/api/ams/cycles", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save cycle");
      setShowCycleModal(false);
      setEditingCycle(null);
      fetchAcademicCycles();
      setMessage({ type: "success", text: "Academic cycle saved successfully." });
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
  };

  const handleDeleteCycle = async (id: string) => {
    if (!confirm("Are you sure you want to delete this academic cycle?")) return;
    try {
      const res = await fetch(`/api/ams/cycles?id=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete cycle");
      fetchAcademicCycles();
      setMessage({ type: "success", text: "Academic cycle deleted successfully." });
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
  };

  const handleToggleCycleStatus = async (id: string, newStatus: string) => {
    try {
      const res = await fetch("/api/ams/cycles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: newStatus })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update cycle status");
      fetchAcademicCycles();
      setMessage({ type: "success", text: `Academic cycle status updated to ${newStatus}.` });
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F0F0F3] flex items-center justify-center p-4">
        <div className="bg-[#ffffff] border border-[#e4e4e8] p-6 rounded-2xl shadow-sm text-center max-w-sm w-full">
          <div className="w-8 h-8 border-2 border-[#10b981] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-semibold text-[#1a1a2e]">Authenticating Tenant Portal...</p>
        </div>
      </div>
    );
  }

  if (errorState) {
    return (
      <div className="min-h-screen bg-[#f8fafc] text-[#0f172a] flex items-center justify-center p-4">
        <div className="bg-[#ffffff] border border-[#e2e8f0] p-8 rounded-2xl shadow-sm text-center max-w-md w-full">
          <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4 border border-amber-200">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-[#0f172a] mb-2">{errorState.title}</h2>
          <p className="text-sm text-[#64748b] leading-relaxed mb-6">
            {errorState.message}
          </p>
          <a 
            href="http://localhost:3000/main/academic" 
            className="w-full inline-flex items-center justify-center px-4 py-2.5 bg-[#d97706] hover:bg-[#b45309] text-white font-medium text-sm rounded-xl transition-colors shadow-sm"
          >
            Return to SkillLinkr
          </a>
        </div>
      </div>
    );
  }

  if (!access) {
    return (
      <div className="min-h-screen bg-[#F0F0F3] flex items-center justify-center p-4">
        <div className="bg-[#ffffff] border border-red-200 p-8 rounded-2xl shadow-sm text-center max-w-md w-full">
          <div className="w-12 h-12 bg-red-50 text-red-600 rounded-xl flex items-center justify-center mx-auto mb-4 border border-red-200">
            <Shield className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-[#1a1a2e] mb-2">Tenant Access Denied</h2>
          <p className="text-sm text-[#6b6b80] mb-6">
            You do not hold an active administrative or academic role in this university tenant.
          </p>
          <Link 
            href="/ams/login" 
            className="w-full inline-flex items-center justify-center px-4 py-2.5 bg-[#10b981] hover:bg-emerald-600 text-white font-medium text-sm rounded-xl transition-colors shadow-sm"
          >
            Return to Login
          </Link>
        </div>
      </div>
    );
  }

  // Role-Aware Routing: Student & Faculty profiles belong in Main SkillLinkr
  if (access.isStudent || access.userType === "student" || access.isFaculty || access.userType === "faculty") {
    return (
      <div className="min-h-screen bg-[#F0F0F3] flex items-center justify-center p-4">
        <div className="bg-[#ffffff] border border-[#e4e4e8] p-8 rounded-2xl shadow-sm text-center max-w-md w-full">
          <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mx-auto mb-4 border border-indigo-200">
            <Building2 className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-[#1a1a2e] mb-2">Academic Administrator Workspace</h2>
          <p className="text-sm text-[#6b6b80] mb-6">
            This university workspace is reserved exclusively for Institution and Branch Administrators. Student and faculty profiles, teams, and academic capstone collaboration are hosted on Main SkillLinkr.
          </p>
          <a 
            href={process.env.NEXT_PUBLIC_MAIN_APP_URL || "https://skilllinkr.com"} 
            className="w-full inline-flex items-center justify-center px-4 py-2.5 bg-[#10b981] hover:bg-emerald-600 text-white font-medium text-sm rounded-xl transition-colors shadow-sm"
          >
            Go to Main SkillLinkr Platform
          </a>
        </div>
      </div>
    );
  }

  // Admin and Super Admin check
  if (!access.isAdmin && !access.isSuperAdmin) {
    return (
      <div className="min-h-screen bg-[#F0F0F3] flex items-center justify-center p-4">
        <div className="bg-[#ffffff] border border-red-200 p-8 rounded-2xl shadow-sm text-center max-w-md w-full">
          <div className="w-12 h-12 bg-red-50 text-red-600 rounded-xl flex items-center justify-center mx-auto mb-4 border border-red-200">
            <Shield className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-[#1a1a2e] mb-2">Administrative Privileges Required</h2>
          <p className="text-sm text-[#6b6b80] mb-6">
            This workspace area is reserved for institutional academic administrators.
          </p>
          <Link 
            href="/ams/login" 
            className="w-full inline-flex items-center justify-center px-4 py-2.5 bg-[#10b981] hover:bg-emerald-600 text-white font-medium text-sm rounded-xl transition-colors shadow-sm"
          >
            Return to Login
          </Link>
        </div>
      </div>
    );
  }

  const isInstAdmin = access.isInstitutionAdmin || access.isSuperAcademicAdmin;
  const isGlobalSuper = access.isSuperAdmin;

  return (
    <TenantBrandingProvider>
      <TenantAmsShell 
        access={access} 
        user={user} 
        activeTab={activeTab} 
        setActiveTab={setActiveTab}
      >
      <div className="space-y-6 animate-in fade-in duration-300">
        {/* Global Super Admin Diagnostic Notice */}
        {isGlobalSuper && (
          <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 flex items-start gap-3">
            <Shield className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
            <div className="text-xs text-indigo-900 leading-relaxed">
              <span className="font-bold">Global Super Admin Diagnostic Mode: </span>
              You are inspecting this tenant portal with Global Super Admin authority. In accordance with Phase 2.1 hardening, cycle mutations, scheme creation, and roster changes are read-only. Platform management is conducted in the{" "}
              <Link href="/control-plane" className="font-bold underline text-indigo-700 hover:text-indigo-900">
                Control Plane
              </Link>.
            </div>
          </div>
        )}

        {/* Tenant Suspended Banner (Section 22: Deactivation Behavior) */}
        {access.status === 'SUSPENDED' && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex items-start gap-3">
            <AlertOctagon className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 leading-relaxed">
              <span className="font-bold">Notice: University Academic Operations Suspended: </span>
              This university tenant is currently set to SUSPENDED by platform administration. Academic cycle mutations and student operations are paused in a non-destructive read-only state.
            </div>
          </div>
        )}

        {/* System Message */}
        {message && (
          <div className={`p-4 rounded-xl border flex items-center justify-between text-xs ${
            message.type === "success" 
              ? "bg-emerald-50 border-emerald-200 text-emerald-800" 
              : "bg-red-50 border-red-200 text-red-800"
          }`}>
            <span>{message.text}</span>
            <button onClick={() => setMessage(null)} className="font-semibold underline">Dismiss</button>
          </div>
        )}

        {/* =========================================================================
                                    TAB: DASHBOARD 
        ========================================================================= */}
        {activeTab === "dashboard" && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">
                {access.institutionName || "University"} Dashboard
              </h1>
              <p className="text-sm text-[#6b6b80] mt-0.5">
                {isInstAdmin 
                  ? "Executive oversight of university academic cycles, delegated administrators, and project allocations."
                  : "Academic operations, cycle status, and student/faculty project allocations."}
              </p>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-[#ffffff] border border-[#e4e4e8] p-5 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Eligible Students</span>
                  <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg"><Users className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{adminMetrics?.eligibleStudents ?? "--"}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-1">Active verified roster</p>
              </div>

              <div className="bg-[#ffffff] border border-[#e4e4e8] p-5 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Allocated Projects</span>
                  <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><Briefcase className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{adminMetrics?.allocatedProjects ?? "--"}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-1">Confirmed team allocations</p>
              </div>

              <div className="bg-[#ffffff] border border-[#e4e4e8] p-5 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">
                    {isInstAdmin ? "All University Cycles" : "My Active Cycles"}
                  </span>
                  <div className="p-2 bg-amber-50 text-amber-600 rounded-lg"><BookOpen className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{academicCycles.length}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-1">
                  {isInstAdmin ? "University-wide cycles" : "Owned cycles"}
                </p>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm">
              <h3 className="font-bold text-[#1a1a2e] mb-4">Academic Quick Actions</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button 
                  onClick={() => setActiveTab("cycles")} 
                  className="flex items-center gap-3 p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                >
                  <div className="p-2 bg-white rounded-lg shadow-sm text-[#10b981]"><BookOpen className="w-4 h-4" /></div>
                  <div>
                    <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">
                      {isInstAdmin ? "View All Cycles" : "Manage My Cycles"}
                    </p>
                    <p className="text-xs text-[#6b6b80]">
                      {isInstAdmin ? "Oversight & transfer" : "Cycle milestones & dates"}
                    </p>
                  </div>
                </button>

                <button 
                  onClick={() => setActiveTab("students-faculty")} 
                  className="flex items-center gap-3 p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                >
                  <div className="p-2 bg-white rounded-lg shadow-sm text-indigo-600"><Users className="w-4 h-4" /></div>
                  <div>
                    <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Students & Faculty</p>
                    <p className="text-xs text-[#6b6b80]">Directory & roster status</p>
                  </div>
                </button>

                {isInstAdmin ? (
                  <button 
                    onClick={() => setActiveTab("admins")} 
                    className="flex items-center gap-3 p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                  >
                    <div className="p-2 bg-white rounded-lg shadow-sm text-purple-600"><UserCog className="w-4 h-4" /></div>
                    <div>
                      <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Admin Management</p>
                      <p className="text-xs text-[#6b6b80]">Delegated academic roles</p>
                    </div>
                  </button>
                ) : (
                  <button 
                    onClick={() => setActiveTab("schemes")} 
                    className="flex items-center gap-3 p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                  >
                    <div className="p-2 bg-white rounded-lg shadow-sm text-amber-600"><Award className="w-4 h-4" /></div>
                    <div>
                      <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Evaluation Schemes</p>
                      <p className="text-xs text-[#6b6b80]">Rubrics & scoring criteria</p>
                    </div>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
                                    TAB: ACADEMIC CYCLES 
        ========================================================================= */}
        {activeTab === "cycles" && (
          <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-[#1a1a2e]">Academic Cycles</h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  {isInstAdmin 
                    ? "University-wide cycle oversight. Read-only view of all institutional cycles with ownership transfer authority."
                    : "Academic cycles owned and managed by your administrative account."}
                </p>
              </div>

              {/* Allow Cycle Creation for Institution Admin and Academic Admin (Global Super is read-only diagnostic) */}
              {!isGlobalSuper && (
                <button
                  onClick={() => {
                    setEditingCycle(null);
                    setCycleForm({ name: "", academic_module: "", academic_period: "", start_date: "", end_date: "", status: "active" });
                    setShowCycleModal(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#10b981] hover:bg-emerald-600 text-white rounded-xl text-sm font-medium transition-colors shadow-sm shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Create Cycle
                </button>
              )}
            </div>

            {/* Cycles Table */}
            <div className="overflow-x-auto border border-[#e4e4e8] rounded-xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7f7f9] text-xs font-bold text-[#6b6b80] uppercase tracking-wider border-b border-[#e4e4e8]">
                  <tr>
                    <th className="p-3.5">Cycle Name</th>
                    <th className="p-3.5">Module & Period</th>
                    <th className="p-3.5">Owner Administrator</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e8]">
                  {academicCycles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-xs text-[#6b6b80] italic">
                        {isLoadingCycles ? "Loading cycles..." : "No academic cycles found."}
                      </td>
                    </tr>
                  ) : (
                    academicCycles.map((cycle: any) => (
                      <tr key={cycle.id} className="hover:bg-[#f7f7f9]">
                        <td className="p-3.5 font-bold text-xs text-[#1a1a2e]">
                          {cycle.name}
                        </td>
                        <td className="p-3.5 text-xs text-[#6b6b80]">
                          {cycle.academic_module || "--"} {cycle.academic_period ? `(${cycle.academic_period})` : ""}
                        </td>
                        <td className="p-3.5 text-xs">
                          {cycle.owner ? (
                            <div>
                              <p className="font-semibold text-[#1a1a2e]">{cycle.owner.name}</p>
                              <p className="font-mono text-[11px] text-[#6b6b80]">{cycle.owner.email}</p>
                            </div>
                          ) : (
                            <span className="font-mono text-xs text-[#6b6b80]">
                              {cycle.owner_admin_id ? cycle.owner_admin_id.slice(0, 8) + '...' : 'Unassigned'}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-xs">
                          <span className={`px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                            cycle.status === 'active' 
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                              : cycle.status === 'completed'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : cycle.status === 'archived'
                              ? 'bg-slate-100 text-slate-700 border border-slate-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}>
                            {cycle.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-xs text-right space-x-2">
                          {/* Quick Activate button for draft cycles */}
                          {cycle.status === 'draft' && (cycle.can_mutate || isInstAdmin) && !isGlobalSuper && (
                            <button
                              onClick={() => handleToggleCycleStatus(cycle.id, 'active')}
                              className="px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg font-medium transition-colors"
                            >
                              Activate
                            </button>
                          )}

                          {/* Quick Move to Draft button for active cycles */}
                          {cycle.status === 'active' && (cycle.can_mutate || isInstAdmin) && !isGlobalSuper && (
                            <button
                              onClick={() => handleToggleCycleStatus(cycle.id, 'draft')}
                              className="px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-lg font-medium transition-colors"
                            >
                              Draft
                            </button>
                          )}

                          {/* Institution Admin has Transfer Ownership button (Phase 2) */}
                          {isInstAdmin && (
                            <button
                              onClick={() => handleOpenTransferModal(cycle)}
                              className="px-3 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg font-medium transition-colors"
                            >
                              Transfer Ownership
                            </button>
                          )}

                          {/* Cycle Owner or Institution Admin has Edit and Delete buttons */}
                          {(cycle.can_mutate || isInstAdmin) && !isGlobalSuper && (
                            <>
                              <button
                                onClick={() => {
                                  setEditingCycle(cycle);
                                  setCycleForm({
                                    name: cycle.name,
                                    academic_module: cycle.academic_module || "",
                                    academic_period: cycle.academic_period || "",
                                    start_date: cycle.start_date ? cycle.start_date.split("T")[0] : "",
                                    end_date: cycle.end_date ? cycle.end_date.split("T")[0] : "",
                                    status: cycle.status || "active"
                                  });
                                  setShowCycleModal(true);
                                }}
                                className="px-3 py-1 bg-[#f7f7f9] hover:bg-[#e4e4e8] text-[#1a1a2e] border border-[#e4e4e8] rounded-lg font-medium transition-colors"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeleteCycle(cycle.id)}
                                className="px-3 py-1 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg font-medium transition-colors"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =========================================================================
                                    TAB: ADMINS (INSTITUTION ADMIN VIEW) 
        ========================================================================= */}
        {activeTab === "admins" && isInstAdmin && access && (
          <UsersAndAccessManager
            access={access}
            user={user}
            initialTab="admins"
            onNavigateTab={(tab) => setActiveTab(tab as any)}
          />
        )}

        {/* =========================================================================
                                    TAB: STUDENTS & FACULTY 
        ========================================================================= */}
        {activeTab === "students-faculty" && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#1a1a2e]">Students & Faculty Directory</h2>
            <StudentsFacultyManager cycles={academicCycles} />
          </div>
        )}

        {/* =========================================================================
                                    TAB: FACULTY EXPERTISE 
        ========================================================================= */}
        {activeTab === "expertise" && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#1a1a2e]">Faculty Expertise & Domains</h2>
            <FacultyExpertiseManager />
          </div>
        )}

        {/* =========================================================================
                                    TAB: FACULTY CAPACITY 
        ========================================================================= */}
        {activeTab === "faculty" && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#1a1a2e]">Faculty Project Supervision Capacity</h2>
            <FacultyCapacityManager cycles={academicCycles} />
          </div>
        )}

        {/* =========================================================================
                                    TAB: EVALUATION SCHEMES 
        ========================================================================= */}
        {activeTab === "schemes" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#1a1a2e]">Evaluation Schemes & Rubrics</h2>
              <div className="flex border border-[#e4e4e8] rounded-lg p-0.5 bg-[#f7f7f9]">
                <button
                  onClick={() => setSchemesSubTab("definition")}
                  className={`px-3 py-1 rounded-md text-xs font-semibold ${
                    schemesSubTab === "definition" ? "bg-white text-[#10b981] shadow-sm" : "text-[#6b6b80]"
                  }`}
                >
                  Scheme Definitions
                </button>
                <button
                  onClick={() => setSchemesSubTab("publication")}
                  className={`px-3 py-1 rounded-md text-xs font-semibold ${
                    schemesSubTab === "publication" ? "bg-white text-[#10b981] shadow-sm" : "text-[#6b6b80]"
                  }`}
                >
                  Publication
                </button>
              </div>
            </div>
            {schemesSubTab === "definition" ? (
              <AmsEvaluationSchemesManager />
            ) : (
              <EvaluationsPublicationManager access={access as any} />
            )}
          </div>
        )}

        {/* =========================================================================
                                    TAB: PROJECTS 
        ========================================================================= */}
        {activeTab === "projects" && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#1a1a2e]">Academic Projects Oversight</h2>
            <AmsProjectsManager access={access as any} />
          </div>
        )}

        {/* =========================================================================
                                    TAB: ROSTER CHANGE REQUESTS 
        ========================================================================= */}
        {activeTab === "roster" && (
          <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#1a1a2e]">Roster Change Requests</h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">Review, approve, or reject team roster modification requests from project teams.</p>
              </div>
              <button
                onClick={() => fetchRosterRequests()}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#e4e4e8] text-[#1a1a2e] hover:bg-[#f7f7f9] transition-colors"
              >
                Refresh
              </button>
            </div>
            <div className="overflow-x-auto border border-[#e4e4e8] rounded-xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7f7f9] text-xs font-bold text-[#6b6b80] uppercase tracking-wider border-b border-[#e4e4e8]">
                  <tr>
                    <th className="p-3.5">Student</th>
                    <th className="p-3.5">Team & Project</th>
                    <th className="p-3.5">Type</th>
                    <th className="p-3.5">Reason</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Requested At</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e8]">
                  {rosterRequests.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-xs text-[#6b6b80] italic">
                        No roster change requests pending.
                      </td>
                    </tr>
                  ) : (
                    rosterRequests.map((req: any) => {
                      const isPending = req.status === 'pending';
                      const isApproved = req.status === 'approved';
                      const isRejected = req.status === 'rejected';
                      const isProcessing = reviewingRosterId === req.id;

                      return (
                        <tr key={req.id} className="hover:bg-[#f7f7f9] transition-colors">
                          <td className="p-3.5 text-xs text-[#1a1a2e]">
                            <div className="font-semibold">{req.target_student_email || req.target_student_id}</div>
                            {req.requested_by_email && (
                              <div className="text-[10px] text-[#6b6b80]">by: {req.requested_by_email}</div>
                            )}
                          </td>
                          <td className="p-3.5 text-xs text-[#1a1a2e]">
                            <div className="font-medium">{req.team_name || req.allocation?.team_name_snapshot || "--"}</div>
                            <div className="text-[10px] text-[#6b6b80] font-mono">{req.project_id_code || req.allocation?.project_id_code || "--"}</div>
                          </td>
                          <td className="p-3.5 text-xs">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                              req.change_type === 'remove'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : req.change_type === 'add'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}>
                              {req.change_type || 'change'}
                            </span>
                          </td>
                          <td className="p-3.5 text-xs text-[#4b4b60] max-w-[200px] truncate" title={req.reason}>
                            {req.reason || "--"}
                          </td>
                          <td className="p-3.5 text-xs font-semibold">
                            {isApproved ? (
                              <span className="px-2 py-0.5 rounded text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Approved
                              </span>
                            ) : isRejected ? (
                              <span className="px-2 py-0.5 rounded text-[11px] bg-rose-50 text-rose-700 border border-rose-200">
                                Rejected
                              </span>
                            ) : (req.change_type === 'add' || req.change_type === 'replace') ? (
                              req.student_consent_status === 'accepted' ? (
                                <span className="px-2 py-0.5 rounded text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 w-fit">
                                  <span>✓</span> Student Accepted
                                </span>
                              ) : req.student_consent_status === 'declined' ? (
                                <span className="px-2 py-0.5 rounded text-[11px] bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 w-fit">
                                  <span>✗</span> Student Declined
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[11px] bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1 w-fit">
                                  <span>⏳</span> Awaiting Student Consent
                                </span>
                              )
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[11px] bg-amber-50 text-amber-700 border border-amber-200">
                                Pending
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 text-xs text-[#6b6b80]">
                            {new Date(req.created_at).toLocaleDateString()}
                          </td>
                          <td className="p-3.5 text-xs text-right space-x-2">
                            {isPending ? (() => {
                              const needsConsent = (req.change_type === 'add' || req.change_type === 'replace') && req.student_consent_status !== 'accepted';
                              return (
                                <div className="inline-flex flex-col items-end gap-1">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      onClick={() => handleReviewRosterRequest(req.id, 'approved')}
                                      disabled={isProcessing || needsConsent}
                                      title={needsConsent ? "Student must accept invitation before admin can approve" : "Approve roster change"}
                                      className="px-2.5 py-1 text-xs font-semibold rounded bg-[#10b981] hover:bg-[#059669] text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
                                    >
                                      {isProcessing ? '...' : 'Approve'}
                                    </button>
                                    <button
                                      onClick={() => handleReviewRosterRequest(req.id, 'rejected')}
                                      disabled={isProcessing}
                                      className="px-2.5 py-1 text-xs font-semibold rounded border border-rose-300 text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-50"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                  {needsConsent && (
                                    <span className="text-[10px] text-amber-600 font-medium">
                                      {req.student_consent_status === 'declined' ? 'Student declined' : 'Waiting for student'}
                                    </span>
                                  )}
                                </div>
                              );
                            })() : (
                              <span className="text-[11px] text-[#8e8ea0] italic">
                                {isApproved ? 'Approved' : 'Rejected'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =========================================================================
                                    TAB: REPORTS & EXPORTS 
        ========================================================================= */}
        {activeTab === "reports" && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#1a1a2e]">Shared Reports</h2>
            <AmsSharedReportsManager access={access as any} academicCycles={academicCycles} />
          </div>
        )}

        {activeTab === "exports" && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#1a1a2e]">Data Exports</h2>
            <AmsExportsManager access={access as any} academicCycles={academicCycles} />
          </div>
        )}

        {/* =========================================================================
                                    TAB: EVALUATION GOVERNANCE TABS 
        ========================================================================= */}
        {activeTab === "eval-policies" && (
          <EvaluationPoliciesManager 
            institutionId={access.institutionId || ""} 
            isSuperAdmin={access.isSuperAdmin} 
            userEmail={user?.email || "admin@kiit.ac.in"} 
          />
        )}
        {activeTab === "evaluators" && (
          <EvaluatorsManager 
            institutionId={access.institutionId || ""} 
            isSuperAdmin={access.isSuperAdmin} 
            userEmail={user?.email || "admin@kiit.ac.in"}
          />
        )}
        {activeTab === "evaluator-assignments" && (
          <EvaluatorAssignmentsManager 
            institutionId={access.institutionId || ""} 
            isSuperAdmin={access.isSuperAdmin} 
            academicCycles={academicCycles}
            userEmail={user?.email || "admin@kiit.ac.in"}
          />
        )}
        {activeTab === "eval-panels" && (
          <EvaluationPanelsAndScheduleManager 
            institutionId={access.institutionId || ""} 
            isSuperAdmin={access.isSuperAdmin} 
            academicCycles={academicCycles}
            userEmail={user?.email || "admin@kiit.ac.in"}
          />
        )}
        {activeTab === "eval-results" && (
          <EvaluationResultsManager 
            institutionId={access.institutionId || ""} 
            isSuperAdmin={access.isSuperAdmin} 
            academicCycles={academicCycles}
          />
        )}
        {activeTab === "eval-moderation" && (
          <EvaluationModerationAndFinalizationManager 
            institutionId={access.institutionId || ""} 
            isSuperAdmin={access.isSuperAdmin} 
            academicCycles={academicCycles}
          />
        )}
        {activeTab === "obe-outcomes" && (
          <ObeOutcomeAndAttainmentManager 
            institutionId={access.institutionId || undefined} 
          />
        )}
        {activeTab === "compliance" && (
          <InstitutionalComplianceAndPoliciesManager 
            access={access as any} 
            user={user} 
            institutionId={access.institutionId || undefined} 
            institutionName={access.institutionName || undefined} 
            onNavigateTab={(tab) => setActiveTab(tab as any)} 
          />
        )}

        {/* =========================================================================
                                    TAB: UNIVERSITY BRANDING (PHASE 9)
        ========================================================================= */}
        {activeTab === "branding" && (
          <TenantBrandingManager readOnly={!isInstAdmin && !isGlobalSuper} />
        )}


        {/* =========================================================================
                            MODAL: CYCLE OWNERSHIP TRANSFER (PHASE 2)
        ========================================================================= */}
        {showTransferModal && transferCycle && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl max-w-md w-full p-6 shadow-xl animate-in zoom-in-95 duration-200">
              <h3 className="font-bold text-lg text-[#1a1a2e] mb-1">Transfer Cycle Ownership</h3>
              <p className="text-xs text-[#6b6b80] mb-4">
                Reassign operational governance of this academic cycle to another active administrator in this university.
              </p>

              {transferError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
                  {transferError}
                </div>
              )}

              <form onSubmit={handleExecuteTransfer} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#6b6b80] mb-1">Cycle Name</label>
                  <input
                    type="text"
                    disabled
                    value={transferCycle.name}
                    className="w-full p-2.5 bg-[#f7f7f9] border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#6b6b80] mb-1">Select New Owner Administrator *</label>
                  <select
                    value={transferNewOwnerId}
                    onChange={(e) => setTransferNewOwnerId(e.target.value)}
                    required
                    className="w-full p-2.5 bg-white border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium focus:outline-none focus:border-[#10b981]"
                  >
                    <option value="">-- Select Active Administrator --</option>
                    {eligibleAdmins.map((adm: any) => (
                      <option key={adm.id} value={adm.id}>
                        {adm.name} ({adm.email})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#6b6b80] mb-1">Transfer Reason / Audit Note *</label>
                  <textarea
                    rows={3}
                    value={transferReason}
                    onChange={(e) => setTransferReason(e.target.value)}
                    placeholder="Provide justification for ownership reassignment..."
                    required
                    className="w-full p-2.5 bg-white border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium focus:outline-none focus:border-[#10b981]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowTransferModal(false)}
                    className="px-4 py-2 bg-[#f7f7f9] hover:bg-[#e4e4e8] text-[#6b6b80] rounded-xl font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={transferSubmitting}
                    className="px-4 py-2 bg-[#10b981] hover:bg-emerald-600 text-white rounded-xl font-medium shadow-sm transition-colors"
                  >
                    {transferSubmitting ? "Transferring..." : "Confirm Transfer"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* =========================================================================
                            MODAL: CREATE / EDIT CYCLE (OWNER ONLY)
        ========================================================================= */}
        {showCycleModal && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-6 shadow-xl animate-in zoom-in-95 duration-200">
              <h3 className="font-bold text-lg text-[#1a1a2e] mb-1">
                {editingCycle ? "Edit Academic Cycle" : "Create New Academic Cycle"}
              </h3>
              <p className="text-xs text-[#6b6b80] mb-4">
                Define the academic cycle scope and schedule. You will be recorded as the rightful owner.
              </p>

              <form onSubmit={handleSaveCycle} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#6b6b80] mb-1">Cycle Name *</label>
                  <input
                    type="text"
                    required
                    value={cycleForm.name}
                    onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })}
                    placeholder="e.g. Capstone 2026-2027 Odd Semester"
                    className="w-full p-2.5 bg-white border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium focus:outline-none focus:border-[#10b981]"
                  />
                </div>

                <div>
                  <label htmlFor="cycle-status" className="block font-semibold text-[#6b6b80] mb-1">Status *</label>
                  <select
                    id="cycle-status"
                    required
                    value={cycleForm.status}
                    onChange={(e) => setCycleForm({ ...cycleForm, status: e.target.value })}
                    className="w-full p-2.5 bg-white border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium focus:outline-none focus:border-[#10b981]"
                  >
                    <option value="active">Active (In progress - available for projects)</option>
                    <option value="draft">Draft (Setup phase - hidden from students)</option>
                    <option value="completed">Completed (Evaluations concluded)</option>
                    <option value="archived">Archived (Historical read-only)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#6b6b80] mb-1">Module</label>
                    <input
                      type="text"
                      value={cycleForm.academic_module}
                      onChange={(e) => setCycleForm({ ...cycleForm, academic_module: e.target.value })}
                      placeholder="e.g. BTECH-CSE"
                      className="w-full p-2.5 bg-white border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium focus:outline-none focus:border-[#10b981]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#6b6b80] mb-1">Period</label>
                    <input
                      type="text"
                      value={cycleForm.academic_period}
                      onChange={(e) => setCycleForm({ ...cycleForm, academic_period: e.target.value })}
                      placeholder="e.g. SEM7"
                      className="w-full p-2.5 bg-white border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium focus:outline-none focus:border-[#10b981]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#6b6b80] mb-1">Start Date</label>
                    <input
                      type="date"
                      value={cycleForm.start_date}
                      onChange={(e) => setCycleForm({ ...cycleForm, start_date: e.target.value })}
                      className="w-full p-2.5 bg-white border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium focus:outline-none focus:border-[#10b981]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#6b6b80] mb-1">End Date</label>
                    <input
                      type="date"
                      value={cycleForm.end_date}
                      onChange={(e) => setCycleForm({ ...cycleForm, end_date: e.target.value })}
                      className="w-full p-2.5 bg-white border border-[#e4e4e8] rounded-xl text-[#1a1a2e] font-medium focus:outline-none focus:border-[#10b981]"
                    />
                  </div>
                </div>


                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCycleModal(false)}
                    className="px-4 py-2 bg-[#f7f7f9] hover:bg-[#e4e4e8] text-[#6b6b80] rounded-xl font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#10b981] hover:bg-emerald-600 text-white rounded-xl font-medium shadow-sm transition-colors"
                  >
                    Save Cycle
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </TenantAmsShell>
    </TenantBrandingProvider>
  );
}
