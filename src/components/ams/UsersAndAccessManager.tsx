"use client";

import React, { useState, useEffect } from "react";
import {
  Users,
  UserCog,
  Shield,
  ShieldCheck,
  Building2,
  Lock,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
  Sliders,
  CheckSquare,
  Eye,
  EyeOff,
  Copy,
  Check,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import { AcademicUsersManager } from "@/components/ams/AcademicUsersManager";

export type UsersAccessTab = "users" | "admins" | "roles";

export interface UsersAndAccessManagerProps {
  access: {
    isSuperAdmin?: boolean;
    isAdmin?: boolean;
    isInstitutionAdmin?: boolean;
    isSuperAcademicAdmin?: boolean;
    isBranchAdmin?: boolean;
    branchScopeProgramId?: string | null;
    branchName?: string | null;
    allowedModules?: string[] | null;
    userVisibilityMode?: string | null;
    domain?: string | null;
    institutionId?: string | null;
    institutionName?: string | null;
    name?: string | null;
    status?: string;
  };
  user: { id?: string; email?: string } | null;
  initialTab?: UsersAccessTab;
  onNavigateTab?: (tab: string) => void;
}

export function UsersAndAccessManager({
  access,
  user,
  initialTab = "admins",
  onNavigateTab
}: UsersAndAccessManagerProps) {
  const [activeTab, setActiveTab] = useState<UsersAccessTab>(initialTab || "admins");

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const isSuperAdmin = Boolean(access?.isSuperAdmin || access?.isSuperAcademicAdmin || (access as any)?.isInstitutionAdmin || access?.isAdmin);
  const institutionId = access?.institutionId || "";

  // ==========================================
  // ADMINISTRATORS & ROLES STATE
  // ==========================================
  const [institutionAdmins, setInstitutionAdmins] = useState<any[]>([]);
  const [institutionPrograms, setInstitutionPrograms] = useState<any[]>([
    { id: "prog-kiit-cse", name: "Computer Science and Engineering", code: "BTECH-CSE" },
    { id: "prog-kiit-it", name: "Information Technology", code: "BTECH-IT" },
    { id: "prog-kiit-etc", name: "Electronics and Telecommunication Engineering", code: "BTECH-ETC" },
    { id: "prog-kiit-eee", name: "Electrical and Electronics Engineering", code: "BTECH-EEE" },
    { id: "prog-kiit-me", name: "Mechanical Engineering", code: "BTECH-ME" },
    { id: "prog-kiit-ce", name: "Civil Engineering", code: "BTECH-CE" }
  ]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [adminSearch, setAdminSearch] = useState("");
  const [adminFilterRole, setAdminFilterRole] = useState("");
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [adminForm, setAdminForm] = useState<{
    targetEmail: string;
    targetName: string;
    adminType: "BRANCH_ADMIN" | "ACADEMIC_ADMIN";
    programId: string;
    allowedModules: string[];
    userVisibilityMode: "OWN_BRANCH" | "ALL_UNIVERSITY";
  }>({
    targetEmail: "",
    targetName: "",
    adminType: "BRANCH_ADMIN",
    programId: "",
    allowedModules: ["ACADEMIC_CYCLES", "STUDENTS_FACULTY", "PANELS", "EVALUATIONS", "RESULTS"],
    userVisibilityMode: "OWN_BRANCH"
  });

  // ==========================================
  // DELEGATED ROLES STATE
  // ==========================================
  const [roles, setRoles] = useState<any[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [newRoleUserId, setNewRoleUserId] = useState("");
  const [newRoleType, setNewRoleType] = useState<string>("HOD");
  const [newRoleDept, setNewRoleDept] = useState("");
  const [newRoleValidUntil, setNewRoleValidUntil] = useState("");

  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [provisionedAdmin, setProvisionedAdmin] = useState<{ email: string; password?: string; name?: string } | null>(null);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [showTempPassword, setShowTempPassword] = useState<Record<string, boolean>>({});

  const toggleShowTempPassword = (id: string) => {
    setShowTempPassword((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const [expandedAdminIds, setExpandedAdminIds] = useState<Record<string, boolean>>({});
  const [showTabDropdown, setShowTabDropdown] = useState(false);
  const toggleAdminExpand = (id: string) => {
    setExpandedAdminIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Fetch Administrators data
  const fetchAdminsData = async () => {
    if (!institutionId) return;
    setLoadingAdmins(true);
    try {
      const res = await fetch(`/api/ams/operations/admins?institutionId=${encodeURIComponent(institutionId)}`);
      if (res.ok) {
        const data = await res.json();
        setInstitutionAdmins(data.admins || []);
        if (data.programs && data.programs.length > 0) setInstitutionPrograms(data.programs);
      }
    } catch {
      // Quiet fail
    } finally {
      setLoadingAdmins(false);
    }
  };

  // Fetch Delegated Roles data
  const fetchRolesData = async () => {
    if (!institutionId) return;
    setLoadingRoles(true);
    try {
      const res = await fetch(`/api/ams/governance/roles?institutionId=${encodeURIComponent(institutionId)}`);
      if (res.ok) {
        const data = await res.json();
        setRoles(data.roles || []);
      }
    } catch {
      // Quiet fail
    } finally {
      setLoadingRoles(false);
    }
  };

  useEffect(() => {
    if (activeTab === "admins") {
      fetchAdminsData();
    } else if (activeTab === "roles") {
      fetchRolesData();
    }
  }, [activeTab, institutionId]);

  const toggleModule = (modKey: string) => {
    setAdminForm((prev) => ({
      ...prev,
      allowedModules: prev.allowedModules.includes(modKey)
        ? prev.allowedModules.filter((k) => k !== modKey)
        : [...prev.allowedModules, modKey]
    }));
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminSubmitting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ams/operations/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId,
          targetEmail: adminForm.targetEmail,
          targetName: adminForm.targetName,
          adminType: adminForm.adminType,
          programId: adminForm.adminType === "BRANCH_ADMIN" ? adminForm.programId : null,
          allowedModules: adminForm.allowedModules,
          userVisibilityMode: adminForm.userVisibilityMode
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || "Failed to appoint administrator");
      if (data.temporaryPassword) {
        setProvisionedAdmin({
          email: adminForm.targetEmail,
          password: data.temporaryPassword,
          name: adminForm.targetName || adminForm.targetEmail
        });
        setCopiedPassword(false);
      }
      setMessage({ type: "success", text: `Successfully appointed ${adminForm.targetName} as ${adminForm.adminType}` });
      setShowAdminModal(false);
      setAdminForm({
        targetEmail: "",
        targetName: "",
        adminType: "BRANCH_ADMIN",
        programId: "",
        allowedModules: ["ACADEMIC_CYCLES", "STUDENTS_FACULTY", "PANELS", "EVALUATIONS", "RESULTS"],
        userVisibilityMode: "OWN_BRANCH"
      });
      fetchAdminsData();
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setAdminSubmitting(false);
    }
  };

  const handleSuspendAdmin = async (assignmentId: string, currentStatus: string) => {
    const isCurrentlySuspended = currentStatus === "SUSPENDED";
    const action = isCurrentlySuspended ? "activate" : "suspend";
    const actionLabel = isCurrentlySuspended ? "Activate" : "Suspend";
    if (!confirm(`${actionLabel} this administrator?`)) return;
    try {
      const res = await fetch(`/api/ams/operations/admins/${assignmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId,
          action,
          reason: isCurrentlySuspended ? "Reactivated by Super Academic Admin" : "Suspended by Super Academic Admin"
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || `Failed to ${action} admin`);
      setMessage({ type: "success", text: `Administrator successfully ${isCurrentlySuspended ? "activated" : "suspended"}` });
      fetchAdminsData();
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
  };

  const handleResetAdminPassword = async (assignmentId: string, email: string) => {
    if (!confirm(`Reset initial access and generate a new temporary password for ${email}?`)) return;
    try {
      const res = await fetch(`/api/ams/operations/admins/${assignmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId,
          action: "reset_initial_access"
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || "Failed to reset password");
      setProvisionedAdmin({
        email,
        password: data.temporaryPassword,
        name: email
      });
      setCopiedPassword(false);
      setMessage({ type: "success", text: `Initial temporary access credential reset for ${email}` });
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
  };

  const handleRevokeAdmin = async (assignmentId: string, email: string) => {
    if (!confirm(`Revoke administrative access for ${email}? This action cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/ams/operations/admins/${assignmentId}?institutionId=${institutionId}`, {
        method: "DELETE"
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || "Failed to revoke admin");
      setMessage({ type: "success", text: `Revoked administrative access for ${email}` });
      fetchAdminsData();
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
  };

  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleUserId) return;
    setMessage(null);
    try {
      const res = await fetch(`/api/ams/governance/roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId,
          targetUserId: newRoleUserId,
          role: newRoleType,
          department: newRoleDept || undefined,
          validUntil: newRoleValidUntil ? new Date(newRoleValidUntil).toISOString() : undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to assign role");
      setMessage({ type: "success", text: `Successfully assigned role ${newRoleType}` });
      setShowAssignModal(false);
      setNewRoleUserId("");
      setNewRoleDept("");
      fetchRolesData();
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
  };

  const handleRevokeRole = async (roleId: string) => {
    if (!confirm("Revoke this delegated role assignment?")) return;
    try {
      const res = await fetch(`/api/ams/governance/roles/${roleId}?institutionId=${institutionId}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Failed to revoke role");
      }
      setMessage({ type: "success", text: "Role assignment revoked" });
      fetchRolesData();
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
  };

  // Filtered administrators
  const filteredAdmins = institutionAdmins.filter((adm) => {
    const isSuper = adm.role === "SUPER_ACADEMIC_ADMIN" || Boolean(adm.is_super_academic_admin);
    const isBranch = adm.role === "BRANCH_ADMIN" || adm.role_tier === "BRANCH_ADMIN";
    const isAcademic = adm.role === "ACADEMIC_ADMIN" || adm.role_tier === "ACADEMIC_ADMIN";
    const progName = adm.programName || adm.program_name || "";

    const matchesSearch =
      adminSearch === "" ||
      adm.name?.toLowerCase().includes(adminSearch.toLowerCase()) ||
      adm.email?.toLowerCase().includes(adminSearch.toLowerCase()) ||
      progName.toLowerCase().includes(adminSearch.toLowerCase());
    const matchesRole =
      adminFilterRole === "" ||
      (adminFilterRole === "SUPER" && isSuper) ||
      (adminFilterRole === "BRANCH" && isBranch) ||
      (adminFilterRole === "ACADEMIC" && isAcademic);
    return matchesSearch && matchesRole;
  });

  const tabOptions = [
    { id: "admins" as UsersAccessTab, label: "Administrators & Branch Admins", icon: UserCog },
    { id: "roles" as UsersAccessTab, label: "Delegated Roles (HODs)", icon: Shield },
    { id: "users" as UsersAccessTab, label: "Academic Users Directory", icon: Users },
  ];
  const activeTabOption = tabOptions.find((t) => t.id === activeTab) || tabOptions[0];
  const ActiveTabIcon = activeTabOption.icon;

  return (
    <div className="space-y-6 pb-12 w-full max-w-full">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 md:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 w-full relative z-20">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 uppercase tracking-wider mb-1">
            <UserCog className="w-4 h-4 shrink-0" />
            <span>Administrative Governance & Access Control</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900 truncate">
            Admin Management
          </h1>
          <p className="text-xs md:text-sm text-slate-500 mt-1 leading-relaxed">
            Appoint branch administrators for specific academic programs, configure permission scopes, and delegate authority.
          </p>
        </div>

        {/* Phone View: Dropdown Button to select one tab at once with dropdown arrow beside it */}
        <div className="block md:hidden w-full relative">
          <button
            type="button"
            onClick={() => setShowTabDropdown((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 transition-colors shadow-xs cursor-pointer"
          >
            <div className="flex items-center gap-2.5 truncate">
              <ActiveTabIcon className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="truncate">{activeTabOption.label}</span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                showTabDropdown ? "rotate-180 text-indigo-600" : ""
              }`}
            />
          </button>

          {showTabDropdown && (
            <>
              {/* Overlay backdrop to dismiss on click outside */}
              <div
                className="fixed inset-0 z-30"
                onClick={() => setShowTabDropdown(false)}
              />
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1 animate-in fade-in duration-150">
                {tabOptions.map((opt) => {
                  const Icon = opt.icon;
                  const isSelected = activeTab === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(opt.id);
                        setShowTabDropdown(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-indigo-50 text-indigo-700 font-semibold"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className={`w-4 h-4 ${isSelected ? "text-indigo-600" : "text-slate-400"}`} />
                        <span>{opt.label}</span>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Desktop View: Horizontal Tabs */}
        <div className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
          <button
            onClick={() => setActiveTab("admins")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "admins"
                ? "bg-white text-indigo-700 font-semibold shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <UserCog className="w-3.5 h-3.5" />
            <span>Administrators & Branch Admins</span>
          </button>
          <button
            onClick={() => setActiveTab("roles")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "roles"
                ? "bg-white text-indigo-700 font-semibold shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Delegated Roles</span>
          </button>
          <button
            onClick={() => setActiveTab("users")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "users"
                ? "bg-white text-indigo-700 font-semibold shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Academic Users Directory</span>
          </button>
        </div>
      </div>

      {/* Alert Notification */}
      {message && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between text-xs md:text-sm ${
            message.type === "success"
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-rose-50 text-rose-800 border border-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 1: ACADEMIC USERS (Directory, Add Individual, Bulk Import) */}
      {/* ==================================================================== */}
      {activeTab === "users" && (
        <div>
          <AcademicUsersManager institutionId={institutionId} />
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: ADMINISTRATORS & ROLES */}
      {/* ==================================================================== */}
      {activeTab === "admins" && (
        <div className="space-y-4">
          {/* Provisioned Administrator Credentials Alert Card */}
          {provisionedAdmin && provisionedAdmin.password && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                  <Lock className="w-4 h-4 text-emerald-600" />
                  <span>Administrator Credentials Generated</span>
                </div>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Credentials for <strong>{provisionedAdmin.email}</strong> to sign in at <code className="bg-emerald-100 px-1 py-0.5 rounded text-emerald-900 font-mono">/ams/login</code>
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-xs text-slate-500 font-medium">Temporary Password:</span>
                  <code className="bg-white border border-emerald-300 px-2 py-1 rounded text-xs font-mono font-bold text-emerald-900 select-all">
                    {provisionedAdmin.password}
                  </code>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start md:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(provisionedAdmin.password || "");
                    setCopiedPassword(true);
                    setTimeout(() => setCopiedPassword(false), 2000);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {copiedPassword ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedPassword ? "Copied!" : "Copy Password"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setProvisionedAdmin(null)}
                  className="p-1.5 text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Controls Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 w-full max-w-full overflow-hidden">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 max-w-xl">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search administrator by name or email..."
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <select
                value={adminFilterRole}
                onChange={(e) => setAdminFilterRole(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-slate-700"
              >
                <option value="">All Roles</option>
                <option value="SUPER">Super Academic Admin</option>
                <option value="BRANCH">Branch Admin</option>
                <option value="ACADEMIC">Academic Admin</option>
              </select>

              <button
                onClick={fetchAdminsData}
                className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-slate-50 rounded-lg border border-slate-200"
                title="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAdmins ? "animate-spin" : ""}`} />
              </button>
            </div>

            {/* Appoint Administrator Button (Super Academic Admin Only) */}
            {isSuperAdmin && (
              <button
                onClick={() => setShowAdminModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 transition-colors shadow-xs cursor-pointer self-start md:self-auto"
              >
                <Plus className="w-4 h-4" />
                <span>Appoint Administrator</span>
              </button>
            )}
          </div>

          {/* Administrators Container */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs md:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Administrator</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Branch / Scope</th>
                    <th className="py-3 px-4">Visibility</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAdmins.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-slate-400">
                        {loadingAdmins ? "Loading administrators..." : "No administrators found."}
                      </td>
                    </tr>
                  ) : (
                    filteredAdmins.map((adm) => {
                      const isSuper = adm.role === "SUPER_ACADEMIC_ADMIN" || Boolean(adm.is_super_academic_admin);
                      const isBranch = adm.role === "BRANCH_ADMIN" || adm.role_tier === "BRANCH_ADMIN";
                      const progName = adm.programName || adm.program_name;
                      const allowedMods = adm.allowedModules || adm.allowed_modules || [];
                      const visMode = adm.userVisibilityMode || adm.user_visibility_mode || "OWN_BRANCH";
                      const isSelf = (user?.email && adm.email && user.email.toLowerCase() === adm.email.toLowerCase()) ||
                                     (user?.id && (adm.userId === user.id || adm.user_id === user.id));
                      const isExpanded = Boolean(expandedAdminIds[adm.id]);
                      const normStatus = (adm.status || "ACTIVE").toUpperCase();
                      const isActive = normStatus === "ACTIVE";
                      const isSuspended = normStatus === "SUSPENDED";

                      return (
                        <React.Fragment key={adm.id}>
                          <tr
                            onClick={() => toggleAdminExpand(adm.id)}
                            className="hover:bg-slate-50/80 transition-colors cursor-pointer select-none border-b border-slate-100"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-slate-900">{adm.name || "Administrator"}</div>
                              <div className="text-xs text-slate-500">{adm.email}</div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {isSuper ? (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                                  SUPER ACADEMIC ADMIN
                                </span>
                              ) : isBranch ? (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  BRANCH ADMIN
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                  ACADEMIC ADMIN
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                              {isSuper ? (
                                <span className="text-slate-600 font-medium italic">University-Wide</span>
                              ) : progName ? (
                                <span className="font-medium text-slate-800">{progName}</span>
                              ) : (
                                <span className="text-slate-400">Not Assigned</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                  visMode === "ALL_UNIVERSITY" || isSuper
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {isSuper || visMode === "ALL_UNIVERSITY"
                                  ? "All University"
                                  : "Own Branch"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                              {isActive ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Active
                                </span>
                              ) : isSuspended ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                  Suspended
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                  Pending Activation
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap text-xs">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleAdminExpand(adm.id);
                                }}
                                className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                                title={isExpanded ? "Hide rest of details" : "Show rest of details"}
                              >
                                <span className="text-[11px] font-medium text-slate-400">
                                  {isExpanded ? "Hide" : "Details"}
                                </span>
                                <ChevronDown
                                  className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${
                                    isExpanded ? "rotate-180 text-indigo-600" : ""
                                  }`}
                                />
                              </button>
                            </td>
                          </tr>

                          {/* Expanded Rest of Details */}
                          {isExpanded && (
                            <tr className="bg-slate-50/70 border-b border-slate-200">
                              <td colSpan={6} className="px-6 py-4">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-white rounded-xl border border-slate-200 shadow-2xs">
                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
                                      Allowed Modules
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {isSuper ? (
                                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                                          All Modules Enabled
                                        </span>
                                      ) : Array.isArray(allowedMods) && allowedMods.length > 0 ? (
                                        allowedMods.map((m: string) => (
                                          <span
                                            key={m}
                                            className="px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-100"
                                          >
                                            {m.replace(/_/g, " ")}
                                          </span>
                                        ))
                                      ) : (
                                        <span className="text-xs text-slate-400">Default Modules</span>
                                      )}
                                    </div>
                                  </div>

                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
                                      Onboarding & Access
                                    </p>
                                    {adm.isTemporaryPassword ? (
                                      <span className="px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1.5 w-fit">
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                        Password Setup Required
                                      </span>
                                    ) : (
                                      <span className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 w-fit">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                        Onboarding Completed
                                      </span>
                                    )}
                                  </div>

                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
                                      Administrative Actions
                                    </p>
                                    {isSuper ? (
                                      <span className="text-xs text-slate-400 font-medium italic">Root Protected</span>
                                    ) : isSelf ? (
                                      <span className="text-xs text-slate-400 font-medium italic">Current Account</span>
                                    ) : isSuperAdmin ? (
                                      <div className="flex flex-wrap items-center gap-2">
                                        {adm.isTemporaryPassword && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleResetAdminPassword(adm.id, adm.email);
                                            }}
                                            className="px-2.5 py-1 rounded border border-amber-200 text-amber-700 hover:bg-amber-50 text-xs font-medium cursor-pointer"
                                            title="Reset initial access credential"
                                          >
                                            Reset Initial Access
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleSuspendAdmin(adm.id, adm.status || "ACTIVE");
                                          }}
                                          className={`px-2.5 py-1 rounded border text-xs font-medium cursor-pointer transition-colors ${
                                            adm.status === "SUSPENDED"
                                              ? "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                              : "border-slate-200 text-slate-600 hover:bg-slate-100"
                                          }`}
                                        >
                                          {adm.status === "SUSPENDED" ? "Activate" : "Suspend"}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleRevokeAdmin(adm.id, adm.email);
                                          }}
                                          className="px-2.5 py-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-medium cursor-pointer"
                                        >
                                          Revoke
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-slate-400 text-xs">-</span>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Phone View: Clean Accordion without Horizontal Scrolling */}
            <div className="block md:hidden divide-y divide-slate-100">
              {filteredAdmins.length === 0 ? (
                <div className="p-6 text-center text-slate-400 text-xs">
                  {loadingAdmins ? "Loading administrators..." : "No administrators found."}
                </div>
              ) : (
                filteredAdmins.map((adm) => {
                  const isSuper = adm.role === "SUPER_ACADEMIC_ADMIN" || Boolean(adm.is_super_academic_admin);
                  const isBranch = adm.role === "BRANCH_ADMIN" || adm.role_tier === "BRANCH_ADMIN";
                  const progName = adm.programName || adm.program_name;
                  const allowedMods = adm.allowedModules || adm.allowed_modules || [];
                  const visMode = adm.userVisibilityMode || adm.user_visibility_mode || "OWN_BRANCH";
                  const isSelf = (user?.email && adm.email && user.email.toLowerCase() === adm.email.toLowerCase()) ||
                                 (user?.id && (adm.userId === user.id || adm.user_id === user.id));
                  const isExpanded = Boolean(expandedAdminIds[adm.id]);
                  const isActive = adm.status === "ACTIVE";

                  return (
                    <div key={adm.id} className="transition-colors hover:bg-slate-50/50">
                      {/* Header Row: Indicator Circle, Name, Email ID, Dropdown Arrow */}
                      <div
                        onClick={() => toggleAdminExpand(adm.id)}
                        className="p-3.5 flex items-center justify-between gap-3 cursor-pointer select-none"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Sign / Circle: Green for active, Red for inactive/suspended */}
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              isActive
                                ? "bg-emerald-500 ring-4 ring-emerald-100"
                                : "bg-rose-500 ring-4 ring-rose-100"
                            }`}
                            title={isActive ? "Active User" : "Inactive / Suspended User"}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 text-xs sm:text-sm truncate">
                              {adm.name || "Administrator"}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {adm.email}
                            </div>
                          </div>
                        </div>

                        {/* Dropdown Arrow */}
                        <div className="flex items-center gap-1.5 shrink-0 text-slate-400">
                          <span className="text-[10px] font-medium text-slate-400">
                            {isExpanded ? "Hide" : "View"}
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${
                              isExpanded ? "rotate-180 text-indigo-600" : ""
                            }`}
                          />
                        </div>
                      </div>

                      {/* Dropdown Expanded Details */}
                      {isExpanded && (
                        <div className="px-3.5 pb-3.5 pt-1 bg-slate-50/80 border-t border-slate-100 space-y-2.5 text-xs animate-in fade-in duration-150">
                          <div className="grid grid-cols-2 gap-2 pt-1.5">
                            <div>
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-0.5">
                                Role
                              </span>
                              {isSuper ? (
                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                                  SUPER ACADEMIC ADMIN
                                </span>
                              ) : isBranch ? (
                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  BRANCH ADMIN
                                </span>
                              ) : (
                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                  ACADEMIC ADMIN
                                </span>
                              )}
                            </div>

                            <div>
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-0.5">
                                Status
                              </span>
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                  adm.status === "PENDING_ACTIVATION"
                                    ? "bg-amber-50 text-amber-700 border border-amber-200"
                                    : isActive
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : "bg-rose-50 text-rose-700 border border-rose-200"
                                }`}
                              >
                                {adm.status === "PENDING_ACTIVATION" ? "Pending Activation" : (adm.status || "ACTIVE")}
                              </span>
                            </div>
                          </div>

                          <div>
                            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-0.5">
                              Branch / Scope
                            </span>
                            <span className="text-slate-800 font-medium text-xs">
                              {isSuper ? "University-Wide" : progName || "Not Assigned"}
                            </span>
                          </div>

                          <div>
                            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-0.5">
                              Visibility
                            </span>
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                visMode === "ALL_UNIVERSITY" || isSuper
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {isSuper || visMode === "ALL_UNIVERSITY" ? "All University" : "Own Branch"}
                            </span>
                          </div>

                          <div>
                            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                              Allowed Modules
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {isSuper ? (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
                                  All Modules Enabled
                                </span>
                              ) : Array.isArray(allowedMods) && allowedMods.length > 0 ? (
                                allowedMods.map((m: string) => (
                                  <span
                                    key={m}
                                    className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-white text-slate-700 border border-slate-200"
                                  >
                                    {m.replace(/_/g, " ")}
                                  </span>
                                ))
                              ) : (
                                <span className="text-slate-400">Default Modules</span>
                              )}
                            </div>
                          </div>

                          {/* Action Buttons */}
                          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-1.5 flex-wrap">
                            {isSuper ? (
                              <span className="text-[11px] text-slate-400 font-medium italic">Root Protected</span>
                            ) : isSelf ? (
                              <span className="text-[11px] text-slate-400 font-medium italic">Current Account</span>
                            ) : isSuperAdmin ? (
                              <>
                                {adm.isTemporaryPassword && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleResetAdminPassword(adm.id, adm.email);
                                    }}
                                    className="px-2.5 py-1 rounded border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold cursor-pointer"
                                  >
                                    Reset Initial Access
                                  </button>
                                )}
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSuspendAdmin(adm.id, adm.status || "ACTIVE");
                                  }}
                                  className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-medium cursor-pointer"
                                >
                                  {adm.status === "SUSPENDED" ? "Activate" : "Suspend"}
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRevokeAdmin(adm.id, adm.email);
                                  }}
                                  className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
                                >
                                  Revoke
                                </button>
                              </>
                            ) : (
                              <span className="text-slate-400 text-xs">-</span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: DELEGATED ROLES (HOD, Program Coordinator, Project Coordinator) */}
      {/* ==================================================================== */}
      {activeTab === "roles" && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Delegated Academic Authorities</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assigned department heads, cycle coordinators, and project leaders with scoped administrative access.
                </p>
              </div>
              {isSuperAdmin && (
                <button
                  onClick={() => setShowAssignModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Assign Authority</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">User</th>
                    <th className="py-2.5 px-3">Scope / Scope ID</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        {loadingRoles ? "Loading delegated roles..." : "No delegated roles assigned yet."}
                      </td>
                    </tr>
                  ) : (
                    roles.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          <span className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 font-mono">
                            {r.role}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-800 font-medium">{r.userName || r.user_id}</div>
                          {r.userEmail && <div className="text-[11px] text-slate-500">{r.userEmail}</div>}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {r.department ? `Department: ${r.department}` : r.program_id ? `Program: ${r.program_id}` : r.cycle_id ? `Cycle: ${r.cycle_id}` : "Institution"}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${r.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {isSuperAdmin && (
                            <button
                              onClick={() => handleRevokeRole(r.id)}
                              className="text-rose-600 hover:text-rose-800 text-xs font-medium cursor-pointer"
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: APPOINT ADMINISTRATOR */}
      {/* ==================================================================== */}
      {showAdminModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Appoint Administrator</h2>
              <button
                onClick={() => setShowAdminModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAdmin} className="mt-4 space-y-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  placeholder="admin@kiit.ac.in"
                  value={adminForm.targetEmail}
                  onChange={(e) => setAdminForm({ ...adminForm, targetEmail: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>


              <div>
                <label className="block font-medium text-slate-700 mb-1">Display Name</label>
                <input
                  type="text"
                  placeholder="Dr. Jane Smith"
                  value={adminForm.targetName}
                  onChange={(e) => setAdminForm({ ...adminForm, targetName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Admin Role Tier *</label>
                <select
                  value={adminForm.adminType}
                  onChange={(e) => setAdminForm({ ...adminForm, adminType: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="BRANCH_ADMIN">Branch Admin (Scoped to Program)</option>
                  <option value="ACADEMIC_ADMIN">Academic Admin (Institution-Level Operations)</option>
                </select>
              </div>

              {adminForm.adminType === "BRANCH_ADMIN" && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Branch Program *</label>
                  <select
                    required
                    value={adminForm.programId}
                    onChange={(e) => setAdminForm({ ...adminForm, programId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">-- Select Academic Program --</option>
                    {institutionPrograms.map((prog) => (
                      <option key={prog.id} value={prog.id}>
                        {prog.name} ({prog.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">Directory Visibility Mode</label>
                <select
                  value={adminForm.userVisibilityMode}
                  onChange={(e) => setAdminForm({ ...adminForm, userVisibilityMode: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="OWN_BRANCH">Own Branch (Branch Students and Faculty only)</option>
                  <option value="ALL_UNIVERSITY">All University (University-Wide Search)</option>
                </select>
              </div>

              {/* Visually Grouped Module Checkboxes (Prompt Section 19) */}
              <div>
                <label className="block font-medium text-slate-700 mb-2">
                  Allowed Functional Modules
                </label>
                <div className="space-y-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                  {/* Group 1: Academic Setup */}
                  <div>
                    <div className="font-semibold text-slate-800 uppercase tracking-wider text-[10px] mb-1.5 text-indigo-700">
                      Academic Setup
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { key: "ACADEMIC_CYCLES", label: "Academic Cycles" },
                        { key: "STUDENTS_FACULTY", label: "Students & Faculty" },
                        { key: "FACULTY_CAPACITY", label: "Faculty Capacity" }
                      ].map((mod) => (
                        <label key={mod.key} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={adminForm.allowedModules.includes(mod.key)}
                            onChange={() => toggleModule(mod.key)}
                            className="rounded text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="text-slate-700">{mod.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Group 2: Project Operations */}
                  <div className="pt-2 border-t border-slate-200/60">
                    <div className="font-semibold text-slate-800 uppercase tracking-wider text-[10px] mb-1.5 text-indigo-700">
                      Project Operations
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={adminForm.allowedModules.includes("PROJECTS")}
                          onChange={() => toggleModule("PROJECTS")}
                          className="rounded text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="text-slate-700">Projects & Supervisors</span>
                      </label>
                    </div>
                  </div>

                  {/* Group 3: Evaluation */}
                  <div className="pt-2 border-t border-slate-200/60">
                    <div className="font-semibold text-slate-800 uppercase tracking-wider text-[10px] mb-1.5 text-indigo-700">
                      Evaluation & Moderation
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { key: "PANELS", label: "Panels & Scheduling" },
                        { key: "EVALUATIONS", label: "Evaluations & Rubrics" },
                        { key: "RESULTS", label: "Results & Moderation" }
                      ].map((mod) => (
                        <label key={mod.key} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={adminForm.allowedModules.includes(mod.key)}
                            onChange={() => toggleModule(mod.key)}
                            className="rounded text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="text-slate-700">{mod.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Group 4: Quality & Reporting */}
                  <div className="pt-2 border-t border-slate-200/60">
                    <div className="font-semibold text-slate-800 uppercase tracking-wider text-[10px] mb-1.5 text-indigo-700">
                      Academic Quality & Reporting
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { key: "OBE", label: "OBE Attainment" },
                        { key: "REPORTS", label: "Reports & Exports" }
                      ].map((mod) => (
                        <label key={mod.key} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={adminForm.allowedModules.includes(mod.key)}
                            onChange={() => toggleModule(mod.key)}
                            className="rounded text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="text-slate-700">{mod.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowAdminModal(false)}
                  className="px-3.5 py-2 text-xs md:text-sm text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adminSubmitting}
                  className="px-4 py-2 text-xs md:text-sm bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {adminSubmitting ? "Appointing..." : "Appoint Administrator"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: ASSIGN DELEGATED ROLE */}
      {/* ==================================================================== */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base md:text-lg font-bold text-slate-900">Assign Institutional Delegated Role</h3>
              <button
                onClick={() => setShowAssignModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAssignRole} className="space-y-3 text-xs md:text-sm">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Target User ID or Auth UUID *</label>
                <input
                  type="text"
                  required
                  value={newRoleUserId}
                  onChange={(e) => setNewRoleUserId(e.target.value)}
                  placeholder="e.g. b4da4c9e-1286-4520-a6c2-4e9cd6992946"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Delegated Role *</label>
                <select
                  value={newRoleType}
                  onChange={(e) => setNewRoleType(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="BRANCH_ADMIN">Branch Admin (Scoped Branch Administrator)</option>
                  <option value="HOD">HOD (Department Oversight)</option>
                  <option value="PROGRAM_COORDINATOR">Program Coordinator (OBE & Programs)</option>
                  <option value="PROJECT_COORDINATOR">Project Coordinator (Project Operations)</option>
                  <option value="EXAMINATION_AUTHORITY">Examination Authority (Moderation/Publication)</option>
                </select>
              </div>

              {(newRoleType === "HOD" || newRoleType === "BRANCH_ADMIN") && (
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Department</label>
                  <input
                    type="text"
                    value={newRoleDept}
                    onChange={(e) => setNewRoleDept(e.target.value)}
                    placeholder="e.g. CSE"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Valid Until (Optional Expiration)</label>
                <input
                  type="date"
                  value={newRoleValidUntil}
                  onChange={(e) => setNewRoleValidUntil(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowAssignModal(false)}
                  className="px-3.5 py-2 text-xs md:text-sm text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs md:text-sm bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 cursor-pointer shadow-xs"
                >
                  Confirm Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
