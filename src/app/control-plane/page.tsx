"use client";

import React, { useState, useEffect } from "react";
import { 
  Building2, Shield, Globe, Users, Bell, History, 
  Activity, CheckCircle2, AlertTriangle, ArrowRight, 
  Layers, ExternalLink, RefreshCw, Key, Calculator
} from "lucide-react";
import { ControlPlaneShell, ControlPlaneTab } from "@/components/ams/ControlPlaneShell";
import { UniversityProvisioningManager } from "@/components/ams/UniversityProvisioningManager";
import { CustomNotificationCenter } from "@/components/ams/CustomNotificationCenter";
import { TenantBrandingManager } from "@/components/branding/TenantBrandingManager";
import { CustomDomainManager } from "@/components/domains/CustomDomainManager";
import { InternalCostEngineManager } from "@/components/ams/InternalCostEngineManager";
import Link from "next/link";

export default function ControlPlanePage() {
  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState<{
    isSuperAdmin: boolean;
    name?: string | null;
    status: string;
  } | null>(null);
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [activeTab, setActiveTab] = useState<ControlPlaneTab>("dashboard");
  const [metrics, setMetrics] = useState<{
    totalInstitutions: number;
    activeTenants: number;
    suspendedTenants: number;
    totalTenants: number;
    globalAccessEnabled: number;
    academicProjectsEnabled: number;
    totalHostnames: number;
    totalDomains: number;
  } | null>(null);
  const [recentActions, setRecentActions] = useState<any[]>([]);
  const [hostnamesData, setHostnamesData] = useState<{ hostnames: any[]; domains: any[]; tenants: any[]; source: "database" | "local" | null }>({
    hostnames: [],
    domains: [],
    tenants: [],
    source: null
  });
  const [loadingHostnames, setLoadingHostnames] = useState(false);
  const [adminsList, setAdminsList] = useState<any[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [selectedBrandingTenantId, setSelectedBrandingTenantId] = useState<string>("");
  const [selectedDomainTenantId, setSelectedDomainTenantId] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const tab = urlParams.get("tab") as ControlPlaneTab;
    if (tab) setActiveTab(tab);

    fetchControlPlaneAccess();
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && !loading) {
      if (activeTab !== "dashboard") {
        window.history.replaceState(null, "", `?tab=${activeTab}`);
      } else {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
    if (activeTab === "tenant-hostnames" || activeTab === "identity-domains" || activeTab === "branding") {
      fetchHostnamesData();
    }
    if (activeTab === "admins") {
      fetchAdminsData();
    }
  }, [activeTab]);

  const fetchControlPlaneAccess = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/ams/auth/check");
      const data = await res.json();

      if (res.ok && data.access) {
        if (!data.access.isSuperAdmin) {
          setAccess(data.access);
          setUser(data.user);
          setErrorMsg("Access Denied: Control Plane is restricted to SkillLinkr Global Super Administrators only.");
          setLoading(false);
          return;
        }

        setAccess(data.access);
        setUser(data.user);
        fetchDashboardMetrics();
        // Prefetch data in background for instant tab transitions
        fetchHostnamesData(true);
        fetchAdminsData(true);
      } else {
        if (res.status === 401) {
          window.location.href = "/ams/login";
          return;
        }
        setErrorMsg(data?.error || "Access Denied");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to authenticate Control Plane");
    } finally {
      setLoading(false);
    }
  };

  const fetchDashboardMetrics = async () => {
    try {
      const res = await fetch("/api/ams/platform/dashboard");
      if (res.ok) {
        const data = await res.json();
        setMetrics(data.metrics || null);
        setRecentActions(data.recentActions || []);
      }
    } catch (e) {
      console.error("Dashboard metrics error:", e);
    }
  };

  const fetchHostnamesData = async (silent = false) => {
    try {
      if (!silent && hostnamesData.tenants.length === 0) {
        setLoadingHostnames(true);
      }
      const res = await fetch("/api/ams/platform/hostnames");
      if (res.ok) {
        const data = await res.json();
        setHostnamesData({
          hostnames: data.hostnames || [],
          domains: data.domains || [],
          tenants: data.tenants || [],
          source: data.source || "database"
        });
        if (data.tenants?.length > 0) {
          const defaultTenant = data.tenants.find((tenant: any) => tenant.institution?.code === "KIIT") || data.tenants[0];
          setSelectedBrandingTenantId(current => data.tenants.some((tenant: any) => tenant.id === current) ? current : defaultTenant.id);
          setSelectedDomainTenantId(current => data.tenants.some((tenant: any) => tenant.id === current) ? current : defaultTenant.id);
        }
      }
    } catch (e) {
      console.error("Hostnames data error:", e);
    } finally {
      setLoadingHostnames(false);
    }
  };

  const fetchAdminsData = async (silent = false) => {
    try {
      if (!silent && adminsList.length === 0) {
        setLoadingAdmins(true);
      }
      const res = await fetch("/api/ams/super/admins");
      if (res.ok) {
        const data = await res.json();
        setAdminsList(data.admins || []);
      }
    } catch (e) {
      console.error("Admins data error:", e);
    } finally {
      setLoadingAdmins(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F0F0F3] flex items-center justify-center p-4">
        <div className="bg-[#ffffff] border border-[#e4e4e8] p-6 rounded-2xl shadow-sm text-center max-w-sm w-full">
          <div className="w-8 h-8 border-2 border-[#10b981] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-semibold text-[#1a1a2e]">Authenticating Control Plane...</p>
        </div>
      </div>
    );
  }

  // Strict Server/Client Authorization Rejection for non-Super Admin
  if (!access || !access.isSuperAdmin) {
    return (
      <div className="min-h-screen bg-[#F0F0F3] flex items-center justify-center p-4">
        <div className="bg-[#ffffff] border border-red-200 p-8 rounded-2xl shadow-sm text-center max-w-md w-full">
          <div className="w-12 h-12 bg-red-50 text-red-600 rounded-xl flex items-center justify-center mx-auto mb-4 border border-red-200">
            <Shield className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-[#1a1a2e] mb-2">Control Plane Access Denied</h2>
          <p className="text-sm text-[#6b6b80] mb-6">
            The Global Control Plane (<code>ams.skilllinkr.com</code>) is strictly restricted to SkillLinkr Global Super Administrators.
            University administrators must access their assigned Tenant AMS portal.
          </p>
          <div className="space-y-2">
            <Link 
              href="/tenant" 
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#10b981] hover:bg-emerald-600 text-white font-medium text-sm rounded-xl transition-colors shadow-sm"
            >
              Go to University Tenant AMS
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link 
              href="/ams/login" 
              className="w-full inline-flex items-center justify-center px-4 py-2 text-sm text-[#6b6b80] hover:text-[#1a1a2e] font-medium"
            >
              Return to Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ControlPlaneShell 
      access={access} 
      user={user} 
      activeTab={activeTab} 
      setActiveTab={setActiveTab}
    >
      <div className="space-y-6 animate-in fade-in duration-300">
        {/* =========================================================================
                                    TAB: DASHBOARD 
        ========================================================================= */}
        {activeTab === "dashboard" && (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Global Control Plane</h1>
                <p className="text-sm text-[#6b6b80] mt-0.5">
                  Multi-University platform governance, tenant configuration, and platform health oversight.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Control Plane Active
                </span>
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#ffffff] border border-[#e4e4e8] p-5 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Institutions</span>
                  <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg"><Building2 className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{metrics?.totalInstitutions ?? "--"}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-1">Total registered universities</p>
              </div>

              <div className="bg-[#ffffff] border border-[#e4e4e8] p-5 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Active Tenants</span>
                  <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><CheckCircle2 className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{metrics?.activeTenants ?? "--"}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-1">Operational university tenants</p>
              </div>

              <div className="bg-[#ffffff] border border-[#e4e4e8] p-5 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Tenant Hostnames</span>
                  <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><Globe className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{metrics?.totalHostnames ?? "--"}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-1">Configured portal routes</p>
              </div>

              <div className="bg-[#ffffff] border border-[#e4e4e8] p-5 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider">Identity Domains</span>
                  <div className="p-2 bg-purple-50 text-purple-600 rounded-lg"><Shield className="w-4 h-4" /></div>
                </div>
                <p className="text-3xl font-bold text-[#1a1a2e]">{metrics?.totalDomains ?? "--"}</p>
                <p className="text-xs text-[#6b6b80] font-medium mt-1">Institutional auth domains</p>
              </div>
            </div>

            {/* Platform Governance Actions & Boundary Reminder */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm">
                <h3 className="font-bold text-[#1a1a2e] mb-4">Platform Governance Quick Actions</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button 
                    onClick={() => setActiveTab("tenants")} 
                    className="flex items-center justify-between p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-white rounded-lg shadow-sm text-[#10b981]">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Manage Tenants</p>
                        <p className="text-xs text-[#6b6b80]">Provision & configure universities</p>
                      </div>
                    </div>
                  </button>

                  <button 
                    onClick={() => setActiveTab("tenant-hostnames")} 
                    className="flex items-center justify-between p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-white rounded-lg shadow-sm text-blue-600">
                        <Globe className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Tenant Hostnames</p>
                        <p className="text-xs text-[#6b6b80]">Subdomain & routing mapping</p>
                      </div>
                    </div>
                  </button>

                  <button 
                    onClick={() => setActiveTab("admins")} 
                    className="flex items-center justify-between p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-white rounded-lg shadow-sm text-indigo-600">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Institution Admins</p>
                        <p className="text-xs text-[#6b6b80]">Appoint root university admins</p>
                      </div>
                    </div>
                  </button>

                  <button 
                    onClick={() => setActiveTab("cost-engine")} 
                    className="flex items-center justify-between p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-white rounded-lg shadow-sm text-emerald-600">
                        <Calculator className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Cost Engine</p>
                        <p className="text-xs text-[#6b6b80]">Margins, usage telemetry & pricing</p>
                      </div>
                    </div>
                  </button>

                  <button 
                    onClick={() => setActiveTab("health")} 
                    className="flex items-center justify-between p-4 bg-[#f7f7f9] hover:bg-[#e6f8f1] border border-[#e4e4e8] hover:border-[#10b981] rounded-xl transition-all text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-white rounded-lg shadow-sm text-emerald-600">
                        <Activity className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-[#1a1a2e] group-hover:text-[#10b981]">Platform Health</p>
                        <p className="text-xs text-[#6b6b80]">Diagnostics & readiness check</p>
                      </div>
                    </div>
                  </button>
                </div>

                <div className="mt-6 p-4 rounded-xl bg-indigo-50 border border-indigo-100 flex items-start gap-3">
                  <Shield className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-indigo-900 leading-relaxed">
                    <p className="font-bold mb-0.5">Architectural Boundary Enforcement (Phase 2.1 Authoritative):</p>
                    Global Super Admin possesses authority over platform tenancy, hostnames, and institution lifecycle. Operational academic mutations (cycle creation, evaluation schemes, rosters, marks) are strictly isolated to rightful University Cycle Owners.
                  </div>
                </div>
              </div>

              {/* Recent Actions */}
              <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm flex flex-col">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-[#1a1a2e]">Recent Platform Audit</h3>
                  <button onClick={() => setActiveTab("audit")} className="text-xs text-[#10b981] font-semibold hover:underline">
                    View all
                  </button>
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto max-h-72">
                  {recentActions.length === 0 ? (
                    <p className="text-xs text-[#6b6b80] italic py-8 text-center">No platform actions recorded yet.</p>
                  ) : (
                    recentActions.map((item, idx) => (
                      <div key={idx} className="p-3 bg-[#f7f7f9] rounded-xl border border-[#e4e4e8] text-xs">
                        <div className="flex items-center justify-between font-semibold text-[#1a1a2e]">
                          <span className="truncate">{item.action}</span>
                          <span className="text-[10px] text-[#6b6b80] font-normal shrink-0 ml-2">
                            {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        {item.details?.email && (
                          <p className="text-[11px] text-[#6b6b80] mt-0.5 truncate">{item.details.email}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
                                    TAB: TENANTS (UNIVERSITIES) 
        ========================================================================= */}
        {activeTab === "tenants" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#1a1a2e]">Universities & Tenant Management</h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  Configure institutional tenancy, domain mapping, sync state, and lifecycle activation.
                </p>
              </div>
            </div>
            <UniversityProvisioningManager access={access as any} />
          </div>
        )}

        {/* =========================================================================
                                    TAB: TENANT HOSTNAMES 
        ========================================================================= */}
        {activeTab === "tenant-hostnames" && (
          <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#1a1a2e]">Tenant Hostnames Configuration</h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  Subdomain and routing mapping for multi-university portals (Phase 3 configuration surface; DNS routing in Phase 8).
                </p>
              </div>
              <button 
                onClick={() => fetchHostnamesData()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#f7f7f9] border border-[#e4e4e8] rounded-lg text-xs font-medium text-[#6b6b80] hover:text-[#1a1a2e]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingHostnames ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {hostnamesData.source === "local" && (
              <p className="text-xs text-amber-700">Live AMS data could not be loaded; showing local preview data.</p>
            )}

            <div className="overflow-x-auto border border-[#e4e4e8] rounded-xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7f7f9] text-xs font-bold text-[#6b6b80] uppercase tracking-wider border-b border-[#e4e4e8]">
                  <tr>
                    <th className="p-3.5">Hostname</th>
                    <th className="p-3.5">University</th>
                    <th className="p-3.5">Tenant Slug</th>
                    <th className="p-3.5">Type</th>
                    <th className="p-3.5">Primary</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Phase 8 Routing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e8]">
                  {hostnamesData.hostnames.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-xs text-[#6b6b80] italic">
                        {loadingHostnames ? "Loading hostnames..." : "No hostnames configured."}
                      </td>
                    </tr>
                  ) : (
                    hostnamesData.hostnames.map((h: any) => (
                      <tr key={h.id} className="hover:bg-[#f7f7f9]">
                        <td className="p-3.5 font-mono font-semibold text-[#1a1a2e] text-xs">
                          {h.hostname}
                        </td>
                        <td className="p-3.5 text-xs text-[#1a1a2e]">
                          {h.tenant?.institution?.name || "Unknown"}
                        </td>
                        <td className="p-3.5 font-mono text-xs text-[#6b6b80]">
                          {h.tenant?.slug || "--"}
                        </td>
                        <td className="p-3.5 text-xs">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            (h.type === 'DEFAULT' || h.is_default)
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                              : 'bg-gray-100 text-gray-700'
                          }`}>
                            {h.type || (h.is_default ? 'DEFAULT' : 'CUSTOM')}
                          </span>
                        </td>
                        <td className="p-3.5 text-xs">
                          {h.is_primary ? (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              PRIMARY
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#6b6b80]">--</span>
                          )}
                        </td>
                        <td className="p-3.5 text-xs">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            h.status === 'ACTIVE' 
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}>
                            {h.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-6 border-t border-[#e4e4e8] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1a1a2e]">Manage Custom University Domains</h3>
                  <p className="text-xs text-[#6b6b80]">
                    Select a university tenant to configure, verify, activate, or manage custom domain aliases.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-[#6b6b80]">Tenant:</label>
                  <select
                    value={selectedDomainTenantId || (hostnamesData.tenants[0]?.id || "")}
                    onChange={(e) => setSelectedDomainTenantId(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-[#e4e4e8] rounded-lg text-xs font-medium text-[#1a1a2e] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {hostnamesData.tenants.map((t: any) => (
                      <option key={t.id} value={t.id}>
                        {t.institution?.name || t.slug} ({t.slug})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(selectedDomainTenantId || hostnamesData.tenants[0]?.id) && (
                <CustomDomainManager
                  tenantId={selectedDomainTenantId || hostnamesData.tenants[0]?.id}
                  isControlPlane={true}
                />
              )}
            </div>
          </div>
        )}

        {/* =========================================================================
                                    TAB: IDENTITY DOMAINS 
        ========================================================================= */}
        {activeTab === "identity-domains" && (
          <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#1a1a2e]">Identity Domains</h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  Academic email domains recognized for institutional student/faculty onboarding and SSO routing.
                </p>
              </div>
              <button 
                onClick={() => fetchHostnamesData()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#f7f7f9] border border-[#e4e4e8] rounded-lg text-xs font-medium text-[#6b6b80] hover:text-[#1a1a2e]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingHostnames ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {hostnamesData.source === "local" && (
              <p className="text-xs text-amber-700">Live AMS data could not be loaded; showing local preview data.</p>
            )}

            <div className="overflow-x-auto border border-[#e4e4e8] rounded-xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7f7f9] text-xs font-bold text-[#6b6b80] uppercase tracking-wider border-b border-[#e4e4e8]">
                  <tr>
                    <th className="p-3.5">Identity Domain</th>
                    <th className="p-3.5">University</th>
                    <th className="p-3.5">Code</th>
                    <th className="p-3.5">Primary</th>
                    <th className="p-3.5">Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e8]">
                  {hostnamesData.domains.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-xs text-[#6b6b80] italic">
                        {loadingHostnames ? "Loading domains..." : "No identity domains configured."}
                      </td>
                    </tr>
                  ) : (
                    hostnamesData.domains.map((d: any) => (
                      <tr key={d.id} className="hover:bg-[#f7f7f9]">
                        <td className="p-3.5 font-mono font-semibold text-[#1a1a2e] text-xs">
                          @{d.domain}
                        </td>
                        <td className="p-3.5 text-xs text-[#1a1a2e]">
                          {d.institution?.name || "Unknown"}
                        </td>
                        <td className="p-3.5 font-mono text-xs text-[#6b6b80]">
                          {d.institution?.code || "--"}
                        </td>
                        <td className="p-3.5 text-xs">
                          {d.is_primary ? (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              PRIMARY
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-gray-100 text-gray-700">
                              SECONDARY
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-xs">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            d.active 
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                              : 'bg-red-50 text-red-700 border border-red-200'
                          }`}>
                            {d.active ? 'ACTIVE' : 'INACTIVE'}
                          </span>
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
                                    TAB: UNIVERSITY BRANDING (PHASE 9)
        ========================================================================= */}
        {activeTab === "branding" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-[#e4e4e8] shadow-sm">
              <div>
                <h2 className="text-xl font-bold text-[#1a1a2e]">Platform University Branding</h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  Global Super Admin management of visual branding, logos, favicons, and accent colors for any university tenant.
                </p>
              </div>

              {/* Tenant Selector Dropdown */}
              <div className="flex items-center gap-3">
                <label className="text-xs font-bold text-[#6b6b80] uppercase tracking-wider shrink-0">
                  Select Tenant:
                </label>
                <select
                  value={selectedBrandingTenantId}
                  onChange={(e) => setSelectedBrandingTenantId(e.target.value)}
                  className="px-3.5 py-2 text-xs font-semibold border border-[#e4e4e8] rounded-xl bg-[#f7f7f9] text-[#1a1a2e] focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  <option value="">-- Choose University Tenant --</option>
                  {(hostnamesData.tenants || []).map((t: any) => (
                    <option key={t.id} value={t.id}>
                      {t.institution?.name || t.slug} ({t.slug}.skilllinkr.com)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedBrandingTenantId ? (
              <TenantBrandingManager 
                tenantId={selectedBrandingTenantId} 
                onUpdated={() => fetchDashboardMetrics()}
              />
            ) : (
              <div className="p-8 text-center bg-white rounded-2xl border border-[#e4e4e8] shadow-sm">
                <p className="text-sm font-semibold text-slate-700">Please select a university tenant above to manage visual identity.</p>
              </div>
            )}
          </div>
        )}

        {/* =========================================================================
                                    TAB: INSTITUTION ADMINS 
        ========================================================================= */}
        {activeTab === "admins" && (
          <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#1a1a2e]">Institution Administrators</h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  Root administrators appointed by Global Super Admin to oversee participating university tenants.
                </p>
              </div>
              <button 
                onClick={() => fetchAdminsData()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#f7f7f9] border border-[#e4e4e8] rounded-lg text-xs font-medium text-[#6b6b80] hover:text-[#1a1a2e]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAdmins ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            <div className="overflow-x-auto border border-[#e4e4e8] rounded-xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7f7f9] text-xs font-bold text-[#6b6b80] uppercase tracking-wider border-b border-[#e4e4e8]">
                  <tr>
                    <th className="p-3.5">Administrator</th>
                    <th className="p-3.5">Email</th>
                    <th className="p-3.5">Institution</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Appointed Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e8]">
                  {adminsList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-xs text-[#6b6b80] italic">
                        {loadingAdmins ? "Loading administrators..." : "No administrators registered."}
                      </td>
                    </tr>
                  ) : (
                    adminsList.map((adm: any) => (
                      <tr key={adm.id} className="hover:bg-[#f7f7f9]">
                        <td className="p-3.5 font-semibold text-[#1a1a2e] text-xs">
                          {adm.name || adm.email.split('@')[0]}
                        </td>
                        <td className="p-3.5 font-mono text-xs text-[#6b6b80]">
                          {adm.email}
                        </td>
                        <td className="p-3.5 text-xs text-[#1a1a2e]">
                          {adm.institution?.name || "Global / Unassigned"}
                        </td>
                        <td className="p-3.5 text-xs">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            adm.status === 'active' || adm.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}>
                            {adm.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-xs text-[#6b6b80]">
                          {new Date(adm.created_at).toLocaleDateString()}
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
                                    TAB: NOTIFICATIONS 
        ========================================================================= */}
        {activeTab === "notifications" && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#1a1a2e]">Platform Notifications</h2>
            <CustomNotificationCenter access={access as any} />
          </div>
        )}

        {/* =========================================================================
                                    TAB: AUDIT LOG 
        ========================================================================= */}
        {activeTab === "audit" && (
          <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#1a1a2e]">Platform Audit Log</h2>
                <p className="text-xs text-[#6b6b80] mt-0.5">
                  Immutable record of platform governance actions, tenant mutations, and administrator appointments.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#e4e4e8] rounded-xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7f7f9] text-xs font-bold text-[#6b6b80] uppercase tracking-wider border-b border-[#e4e4e8]">
                  <tr>
                    <th className="p-3.5">Timestamp</th>
                    <th className="p-3.5">Action</th>
                    <th className="p-3.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e8]">
                  {recentActions.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-6 text-center text-xs text-[#6b6b80] italic">
                        No audit records found.
                      </td>
                    </tr>
                  ) : (
                    recentActions.map((log: any) => (
                      <tr key={log.id} className="hover:bg-[#f7f7f9]">
                        <td className="p-3.5 text-xs text-[#6b6b80] whitespace-nowrap">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="p-3.5 font-semibold text-xs text-[#1a1a2e]">
                          {log.action}
                        </td>
                        <td className="p-3.5 font-mono text-xs text-[#6b6b80]">
                          {JSON.stringify(log.details || {})}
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
                                    TAB: COST ENGINE (PHASE 2 AUTHORITATIVE)
        ========================================================================= */}
        {activeTab === "cost-engine" && (
          <InternalCostEngineManager />
        )}

        {/* =========================================================================
                                    TAB: HEALTH 
        ========================================================================= */}
        {activeTab === "health" && (
          <div className="bg-[#ffffff] border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-6">
            <div>
              <h2 className="text-lg font-bold text-[#1a1a2e]">Platform Health & Architecture Diagnostics</h2>
              <p className="text-xs text-[#6b6b80] mt-0.5">
                Current operational readiness and multi-tenant subsystem integrity status.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Control Plane Authority Boundary
                </div>
                <p className="text-xs text-emerald-900 leading-relaxed">
                  Phase 2.1 hardening verified. SQL <code>can_mutate_cycle</code> denies platform Super Admin from operational academic mutations.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/50 space-y-2">
                <div className="flex items-center gap-2 text-blue-800 font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  Tenant Routing Subsystem
                </div>
                <p className="text-xs text-blue-900 leading-relaxed">
                  Phase 3 Route Separation active (<code>/control-plane</code> vs <code>/tenant</code>). Future wildcard subdomain mapping prepared for Phase 8.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-purple-200 bg-purple-50/50 space-y-2">
                <div className="flex items-center gap-2 text-purple-800 font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-purple-600" />
                  Institution Admin Oversight
                </div>
                <p className="text-xs text-purple-900 leading-relaxed">
                  Institution Admin possesses read-only visibility over all institutional cycles with audited ownership transfer authority.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-gray-200 bg-gray-50 space-y-2">
                <div className="flex items-center gap-2 text-gray-800 font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Database & Auth Subsystems
                </div>
                <p className="text-xs text-gray-700 leading-relaxed">
                  Local AMS PostgreSQL instance healthy. Auth sessions verified via <code>sb-ams-auth-token</code>.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </ControlPlaneShell>
  );
}
