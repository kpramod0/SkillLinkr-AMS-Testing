// Force recompile 1792953712087
"use client";

import React, { useState, useEffect } from "react";
import { 
  ShieldCheck, Users, BookOpen, FileSpreadsheet, CheckCircle, 
  Download, Mail, AlertCircle, Clock, Layers, Award,
  Building2, UserCog, Briefcase, History, Search, Plus,
  Target, AlertTriangle, ArrowRight, Shield
} from "lucide-react";
import { AmsShell, AmsTab } from "@/components/ams/AmsShell";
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
import { InstitutionalOperationsAndHardeningManager } from "@/components/ams/InstitutionalOperationsAndHardeningManager";
import { UsersAndAccessManager } from "@/components/ams/UsersAndAccessManager";
import { InstitutionalComplianceAndPoliciesManager } from "@/components/ams/InstitutionalComplianceAndPoliciesManager";
import { CustomNotificationCenter } from "@/components/ams/CustomNotificationCenter";
import { UniversityProvisioningManager } from "@/components/ams/UniversityProvisioningManager";
import Link from "next/link";

export default function AmsDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState<{
    isSuperAdmin: boolean;
    isAdmin: boolean;
    domain: string | null;
    institutionId: string | null;
    institutionName: string | null;
    status: string;
  } | null>(null);
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [activeTab, setActiveTab] = useState<AmsTab>("dashboard");
  const isMountedRef = React.useRef(false);
  const [schemesSubTab, setSchemesSubTab] = useState<"definition" | "publication">("definition");

  const [rosterRequests, setRosterRequests] = useState<any[]>([]);
  const [rosterSearch, setRosterSearch] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [importMode, setImportMode] = useState<"student" | "faculty">("student");

  const [metrics, setMetrics] = useState<{institutions:number, administrators:number, activeCycles:number, projects:number} | null>(null);
  const [adminMetrics, setAdminMetrics] = useState<{eligibleStudents:number, allocatedProjects:number, activeCycles:number} | null>(null);
  const [operationalMetrics, setOperationalMetrics] = useState<{
    activeCycles?: number;
    activeProjects?: number;
    evaluatorAssignments?: number;
    moderationCases?: number;
    resultsReadyForFinalization?: number;
    resultsReadyForPublication?: number;
    outcomeTargetsNotMet?: number;
  } | null>(null);
  const [actionQueues, setActionQueues] = useState<{
    moderationReviews?: any[];
    evaluatorDeclines?: any[];
    finalizationQueue?: any[];
    publicationQueue?: any[];
    obeGapActions?: any[];
  } | null>(null);
  const [loadingOperationsData, setLoadingOperationsData] = useState(false);
  const [searchInstitution, setSearchInstitution] = useState("");
  const [searchAdmin, setSearchAdmin] = useState("");
  const [institutions, setInstitutions] = useState<any[]>([]);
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
    } catch (err: any) {
      setTransferError(err.message || "Failed to transfer cycle ownership");
    } finally {
      setTransferSubmitting(false);
    }
  };
  const [editingCycle, setEditingCycle] = useState<any | null>(null);
  
  // Cycle Form State
  const [cycleForm, setCycleForm] = useState({ name: "", academic_module: "", academic_period: "", start_date: "", end_date: "", status: "draft" });

  const [adminsData, setAdminsData] = useState<{admins:any[], invitations:any[]}>({admins:[], invitations:[]});
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteDomain, setInviteDomain] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [invitePosition, setInvitePosition] = useState("");
  const [inviteContactNo, setInviteContactNo] = useState("");
  const [isInviting, setIsInviting] = useState(false);

  useEffect(() => {
    // Keep tab in sync with URL if supported, otherwise just start at dashboard
    const urlParams = new URLSearchParams(window.location.search);
    let tab = urlParams.get("tab") as AmsTab;
    if ((tab as any) === "operations-dashboard") tab = "dashboard";
    if (tab) setActiveTab(tab);
    
    fetchAmsAccess();
  }, []);

  // Update URL silently to preserve deep linking when tab changes
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    if (activeTab !== 'dashboard' && typeof window !== 'undefined') {
      window.history.replaceState(null, '', `?tab=${activeTab}`);
    } else if (activeTab === 'dashboard' && typeof window !== 'undefined') {
      window.history.replaceState(null, '', window.location.pathname);
    }
    setMessage(null);
  }, [activeTab]);

  const fetchSuperAdminData = async () => {
    try {
      const [mRes, iRes, aRes] = await Promise.all([
        fetch("/api/ams/super/dashboard-metrics"),
        fetch("/api/ams/super/institutions"),
        fetch("/api/ams/super/admins")
      ]);
      if (mRes.ok) setMetrics(await mRes.json());
      if (iRes.ok) {
        const instList = (await iRes.json()).institutions || [];
        setInstitutions(instList);
        if (instList.length > 0 && instList[0]?.id) {
          fetchOperationalData(instList[0].id);
        }
      }
      if (aRes.ok) setAdminsData(await aRes.json());
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAmsAccess = async () => {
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
        // Phase 3 Deterministic Role Separation: Redirect to dedicated surfaces
        const urlParams = new URLSearchParams(window.location.search);
        const tab = urlParams.get("tab");
        const tabQuery = tab ? `?tab=${encodeURIComponent(tab)}` : "";

        if (data.access.isSuperAdmin) {
          window.location.href = `/control-plane${tabQuery}`;
          return;
        }

        if (data.access.isAdmin) {
          window.location.href = `/tenant${tabQuery}`;
          return;
        }
      } else {
        if (data?.mustResetPassword) {
          window.location.href = `/ams/password-setup?email=${encodeURIComponent(data.user?.email || '')}`;
          return;
        }
        if (res.status === 401) {
          window.location.href = '/ams/login';
          return;
        }
        setUser(data?.user || null);
        setAccess({ isSuperAdmin: false, isAdmin: false, domain: null, institutionId: null, institutionName: null, status: "denied" });
      }
    } catch (err) {
      setAccess({ isSuperAdmin: false, isAdmin: false, domain: null, institutionId: null, institutionName: null, status: "error" });
    } finally {
      setLoading(false);
    }
  };

  const fetchOperationalData = async (instId: string) => {
    if (!instId) return;
    try {
      setLoadingOperationsData(true);
      const [mRes, qRes] = await Promise.all([
        fetch(`/api/ams/operations/dashboard?institutionId=${encodeURIComponent(instId)}`),
        fetch(`/api/ams/operations/queues?institutionId=${encodeURIComponent(instId)}`)
      ]);
      if (mRes.ok) {
        const dData = await mRes.json();
        setOperationalMetrics(dData.metrics || null);
      }
      if (qRes.ok) {
        const qData = await qRes.json();
        setActionQueues(qData.queues || null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingOperationsData(false);
    }
  };

  const fetchAdminMetrics = async () => {
    try {
      const res = await fetch("/api/ams/admin/metrics");
      if (res.ok) setAdminMetrics(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAcademicCycles = async () => {
    try {
      setIsLoadingCycles(true);
      const res = await fetch("/api/ams/cycles");
      const data = await res.json();
      if (res.ok) {
        setAcademicCycles(data.cycles || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingCycles(false);
    }
  };

  const handleSaveCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/ams/cycles", {
        method: editingCycle ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingCycle ? { id: editingCycle.id, ...cycleForm } : cycleForm),
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({ text: data.message || "Cycle saved successfully", type: "success" });
        setShowCycleModal(false);
        fetchAcademicCycles();
      } else {
        setMessage({ text: data.error || "Failed to save cycle", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to save cycle", type: "error" });
    }
  };

  const handleDeleteCycle = async (id: string) => {
    if (!confirm("Are you sure you want to delete this cycle?")) return;
    try {
      const res = await fetch("/api/ams/cycles", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({ text: data.message || "Cycle deleted successfully", type: "success" });
        fetchAcademicCycles();
      } else {
        setMessage({ text: data.error || "Failed to delete cycle", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to delete cycle", type: "error" });
    }
  };

  const fetchRosterRequests = async () => {
    try {
      const res = await fetch("/api/ams/roster-changes");
      const data = await res.json();
      if (res.ok) {
        setRosterRequests(data.requests || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleApproveRosterChange = async (requestId: string, status: "approved" | "rejected", feedback?: string) => {
    try {
      setProcessingId(requestId);
      const res = await fetch("/api/ams/roster-changes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, status, feedback }),
      });
      const data = await res.json();

      if (res.ok) {
        setMessage({ text: `Roster change request ${status} successfully`, type: "success" });
        fetchRosterRequests();
      } else {
        setMessage({ text: data.error || "Failed to process request", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to process request", type: "error" });
    } finally {
      setProcessingId(null);
    }
  };

  const handleInviteAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInviting) return;
    try {
      setIsInviting(true);
      const res = await fetch("/api/ams/super/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          targetEmail: inviteEmail, 
          institutionId: inviteDomain,
          tempPassword,
          name: inviteName,
          position: invitePosition,
          contactNo: inviteContactNo
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.invite && data.invite.alreadyExisted) {
          setMessage({ text: "User already exists. They were granted admin access but must log in using their existing password.", type: "success" });
        } else {
          setMessage({ text: `Successfully provisioned ${inviteEmail}`, type: "success" });
        }
        setInviteEmail("");
        setInviteDomain("");
        setTempPassword("");
        setInviteName("");
        setInvitePosition("");
        setInviteContactNo("");
        fetchSuperAdminData();
      } else {
        setMessage({ text: data.error || "Failed to invite administrator", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "An error occurred", type: "error" });
    } finally {
      setIsInviting(false);
    }
  };

  const handleManageAdmin = async (adminId: string, action: 'suspend' | 'restore' | 'delete') => {
    if (action === 'delete' && !confirm("Are you sure you want to permanently delete this administrator and all their AMS traces?")) {
      return;
    }
    
    try {
      const res = await fetch("/api/ams/super/admins/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminId, action })
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({ text: data.message, type: "success" });
        fetchSuperAdminData();
      } else {
        setMessage({ text: data.error || "Failed to manage admin", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "An error occurred", type: "error" });
    }
  };

  const handleCancelInvite = async (inviteId: string) => {
    try {
      const res = await fetch("/api/ams/super/admins/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteId, action: 'cancel_invite' })
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({ text: data.message, type: "success" });
        fetchSuperAdminData();
      } else {
        setMessage({ text: data.error || "Failed to cancel invite", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "An error occurred", type: "error" });
    }
  };

  const handleDownloadExport = (type: string) => {
    window.open(`/api/ams/exports?type=${type}`, "_blank");
  };

  if (loading) {
    return (
      <div style={{ backgroundColor: '#F0F0F3', color: '#1a1a2e' }} className="min-h-screen flex flex-col items-center justify-center p-6" data-theme="light">
        <div className="w-10 h-10 border-4 border-[#10b981] border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-[#6b6b80] font-medium text-sm animate-pulse">Verifying Access...</p>
      </div>
    );
  }

  if (!access || (!access.isAdmin && !access.isSuperAdmin)) {
    return (
      <div style={{ backgroundColor: '#F0F0F3', color: '#1a1a2e' }} className="min-h-screen flex flex-col items-center justify-center p-6" data-theme="light">
        <div className="max-w-md w-full bg-[#ffffff] border border-[#d4d4dc] rounded-2xl p-8 text-center shadow-xl shadow-slate-200/50">
          <div className="w-16 h-16 bg-red-50 border border-red-100 text-red-500 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-[#1a1a2e] mb-2">Access Denied</h2>
          <p className="text-[#6b6b80] text-sm mb-6 leading-relaxed">
            The Academic Management System (AMS) is restricted to active Academic Administrators and Super Administrators.
            Your account <span className="text-[#10b981] font-semibold">{user?.email || "Unknown"}</span> lacks administrative privileges.
          </p>
          <div className="text-left bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl p-4 mb-6">
            <p className="text-xs text-[#6b6b80] mb-1">&bull; Your student/faculty session is active.</p>
            <p className="text-xs text-[#6b6b80]">&bull; Please contact your university to request an admin invitation.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <Link href="/evaluator" className="inline-flex items-center justify-center w-full px-6 py-3 bg-blue-600 hover:bg-blue-700 text-[#ffffff] font-medium rounded-xl text-sm transition-colors shadow-sm">
              Go to Evaluator Portal
            </Link>
            <Link href="/ams/login" className="inline-flex items-center justify-center w-full px-6 py-3 bg-[#10b981] hover:bg-emerald-600 text-[#ffffff] font-medium rounded-xl text-sm transition-colors shadow-sm">
              Log In as Admin
            </Link>
            <Link href="/main/academic" className="inline-flex items-center justify-center w-full px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm transition-colors border border-slate-200">
              Return to Main Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const renderMessage = () => {
    if (!message) return null;
    return (
      <div className={`mb-6 p-4 rounded-xl border text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm ${
        message.type === "success" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-red-50 border-red-200 text-red-800"
      }`}>
        <div className="flex items-center gap-2">
          {message.type === "success" ? <CheckCircle className="w-5 h-5 text-emerald-600" /> : <AlertCircle className="w-5 h-5 text-red-600" />}
          <span className="font-medium">{message.text}</span>
        </div>
        <button onClick={() => setMessage(null)} className="text-xs font-semibold px-3 py-1.5 bg-[#ffffff]/50 hover:bg-[#ffffff] rounded-lg transition-colors">
          Dismiss
        </button>
      </div>
    );
  };

  const renderEmptyState = (title: string, description: string, icon: any, actionLabel?: string) => {
    const Icon = icon;
    return (
      <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl p-12 flex flex-col items-center text-center shadow-sm">
        <div className="w-16 h-16 bg-[#f7f7f9] rounded-2xl flex items-center justify-center mb-4 border border-[#d4d4dc]">
          <Icon className="w-8 h-8 text-[#6b6b80]" />
        </div>
        <h3 className="text-lg font-bold text-[#1a1a2e] mb-2">{title}</h3>
        <p className="text-sm text-[#6b6b80] max-w-md mx-auto mb-6">{description}</p>
        {actionLabel && (
          <button className="px-5 py-2.5 bg-[#10b981] hover:bg-teal-700 text-[#ffffff] font-medium text-sm rounded-xl transition-colors shadow-sm">
            {actionLabel}
          </button>
        )}
      </div>
    );
  };

  const filteredInstitutions = institutions.filter((inst: any) => 
    inst.name?.toLowerCase().includes(searchInstitution.toLowerCase()) || 
    inst.code?.toLowerCase().includes(searchInstitution.toLowerCase())
  );

  const activeAdmins = adminsData.admins.filter((a: any) => a.status !== "pending_onboarding");
  const filteredAdmins = activeAdmins.filter((a: any) => 
    a.name?.toLowerCase().includes(searchAdmin.toLowerCase()) || 
    a.institution?.name?.toLowerCase().includes(searchAdmin.toLowerCase()) ||
    a.email?.toLowerCase().includes(searchAdmin.toLowerCase())
  );

  const filteredRosterRequests = rosterRequests.filter((req) => {
    if (!rosterSearch.trim()) return true;
    const q = rosterSearch.toLowerCase().trim();
    return (
      String(req.target_student_id || "").toLowerCase().includes(q) ||
      String(req.target_student_email || "").toLowerCase().includes(q) ||
      String(req.replacement_student_id || "").toLowerCase().includes(q) ||
      String(req.replacement_student_email || "").toLowerCase().includes(q) ||
      String(req.team_name || req.teams?.name || req.allocation?.team_name_snapshot || "").toLowerCase().includes(q) ||
      String(req.project_id_code || req.teams?.project_id_code || req.allocation?.project_id_code || "").toLowerCase().includes(q) ||
      String(req.requested_by_email || req.requested_by_external_user_id || "").toLowerCase().includes(q) ||
      String(req.id || "").toLowerCase().includes(q)
    );
  });

  return (
    <AmsShell 
      access={access} 
      user={user} 
      activeTab={activeTab} 
      setActiveTab={setActiveTab}
    >
      <style suppressHydrationWarning>{`
        /* Force light theme colors since Tailwind JIT compiler is ignoring AMS folder */
        .bg-\\[\\#ffffff\\] { background-color: #ffffff !important; }
        .bg-\\[\\#f7f7f9\\] { background-color: #f7f7f9 !important; }
        .bg-\\[\\#e4e4e8\\] { background-color: #e4e4e8 !important; }
        .bg-\\[\\#ecfdf5\\] { background-color: #ecfdf5 !important; }
        .border-\\[\\#d4d4dc\\] { border-color: #e4e4e8 !important; }
        .border-\\[\\#a7f3d0\\] { border-color: #a7f3d0 !important; }
        .text-\\[\\#1a1a2e\\] { color: #1a1a2e !important; }
        .text-\\[\\#6b6b80\\] { color: #6b6b80 !important; }
        .text-\\[\\#10b981\\] { color: #10b981 !important; }
        .bg-indigo-50 { background-color: #eef2ff !important; }
        .text-indigo-600 { color: #4f46e5 !important; }
        .bg-amber-50 { background-color: #fffbeb !important; }
        .text-amber-600 { color: #d97706 !important; }
        .bg-blue-50 { background-color: #eff6ff !important; }
        .text-blue-600 { color: #2563eb !important; }
        .bg-emerald-50 { background-color: #ecfdf5 !important; }
        .text-emerald-600 { color: #059669 !important; }
      `}</style>
      <div className="max-w-5xl mx-auto space-y-6 animate-in fade-in duration-300">
        {renderMessage()}

        {/* =========================================================================
                                    DASHBOARDS 
        ========================================================================= */}
        {activeTab === "dashboard" && access.isSuperAdmin && (
          <div className="space-y-8">
            <div>
              <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Super Admin Dashboard</h2>
              <p className="text-sm text-[#6b6b80] mt-1">Manage academic administrators and oversee participating institutions.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Institutions</span>
                  <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg"><Building2 className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{metrics ? metrics.institutions : '--'}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-2">Registered domains</p>
              </div>

              <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Administrators</span>
                  <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><UserCog className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{metrics ? metrics.administrators : '--'}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-2">Active roles</p>
              </div>

              <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Active Cycles</span>
                  <div className="p-2 bg-amber-50 text-amber-600 rounded-lg"><BookOpen className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{metrics ? metrics.activeCycles : '--'}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-2">Currently open</p>
              </div>

              <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Projects</span>
                  <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><Briefcase className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{metrics ? metrics.projects : '--'}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-2">Allocated projects</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl p-6 shadow-sm">
                <h3 className="font-bold text-[#1a1a2e] mb-4">Quick Actions</h3>
                <div className="space-y-3">
                  <button onClick={() => setActiveTab('users')} className="w-full flex items-center justify-between p-4 bg-[#f7f7f9] hover:bg-[#ecfdf5] hover:border-[#a7f3d0] border border-[#d4d4dc] rounded-xl transition-colors group">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-[#ffffff] rounded-lg shadow-sm group-hover:text-[#10b981]"><Users className="w-4 h-4 text-[#6b6b80] group-hover:text-[#10b981]" /></div>
                      <span className="font-medium text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Users & Access Management</span>
                    </div>
                  </button>
                  <button onClick={() => setActiveTab('institutions')} className="w-full flex items-center justify-between p-4 bg-[#f7f7f9] hover:bg-[#e4e4e8] border border-[#d4d4dc] rounded-xl transition-colors group">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-[#ffffff] rounded-lg shadow-sm"><Building2 className="w-4 h-4 text-[#6b6b80]" /></div>
                      <span className="font-medium text-sm text-[#1a1a2e]">View Registered Institutions</span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl p-6 shadow-sm">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="font-bold text-[#1a1a2e]">Recent Admin Activity</h3>
                  <button className="text-xs font-medium text-[#10b981] hover:text-[#10b981]">View Audit Log</button>
                </div>
                <div className="space-y-4">
                  <div className="flex gap-3 items-start">
                    <div className="w-2 h-2 mt-1.5 rounded-full bg-[#ecfdf5]0 shrink-0"></div>
                    <div>
                      <p className="text-sm font-medium text-[#1a1a2e]">Admin Invited</p>
                      <p className="text-xs text-[#6b6b80]">You invited admin@kiit.ac.in as Academic Admin</p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <div className="w-2 h-2 mt-1.5 rounded-full bg-slate-300 shrink-0"></div>
                    <div>
                      <p className="text-sm font-medium text-[#1a1a2e]">Cycle Approved</p>
                      <p className="text-xs text-[#6b6b80]">CS6001 approved by admin@iiit.ac.in</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "dashboard" && !access.isSuperAdmin && (
          <div className="space-y-8">
            <div>
              <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Academic & Operations Dashboard</h2>
              <p className="text-sm text-[#6b6b80] mt-1">
                Institutional operations, student eligibility, projects, evaluation progress, and action queues for{" "}
                <span className="font-semibold text-[#1a1a2e]">{access.institutionName ?? access.domain}</span>.
              </p>
            </div>

            {/* SECTION 1: ACADEMIC OPERATIONS */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Academic Operations</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Active Cycles</span>
                    <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg"><BookOpen className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-[#1a1a2e]">
                    {operationalMetrics?.activeCycles ?? academicCycles.filter((c: any) => c.status === "active").length}
                  </p>
                  <p className="text-xs text-[#6b6b80] font-medium mt-2">Currently open cycles</p>
                </div>

                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Eligible Students</span>
                    <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><Users className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-[#1a1a2e]">{adminMetrics?.eligibleStudents ?? "?"}</p>
                  <p className="text-xs text-[#6b6b80] font-medium mt-2">Active in current cycle</p>
                </div>

                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Allocated Projects</span>
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><Briefcase className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-[#1a1a2e]">
                    {operationalMetrics?.activeProjects ?? adminMetrics?.allocatedProjects ?? "?"}
                  </p>
                  <p className="text-xs text-emerald-600 font-medium mt-2 flex items-center gap-1">
                    <CheckCircle className="w-3 h-3"/> Active assignments
                  </p>
                </div>

                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Pending Roster Changes</span>
                    <div className="p-2 bg-amber-50 text-amber-600 rounded-lg"><Clock className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-[#1a1a2e]">
                    {rosterRequests.filter((r) => r.status === "pending").length}
                  </p>
                  <p className="text-xs text-amber-600 font-medium mt-2">Requires approval</p>
                </div>
              </div>
            </div>

            {/* SECTION 2: EVALUATION & RESULTS */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Evaluation & Results</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Evaluator Assignments</span>
                    <div className="p-2 bg-purple-50 text-purple-600 rounded-lg"><Users className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-[#1a1a2e]">
                    {operationalMetrics?.evaluatorAssignments ?? 0}
                  </p>
                  <p className="text-xs text-[#6b6b80] font-medium mt-2">Faculty appointed</p>
                </div>

                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Moderation Cases</span>
                    <div className="p-2 bg-amber-50 text-amber-600 rounded-lg"><AlertTriangle className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-[#1a1a2e]">
                    {operationalMetrics?.moderationCases ?? 0}
                  </p>
                  <p className="text-xs text-amber-600 font-medium mt-2">Open / Under review</p>
                </div>

                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Ready for Finalization</span>
                    <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><Clock className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-[#1a1a2e]">
                    {operationalMetrics?.resultsReadyForFinalization ?? 0}
                  </p>
                  <p className="text-xs text-blue-600 font-medium mt-2">Provisional versions</p>
                </div>

                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Ready for Publication</span>
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><CheckCircle className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-[#1a1a2e]">
                    {operationalMetrics?.resultsReadyForPublication ?? 0}
                  </p>
                  <p className="text-xs text-emerald-600 font-medium mt-2">Finalized results</p>
                </div>
              </div>
            </div>

            {/* SECTION 3: ACADEMIC QUALITY */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-rose-600" />
                  <span>Academic Quality & OBE</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#ffffff] border border-[#d4d4dc] p-5 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Outcome Targets Not Met</span>
                    <div className="p-2 bg-rose-50 text-rose-600 rounded-lg"><AlertCircle className="w-4 h-4" /></div>
                  </div>
                  <p className="text-3xl font-bold text-rose-600">
                    {operationalMetrics?.outcomeTargetsNotMet ?? 0}
                  </p>
                  <p className="text-xs text-[#6b6b80] font-medium mt-2">OBE improvement actions required</p>
                </div>
              </div>
            </div>

            {/* SECTION 4: NEEDS ATTENTION / ACTION QUEUES */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Needs Attention & Action Queues</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* Pending Roster Changes */}
                <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between">
                  <div className="p-5 border-b border-[#d4d4dc] bg-[#f7f7f9]/50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-600" />
                      <h4 className="font-bold text-sm text-[#1a1a2e]">Pending Roster Changes</h4>
                    </div>
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-100 text-amber-800">
                      {rosterRequests.filter((r) => r.status === "pending").length}
                    </span>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    {rosterRequests.filter((r) => r.status === "pending").length > 0 ? (
                      <p className="text-xs text-[#6b6b80] leading-relaxed">
                        Teams have requested student additions, replacements, or removals that require administrator sign-off.
                      </p>
                    ) : (
                      <p className="text-xs text-[#6b6b80] italic py-2">No pending roster change requests.</p>
                    )}
                    {rosterRequests.filter((r) => r.status === "pending").length > 0 && (
                      <button
                        onClick={() => setActiveTab("roster")}
                        className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs rounded-xl transition-colors shadow-sm"
                      >
                        Review Roster Requests
                      </button>
                    )}
                  </div>
                </div>

                {/* Moderation Reviews Queue */}
                <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between">
                  <div className="p-5 border-b border-[#d4d4dc] bg-[#f7f7f9]/50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <h4 className="font-bold text-sm text-[#1a1a2e]">Moderation Reviews</h4>
                    </div>
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-100 text-amber-800">
                      {operationalMetrics?.moderationCases ?? 0}
                    </span>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    {(operationalMetrics?.moderationCases ?? 0) > 0 ? (
                      <p className="text-xs text-[#6b6b80] leading-relaxed">
                        Evaluations with high score divergence, rubric discrepancies, or grade anomalies require moderation.
                      </p>
                    ) : (
                      <p className="text-xs text-[#6b6b80] italic py-2">No pending moderation reviews.</p>
                    )}
                    {(operationalMetrics?.moderationCases ?? 0) > 0 && (
                      <button
                        onClick={() => setActiveTab("eval-moderation")}
                        className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs rounded-xl transition-colors shadow-sm"
                      >
                        Open Moderation
                      </button>
                    )}
                  </div>
                </div>

                {/* Finalization Queue */}
                <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between">
                  <div className="p-5 border-b border-[#d4d4dc] bg-[#f7f7f9]/50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Award className="w-4 h-4 text-blue-600" />
                      <h4 className="font-bold text-sm text-[#1a1a2e]">Finalization Queue</h4>
                    </div>
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-blue-100 text-blue-800">
                      {operationalMetrics?.resultsReadyForFinalization ?? 0}
                    </span>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    {(operationalMetrics?.resultsReadyForFinalization ?? 0) > 0 ? (
                      <p className="text-xs text-[#6b6b80] leading-relaxed">
                        Provisional assessment results have concluded scoring and are ready for official finalization.
                      </p>
                    ) : (
                      <p className="text-xs text-[#6b6b80] italic py-2">No results pending finalization.</p>
                    )}
                    {(operationalMetrics?.resultsReadyForFinalization ?? 0) > 0 && (
                      <button
                        onClick={() => setActiveTab("eval-moderation")}
                        className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl transition-colors shadow-sm"
                      >
                        Review Finalization
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
                                    ROSTER REQUESTS 
        ========================================================================= */}
        {activeTab === "roster" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Roster Change Requests</h2>
                <p className="text-sm text-[#6b6b80] mt-1">Review and approve team additions, removals, or replacements after project allocation.</p>
              </div>
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8a8a9e]" />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Search by Target ID, email, team..."
                  className="w-full pl-9 pr-8 py-2 bg-white border border-[#d4d4dc] rounded-xl text-xs text-[#1a1a2e] placeholder-[#8a8a9e] focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-sm"
                />
                {rosterSearch && (
                  <button
                    onClick={() => setRosterSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 p-0.5"
                    title="Clear search"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {rosterRequests.length === 0 ? (
              renderEmptyState("No pending requests", "All post-allocation student team requests are up to date. You're all caught up!", CheckCircle)
            ) : filteredRosterRequests.length === 0 ? (
              <div className="bg-white border border-[#d4d4dc] rounded-2xl p-12 text-center space-y-3">
                <Search className="w-8 h-8 text-slate-400 mx-auto" />
                <h3 className="font-bold text-[#1a1a2e] text-sm">No requests match your search</h3>
                <p className="text-xs text-[#6b6b80]">No roster changes found matching &ldquo;{rosterSearch}&rdquo;.</p>
                <button
                  onClick={() => setRosterSearch("")}
                  className="px-3 py-1.5 bg-[#e4e4e8] hover:bg-[#d4d4dc] text-xs font-semibold rounded-lg transition-colors text-[#1a1a2e]"
                >
                  Clear Search
                </button>
              </div>
            ) : (
              <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm divide-y divide-slate-100">
                {filteredRosterRequests.map((req) => {
                  const changeType = (req.change_type || req.request_type || 'change').toLowerCase();
                  const typeColors: Record<string, string> = {
                    add: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                    remove: 'bg-rose-50 text-rose-700 border-rose-200',
                    replace: 'bg-purple-50 text-purple-700 border-purple-200'
                  };
                  const badgeClass = typeColors[changeType] || 'bg-amber-50 text-amber-700 border-amber-200';

                  return (
                    <div key={req.id} className="p-6 flex flex-col md:flex-row md:items-start justify-between gap-6 hover:bg-[#f7f7f9]/50 transition-colors">
                      <div className="space-y-3 flex-1">
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="font-bold text-[#1a1a2e] text-lg">{req.team_name || req.teams?.name || req.allocation?.team_name_snapshot || "Team"}</span>
                          <span className="px-2.5 py-1 text-xs font-mono rounded-lg bg-[#e4e4e8] text-[#1a1a2e] font-semibold border border-[#d4d4dc]">
                            {(req.project_id_code || req.teams?.project_id_code || req.allocation?.project_id_code || "Project ID")?.toUpperCase()}
                          </span>
                          <span className={"px-2.5 py-1 text-xs font-bold uppercase rounded-lg border " + badgeClass}>
                            {changeType === 'add' ? '+ ADD MEMBER' : changeType === 'remove' ? '- REMOVE MEMBER' : changeType === 'replace' ? '⇄ REPLACE MEMBER' : changeType}
                          </span>
                          {req.cycle_name && (
                            <span className="px-2.5 py-1 text-xs rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold flex items-center gap-1">
                              🏛️ {req.cycle_name}
                            </span>
                          )}
                          {req.base_roster_version && (
                            <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 text-slate-600 border border-slate-200">
                              v{req.base_roster_version}
                            </span>
                          )}
                          {changeType !== 'remove' ? (
                            <span className={"px-2 py-0.5 text-[11px] font-semibold rounded border " + (
                              req.student_consent_status === 'accepted'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : req.student_consent_status === 'declined'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            )}>
                              {req.student_consent_status === 'accepted' ? '✓ Consent: Accepted' : req.student_consent_status === 'declined' ? '✗ Consent: Declined' : '⏳ Consent: Pending'}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-slate-50 text-slate-500 border border-slate-200">
                              Consent: N/A
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-[#6b6b80] flex items-center gap-2 flex-wrap">
                          <span>Requested by:</span>
                          <span className="font-semibold text-[#1a1a2e] bg-[#f7f7f9] px-2 py-0.5 rounded border border-[#d4d4dc]">
                            {req.requested_by_email || req.requested_by_external_user_id || req.requested_by || 'Unknown'}
                          </span>
                          {req.cycle_creator_email && (
                            <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                              Cycle Creator Admin: <strong className="text-slate-700">{req.cycle_creator_email}</strong>
                            </span>
                          )}
                          {req.created_at && (
                            <span className="text-slate-400">• {new Date(req.created_at).toLocaleDateString()}</span>
                          )}
                        </div>

                        <div className="text-xs text-[#6b6b80] bg-[#f7f7f9] p-3 rounded-xl border border-[#d4d4dc] space-y-1">
                          <p className="font-semibold text-[#1a1a2e]">Reason:</p>
                          <p className="text-[#33334d] italic">"{req.reason}"</p>
                        </div>

                        <div className="text-xs font-medium text-[#6b6b80] flex flex-wrap items-center gap-2 pt-1">
                          {changeType === 'remove' && (
                            <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-100 px-2.5 py-1 rounded-lg text-rose-800">
                              <span className="font-semibold">Target ID:</span>
                              <span className="font-mono font-bold text-xs">{req.target_student_email || req.target_student_id}</span>
                            </div>
                          )}
                          {changeType === 'add' && (
                            <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-100 px-2.5 py-1 rounded-lg text-emerald-800">
                              <span className="font-semibold">Target ID:</span>
                              <span className="font-mono font-bold text-xs">{req.target_student_email || req.target_student_id}</span>
                            </div>
                          )}
                          {changeType === 'replace' && (
                            <div className="flex items-center gap-2 bg-purple-50 border border-purple-100 px-2.5 py-1 rounded-lg text-purple-900 flex-wrap">
                              <span>Target ID: <strong className="font-mono text-xs">{req.target_student_email || req.target_student_id}</strong></span>
                              <span className="text-purple-400 font-bold">&rarr;</span>
                              <span>Replacement ID: <strong className="font-mono text-xs">{req.replacement_student_email || req.replacement_student_id}</strong></span>
                            </div>
                          )}
                        </div>

                        {req.review_note && (
                          <div className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-200 mt-2">
                            <span className="font-semibold text-slate-800">Reviewer Note: </span>
                            {req.review_note}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0 self-center md:self-start mt-2 md:mt-0">
                        {req.status === "pending" ? (
                          req.can_review === false ? (
                            <div className="flex flex-col items-end gap-1">
                              <span className="px-3.5 py-2 text-xs font-bold rounded-xl bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1.5 shadow-sm" title="Only the Academic Admin who created this cycle is authorized to manage roster changes">
                                🔒 Only Creator Admin Can Manage
                              </span>
                              <span className="text-[10px] text-slate-500 text-right">
                                Created by {req.cycle_creator_email || 'another admin'}
                              </span>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-3">
                                <button
                                  disabled={processingId === req.id}
                                  onClick={() => {
                                    const note = window.prompt("Optional rejection note for the team:", "");
                                    if (note !== null) handleApproveRosterChange(req.id, "rejected", note);
                                  }}
                                  className="px-5 py-2.5 bg-[#ffffff] hover:bg-rose-50 text-rose-600 border border-[#d4d4dc] hover:border-rose-200 text-sm font-semibold rounded-xl transition-all disabled:opacity-50 shadow-sm"
                                >
                                  Reject
                                </button>
                                <button
                                  disabled={processingId === req.id || ((changeType === 'add' || changeType === 'replace') && req.student_consent_status !== 'accepted')}
                                  onClick={() => handleApproveRosterChange(req.id, "approved")}
                                  className="px-5 py-2.5 bg-[#10b981] hover:bg-teal-700 text-[#ffffff] text-sm font-semibold rounded-xl transition-all disabled:opacity-50 disabled:bg-slate-300 disabled:cursor-not-allowed shadow-sm"
                                >
                                  Approve
                                </button>
                              </div>
                              {((changeType === 'add' || changeType === 'replace') && req.student_consent_status !== 'accepted') && (
                                <span className="text-[11px] font-medium text-amber-600">
                                  {req.student_consent_status === 'declined' ? 'Student declined invitation' : 'Waiting for Student consent'}
                                </span>
                              )}
                            </>
                          )
                        ) : (
                          <span className={"px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-xl border " + (
                            req.status === 'approved' 
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          )}>
                            {req.status}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {(activeTab === "users" || activeTab === "admins") && access && (
          <UsersAndAccessManager
            access={access}
            user={user}
            initialTab={activeTab === "admins" ? "admins" : "users"}
            onNavigateTab={(tab) => setActiveTab(tab as any)}
          />
        )}
        {activeTab === "expertise" && (
             <FacultyExpertiseManager />
          )}
          {activeTab === "students-faculty" && (
           <StudentsFacultyManager cycles={academicCycles} />
        )}

        {activeTab === "faculty" && (
           <FacultyCapacityManager cycles={academicCycles} />
        )}

        {/* =========================================================================
                                    CYCLES (ELIGIBILITY IMPORT) 
        ========================================================================= */}
        {activeTab === "cycles" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Academic Cycles</h2>
                  <p className="text-sm text-[#6b6b80] mt-1">Manage academic cycles for your institution.</p>
                </div>
                <button onClick={() => { setEditingCycle(null); setCycleForm({ name: "", academic_module: "", academic_period: "", start_date: "", end_date: "", status: "draft" }); setShowCycleModal(true); }} className="px-4 py-2 bg-[#24cdd1] text-white text-sm font-bold rounded-lg shadow-sm hover:bg-[#1fb3b7] transition-colors flex items-center gap-2">
                  <Plus className="w-4 h-4" /> Create Cycle
                </button>
              </div>

              <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm">
                <div className="p-4 border-b border-[#d4d4dc] bg-[#f7f7f9]/50 flex justify-between items-center">
                  <h3 className="font-bold text-[#1a1a2e]">All Cycles</h3>
                  <span className="px-2 py-1 bg-[#e4e4e8] text-[#1a1a2e] text-xs font-bold rounded-lg">{academicCycles.length} Total</span>
                </div>
                
                {isLoadingCycles ? (
                  <div className="p-8 text-center text-[#6b6b80] text-sm">Loading cycles...</div>
                ) : academicCycles.length === 0 ? (
                  <div className="p-8 text-center text-[#6b6b80] text-sm">No academic cycles found. Create one to get started.</div>
                ) : (
                  <div className="divide-y divide-[#e4e4e8]">
                    {academicCycles.map((cycle: any) => (
                      <div key={cycle.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#f7f7f9] transition-colors">
                        <div>
                          <p className="text-sm font-bold text-[#1a1a2e]">{cycle.name}</p>
                          <div className="flex items-center gap-2 text-xs text-[#6b6b80] mt-1">
                            <span>Start: {cycle.start_date ? new Date(cycle.start_date).toLocaleDateString() : ''}</span>
                            <span>&bull;</span>
                            <span>End: {cycle.end_date ? new Date(cycle.end_date).toLocaleDateString() : ''}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`px-2.5 py-1 text-xs font-bold uppercase rounded-lg border ${
                            cycle.status === "active" ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                            cycle.status === "completed" ? "bg-blue-50 text-blue-700 border-blue-200" :
                            cycle.status === "archived" ? "bg-slate-50 text-slate-700 border-slate-200" :
                            "bg-amber-50 text-amber-700 border-amber-200"
                          }`}>
                            {cycle.status}
                          </span>
                          <div className="flex items-center gap-2 ml-2 border-l border-slate-200 pl-3">
                            <button onClick={() => { setEditingCycle(cycle); setCycleForm({ name: cycle.name || "", academic_module: cycle.academic_module || "", academic_period: cycle.academic_period || "", start_date: cycle.start_date ? cycle.start_date.split("T")[0] : "", end_date: cycle.end_date ? cycle.end_date.split("T")[0] : "", status: cycle.status }); setShowCycleModal(true); }} className="text-xs font-medium text-indigo-600 hover:text-indigo-800">Edit</button>
                            {(cycle.status === "draft" || cycle.status === "archived") && (
                               <button onClick={() => handleDeleteCycle(cycle.id)} className="text-xs font-medium text-red-600 hover:text-red-800">Delete</button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

        {activeTab === "schemes" && access && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <button
                type="button"
                onClick={() => setSchemesSubTab("definition")}
                className={`px-4 py-2 text-sm font-bold rounded-lg transition-all ${
                  schemesSubTab === "definition"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Scheme Structure & Criteria
              </button>
              <button
                type="button"
                onClick={() => setSchemesSubTab("publication")}
                className={`px-4 py-2 text-sm font-bold rounded-lg transition-all ${
                  schemesSubTab === "publication"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Submitted Results & Publication
              </button>
            </div>

            {schemesSubTab === "definition" ? (
              <AmsEvaluationSchemesManager />
            ) : (
              <EvaluationsPublicationManager access={access} />
            )}
          </div>
        )}

        {activeTab === "communications" && access && (
          <CustomNotificationCenter access={access as any} />
        )}

        {activeTab === "institutions" && access && (
          <UniversityProvisioningManager access={access as any} />
        )}
        
        {activeTab === "projects" && (
           <AmsProjectsManager access={access} onSwitchToReports={() => setActiveTab("reports")} />
        )}

        {activeTab === "reports" && (
           <AmsSharedReportsManager access={access} academicCycles={academicCycles} />
        )}

        {activeTab === "exports" && (
           <AmsExportsManager access={access} academicCycles={academicCycles} />
        )}

        {activeTab === "eval-policies" && access && (
           <EvaluationPoliciesManager 
             institutionId={access.institutionId || ""} 
             isSuperAdmin={access.isSuperAdmin} 
           />
        )}

        {activeTab === "evaluators" && access && (
           <EvaluatorsManager 
             institutionId={access.institutionId || ""} 
             isSuperAdmin={access.isSuperAdmin} 
           />
        )}

        {activeTab === "evaluator-assignments" && access && (
           <EvaluatorAssignmentsManager 
             institutionId={access.institutionId || ""} 
             isSuperAdmin={access.isSuperAdmin} 
             academicCycles={academicCycles}
           />
        )}

        {activeTab === "eval-panels" && access && (
           <EvaluationPanelsAndScheduleManager 
             institutionId={access.institutionId || ""} 
             isSuperAdmin={access.isSuperAdmin} 
             academicCycles={academicCycles}
           />
        )}



          {activeTab === "operations" && access && (
             <InstitutionalOperationsAndHardeningManager 
               access={access}
               user={user}
             />
          )}

          {activeTab === "compliance" && access && (
             <InstitutionalComplianceAndPoliciesManager 
               access={access as any}
               user={user}
               institutionId={access.institutionId || undefined}
               institutionName={access.institutionName || undefined}
               onNavigateTab={(tab) => setActiveTab(tab as any)}
             />
          )}

          {activeTab === "obe-outcomes" && access && (
             <ObeOutcomeAndAttainmentManager 
               institutionId={access.institutionId || undefined} 
             />
          )}

          {activeTab === "eval-moderation" && access && (
           <EvaluationModerationAndFinalizationManager 
             institutionId={access.institutionId || ""} 
             isSuperAdmin={access.isSuperAdmin} 
             academicCycles={academicCycles}
           />
        )}

        {activeTab === "eval-results" && access && (
           <EvaluationResultsManager 
             institutionId={access.institutionId || ""} 
             isSuperAdmin={access.isSuperAdmin} 
             academicCycles={academicCycles}
           />
        )}

      </div>
    
      
      {/* TRANSFER OWNERSHIP MODAL */}
      {showTransferModal && transferCycle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-800">Transfer Cycle Ownership</h3>
                <p className="text-xs text-slate-500">{transferCycle.name}</p>
              </div>
              <button onClick={() => setShowTransferModal(false)} className="text-slate-400 hover:text-slate-600 text-lg">&times;</button>
            </div>
            <form onSubmit={handleExecuteTransfer} className="p-4 space-y-4">
              {transferError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {transferError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Current Owner</label>
                <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-sm text-slate-700">
                  {transferCycle.ownerName || transferCycle.created_by_admin_email || 'Current Owner'}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Select New Owner <span className="text-red-500">*</span></label>
                <select
                  required
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  value={transferNewOwnerId}
                  onChange={e => setTransferNewOwnerId(e.target.value)}
                >
                  <option value="">-- Select eligible active administrator --</option>
                  {eligibleAdmins.map((adm: any) => (
                    <option key={adm.id} value={adm.id}>
                      {adm.email || adm.name} ({adm.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Transfer Reason / Audit Note <span className="text-red-500">*</span></label>
                <textarea
                  required
                  rows={3}
                  placeholder="State the formal governance or departmental reason for this cycle reassignment..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  value={transferReason}
                  onChange={e => setTransferReason(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferSubmitting}
                  className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors shadow-sm disabled:opacity-50"
                >
                  {transferSubmitting ? "Transferring..." : "Confirm Transfer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CYCLE MODAL */}
      {showCycleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
              <h3 className="font-bold text-slate-800">{editingCycle ? "Edit Cycle" : "Create Cycle"}</h3>
              <button onClick={() => setShowCycleModal(false)} className="text-slate-400 hover:text-slate-600">&times;</button>
            </div>
            <form onSubmit={handleSaveCycle} className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Cycle Name <span className="text-red-500">*</span></label>
                <input required type="text" placeholder="e.g. Capstone Project 2026 (Spring 2026)" 
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  value={cycleForm.name} onChange={e => setCycleForm({...cycleForm, name: e.target.value})} />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Academic Module <span className="text-red-500">*</span></label>
                <input required type="text" placeholder="e.g. Major Project, Minor Project, Capstone" 
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  value={cycleForm.academic_module} onChange={e => {
                    const val = e.target.value;
                    setCycleForm(prev => {
                      const autoPrev = prev.academic_module ? (prev.academic_period ? `${prev.academic_module} (${prev.academic_period})` : prev.academic_module) : "";
                      const shouldSync = !prev.name || prev.name === autoPrev;
                      const autoNew = val ? (prev.academic_period ? `${val} (${prev.academic_period})` : val) : (prev.academic_period || "");
                      return {
                        ...prev,
                        academic_module: val,
                        ...(shouldSync ? { name: autoNew } : {})
                      };
                    });
                  }} />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Academic Period / Term <span className="text-red-500">*</span></label>
                <input type="text" placeholder="e.g. Autumn 2026, Spring 2026, Fall 2026" 
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  value={cycleForm.academic_period} onChange={e => {
                    const val = e.target.value;
                    setCycleForm(prev => {
                      const autoPrev = prev.academic_module ? (prev.academic_period ? `${prev.academic_module} (${prev.academic_period})` : prev.academic_module) : "";
                      const shouldSync = !prev.name || prev.name === autoPrev;
                      const autoNew = prev.academic_module ? (val ? `${prev.academic_module} (${val})` : prev.academic_module) : val;
                      return {
                        ...prev,
                        academic_period: val,
                        ...(shouldSync ? { name: autoNew } : {})
                      };
                    });
                  }} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Start Date</label>
                  <input type="date" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                    value={cycleForm.start_date} onChange={e => setCycleForm({...cycleForm, start_date: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">End Date</label>
                  <input type="date" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                    value={cycleForm.end_date} onChange={e => setCycleForm({...cycleForm, end_date: e.target.value})} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
                <select className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  value={cycleForm.status} onChange={e => setCycleForm({...cycleForm, status: e.target.value})}>
                  <option value="draft">Draft (Setup phase)</option>
                  <option value="active">Active (In progress)</option>
                  <option value="completed">Completed (Evaluations done)</option>
                  <option value="archived">Archived (Historical)</option>
                </select>
              </div>
              <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
                <button type="button" onClick={() => setShowCycleModal(false)} className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm font-bold text-white bg-[#24cdd1] hover:bg-[#1fb3b7] rounded-lg">Save Cycle</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AmsShell>
  );
}

















// recompile trigger 1792106193860


