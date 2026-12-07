"use client";
import React, { useState, useRef, useEffect, useCallback, memo } from "react";
import { 
  Layers, BookOpen, Users, Award, Briefcase, 
  Clock, FileSpreadsheet, Download, Mail, Building2, 
  UserCog, History, LogOut, ArrowLeft, Menu, X, 
  Calendar, ShieldCheck, GraduationCap, Shield, Palette, Globe
} from "lucide-react";
import Link from "next/link";
import { useTenantBranding } from "@/components/branding/TenantBrandingProvider";
import { browserBrandingAssetUrl } from "@/lib/branding/browser-asset-url";

export type TenantTab = 
  | "dashboard" 
  | "admins" 
  | "cycles" 
  | "students-faculty" 
  | "expertise" 
  | "faculty" 
  | "schemes" 
  | "projects" 
  | "roster" 
  | "reports" 
  | "exports" 
  | "eval-policies" 
  | "evaluators" 
  | "evaluator-assignments" 
  | "eval-panels" 
  | "eval-results" 
  | "eval-moderation" 
  | "obe-outcomes" 
  | "compliance"
  | "branding";

interface NavItem {
  id: string;
  label: string;
  icon: any;
}

interface NavSection {
  section: string;
  items: NavItem[];
}

// Static Institution Admin Navigation (Executive university oversight + full academic authority)
const INSTITUTION_ADMIN_NAV: NavSection[] = [
  {
    section: "OVERVIEW",
    items: [
      { id: "dashboard", label: "Dashboard", icon: Layers }
    ]
  },
  {
    section: "ACADEMIC GOVERNANCE",
    items: [
      { id: "admins", label: "Admin Management", icon: UserCog },
      { id: "cycles", label: "Academic Cycles", icon: BookOpen },
      { id: "schemes", label: "Evaluation Schemes", icon: Award },
      { id: "students-faculty", label: "Students & Faculty", icon: Users },
      { id: "expertise", label: "Faculty Expertise", icon: Users },
      { id: "faculty", label: "Faculty Capacity", icon: Users },
      { id: "projects", label: "Projects Oversight", icon: Briefcase },
      { id: "roster", label: "Roster Requests", icon: Clock },
    ]
  },
  {
    section: "EVALUATION GOVERNANCE",
    items: [
      { id: "eval-policies", label: "Evaluation Policies", icon: Award },
      { id: "evaluators", label: "Evaluators", icon: Users },
      { id: "evaluator-assignments", label: "Evaluator Assignments", icon: Briefcase },
      { id: "eval-panels", label: "Panels & Scheduling", icon: Calendar },
      { id: "eval-results", label: "Official Results", icon: Award },
      { id: "eval-moderation", label: "Moderation & Finalization", icon: ShieldCheck },
      { id: "obe-outcomes", label: "OBE & Accreditation", icon: GraduationCap }
    ]
  },
  {
    section: "REPORTS & COMPLIANCE",
    items: [
      { id: "reports", label: "Institutional Reports", icon: FileSpreadsheet },
      { id: "exports", label: "Data Exports", icon: Download },
      { id: "compliance", label: "Governance & Policies", icon: ShieldCheck },
    ]
  },
  {
    section: "UNIVERSITY SETTINGS",
    items: [
      { id: "branding", label: "University Branding", icon: Palette },
    ]
  }
];

// Static Academic / Branch Admin Navigation (Operational execution)
const ACADEMIC_ADMIN_NAV: NavSection[] = [
  {
    section: "OVERVIEW",
    items: [
      { id: "dashboard", label: "Dashboard", icon: Layers }
    ]
  },
  {
    section: "ACADEMIC OPERATIONS",
    items: [
      { id: "cycles", label: "My Academic Cycles", icon: BookOpen },
      { id: "students-faculty", label: "Students & Faculty", icon: Users },
      { id: "expertise", label: "Faculty Expertise", icon: Users },
      { id: "faculty", label: "Faculty Capacity", icon: Users },
      { id: "schemes", label: "Evaluation Schemes", icon: Award },
      { id: "projects", label: "Allocated Projects", icon: Briefcase },
      { id: "roster", label: "Roster Change Requests", icon: Clock },
    ]
  },
  {
    section: "EVALUATION GOVERNANCE",
    items: [
      { id: "eval-policies", label: "Evaluation Policies", icon: Award },
      { id: "evaluators", label: "Evaluators", icon: Users },
      { id: "evaluator-assignments", label: "Evaluator Assignments", icon: Briefcase },
      { id: "eval-panels", label: "Panels & Scheduling", icon: Calendar },
      { id: "eval-results", label: "Official Results", icon: Award },
      { id: "eval-moderation", label: "Moderation & Finalization", icon: ShieldCheck },
      { id: "obe-outcomes", label: "OBE & Accreditation", icon: GraduationCap }
    ]
  },
  {
    section: "REPORTING",
    items: [
      { id: "reports", label: "Shared Reports", icon: FileSpreadsheet },
      { id: "exports", label: "Exports", icon: Download }
    ]
  }
];

interface SidebarContentProps {
  access: {
    isSuperAdmin: boolean;
    isAdmin: boolean;
    isInstitutionAdmin?: boolean;
    isSuperAcademicAdmin?: boolean;
    isBranchAdmin?: boolean;
    institutionName?: string | null;
    domain?: string | null;
    name?: string | null;
  };
  user: { email: string } | null;
  activeTab: TenantTab;
  branding: any;
  isInstAdmin: boolean;
  navSections: NavSection[];
  onNavClick: (id: string) => void;
  scrollRef?: React.Ref<HTMLDivElement>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
}

const SidebarContent = memo(function SidebarContent({
  access,
  user,
  activeTab,
  branding,
  isInstAdmin,
  navSections,
  onNavClick,
  scrollRef,
  onScroll,
}: SidebarContentProps) {
  const activeColor = branding?.primaryColor || "#10b981";

  return (
    <div className="flex flex-col h-full bg-[#ffffff] border-r border-[#e4e4e8] select-none">
      {/* Brand Header */}
      <div className="p-4 flex items-center gap-3 border-b border-[#e4e4e8] shrink-0">
        <img 
          src={browserBrandingAssetUrl(branding?.logoUrl) || "/skilllinkr-logo.png"} 
          alt="University Logo" 
          className="w-14 h-14 rounded-xl shadow-xs object-contain border border-[#e4e4e8] bg-white p-0.5 shrink-0" 
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.onerror = null;
            target.src = "/skilllinkr-logo.png";
          }}
        />
        <div className="min-w-0">
          <h1 className="font-bold text-base leading-none text-[#1a1a2e] truncate">
            {branding?.displayName || access.institutionName || "Tenant Portal"}
          </h1>
          <p 
            className="text-[11px] mt-1 font-semibold truncate"
            style={{ color: activeColor }}
          >
            {isInstAdmin 
              ? "Institution Admin" 
              : (access.isBranchAdmin ? "Branch Admin" : "Academic Admin")}
          </p>
        </div>
      </div>

      {/* Tenant Context Subheader */}
      <div className="px-4 py-2 bg-[#f7f7f9] border-b border-[#e4e4e8] shrink-0">
        <div className="flex items-center justify-between text-[11px] text-[#6b6b80]">
          <span className="font-medium">Tenant AMS:</span>
          <span className="font-mono text-[#1a1a2e] font-semibold">
            {branding?.shortName || (access.domain ? `${access.domain}` : "University Scope")}
          </span>
        </div>
      </div>

      {/* Navigation - Stable scroll container that never unmounts or resets */}
      <div 
        ref={scrollRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto p-3 space-y-4 custom-scrollbar"
      >
        {navSections.map((group, idx) => (
          <div key={group.section || idx}>
            <h3 className="text-[10px] font-bold uppercase tracking-wider mb-1.5 px-2.5 text-[#a1a1aa]">
              {group.section}
            </h3>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavClick(item.id)}
                    style={
                      isActive
                        ? {
                            backgroundColor: `${activeColor}15`,
                            color: activeColor,
                          }
                        : undefined
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      isActive 
                        ? "font-semibold" 
                        : "bg-transparent text-[#6b6b80] hover:bg-[#f7f7f9] hover:text-[#1a1a2e]"
                    }`}
                  >
                    <Icon 
                      className="w-4 h-4 shrink-0" 
                      style={isActive ? { color: activeColor } : undefined}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Co-Branding & User / Exit */}
      <div className="p-3 space-y-2 border-t border-[#e4e4e8] bg-[#f9fafb] shrink-0">
        <div className="px-3 py-1 flex items-center justify-between text-[10px] text-[#8e8ea0]">
          <span>Powered by</span>
          <span className="font-bold text-[#1a1a2e]">SkillLinkr</span>
        </div>
        <div className="px-3 py-1.5 border-t border-[#e4e4e8]/60">
          <p className="text-sm font-bold truncate text-[#1a1a2e]">{access.name || "Academic User"}</p>
          <p className="text-xs font-medium truncate text-[#6b6b80]">{user?.email}</p>
          <p 
            className="text-[10px] font-semibold mt-0.5 truncate"
            style={{ color: activeColor }}
          >
            {branding?.displayName || access.institutionName || "Authorized Institution"}
          </p>
        </div>
        <button 
          type="button"
          onClick={async () => {
            try {
              await fetch("/api/ams/auth/logout", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                signal: AbortSignal.timeout(3000),
              });
            } catch {
              // Still leave the current page if the local auth service is unavailable.
            } finally {
              window.location.replace("/ams/login");
            }
          }} 
          className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Log Out
        </button>
        <Link 
          href="/main/academic" 
          prefetch={false}
          className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg text-[#6b6b80] hover:bg-white hover:text-[#1a1a2e] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Main Portal
        </Link>
      </div>
    </div>
  );
});

interface TenantAmsShellProps {
  access: {
    isSuperAdmin: boolean;
    isAdmin: boolean;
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
  };
  user: { email: string } | null;
  activeTab: TenantTab;
  setActiveTab: (tab: TenantTab) => void;
  children: React.ReactNode;
}

export function TenantAmsShell({ access, user, activeTab, setActiveTab, children }: TenantAmsShellProps) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const { branding } = useTenantBranding();

  const isInstAdmin = Boolean(access.isInstitutionAdmin || access.isSuperAcademicAdmin);
  const navSections = isInstAdmin ? INSTITUTION_ADMIN_NAV : ACADEMIC_ADMIN_NAV;

  // Persist and restore desktop sidebar scroll position across navigation and reloads
  const desktopScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("ams_desktop_sidebar_scroll");
      if (saved && desktopScrollRef.current) {
        desktopScrollRef.current.scrollTop = Number(saved);
      }
    } catch {}
  }, []);

  const handleDesktopScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    try {
      sessionStorage.setItem("ams_desktop_sidebar_scroll", String(e.currentTarget.scrollTop));
    } catch {}
  }, []);

  const handleNavClick = useCallback((id: string) => {
    setActiveTab(id as TenantTab);
    setIsMobileOpen(false);
  }, [setActiveTab]);

  return (
    <div className="flex h-screen overflow-hidden text-[#1a1a2e] bg-[#F0F0F3]" data-theme="light">
      {/* Desktop Sidebar - Completely stable DOM element */}
      <aside className="hidden lg:block w-[264px] shrink-0 h-full border-r border-[#e4e4e8] bg-[#ffffff]">
        <SidebarContent
          access={access}
          user={user}
          activeTab={activeTab}
          branding={branding}
          isInstAdmin={isInstAdmin}
          navSections={navSections}
          onNavClick={handleNavClick}
          scrollRef={desktopScrollRef}
          onScroll={handleDesktopScroll}
        />
      </aside>

      {/* Mobile Drawer Backdrop */}
      {isMobileOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Mobile Drawer */}
      <aside 
        className={`fixed inset-y-0 left-0 w-[264px] z-50 lg:hidden transition-transform duration-300 bg-[#ffffff] ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="absolute top-4 right-4 z-10">
          <button 
            type="button"
            onClick={() => setIsMobileOpen(false)} 
            className="p-2 rounded-full text-[#6b6b80] bg-[#e4e4e8] hover:bg-[#d4d4d8] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="h-full">
          <SidebarContent
            access={access}
            user={user}
            activeTab={activeTab}
            branding={branding}
            isInstAdmin={isInstAdmin}
            navSections={navSections}
            onNavClick={handleNavClick}
          />
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Mobile Header */}
        <header className="lg:hidden flex items-center justify-between p-4 bg-[#ffffff] border-b border-[#e4e4e8]">
          <div className="flex items-center gap-3">
            <button onClick={() => setIsMobileOpen(true)} className="p-2 -ml-2 rounded-lg text-[#1a1a2e]">
              <Menu className="w-7 h-7" />
            </button>
            <div className="flex items-center gap-2">
              <img 
                src={browserBrandingAssetUrl(branding?.logoUrl) || "/skilllinkr-logo.png"} 
                alt="University Logo" 
                className="w-9 h-9 rounded-lg shadow-xs object-contain border border-[#e4e4e8] bg-white p-0.5 shrink-0" 
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.onerror = null;
                  target.src = "/skilllinkr-logo.png";
                }}
              />
              <span className="font-bold text-base text-[#1a1a2e] truncate">
                {branding?.displayName || access.institutionName || "Tenant AMS"}
              </span>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 md:p-8 custom-scrollbar w-full min-w-0">
          <div className="max-w-6xl mx-auto w-full min-w-0">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
