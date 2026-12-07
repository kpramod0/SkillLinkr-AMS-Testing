"use client";
import React, { useState } from "react";
import { Calendar, ShieldCheck, GraduationCap, 
  Menu, X, Layers, BookOpen, Users, Award, 
  Briefcase, Clock, FileSpreadsheet, Download, Mail, 
  Building2, UserCog, History, LogOut, ArrowLeft
} from "lucide-react";
import Link from "next/link";


export type AmsTab = 
  | "dashboard" | "institutions" | "admins" | "cycles" | "students-faculty" | "projects" 
  | "audit" | "students" | "faculty" | "schemes" | "roster" 
  | "reports" | "exports" | "communications" | "users" | "expertise"
  | "eval-policies" | "evaluators" | "evaluator-assignments" | "eval-panels" | "eval-results" | "eval-moderation" | "obe-outcomes" | "operations" | "compliance";

interface AmsShellProps {
  access: { 
    isSuperAdmin: boolean; 
    isAdmin: boolean; 
    domain: string | null; 
    institutionName?: string | null; 
    status: string; 
    name?: string | null;
    isSuperAcademicAdmin?: boolean;
    isBranchAdmin?: boolean;
    branchScopeProgramId?: string | null;
    allowedModules?: string[] | null;
    userVisibilityMode?: string | null;
  };
  user: { email: string } | null;
  activeTab: AmsTab;
  setActiveTab: (tab: AmsTab) => void;
  children: React.ReactNode;
}

const TAB_MODULE_MAP: Record<string, string[]> = {
  "users": ["ACADEMIC_USERS", "STUDENTS_FACULTY"],
  "expertise": ["FACULTY_CAPACITY", "ACADEMIC_USERS", "STUDENTS_FACULTY"],
  "cycles": ["ACADEMIC_CYCLES"],
  "students-faculty": ["VERIFICATION_ELIGIBILITY", "STUDENTS_FACULTY"],
  "faculty": ["FACULTY_CAPACITY", "STUDENTS_FACULTY"],
  "schemes": ["EVALUATIONS"],
  "projects": ["PROJECTS"],
  "roster": ["PROJECTS"],
  "reports": ["REPORTS"],
  "eval-policies": ["EVALUATIONS"],
  "evaluators": ["EVALUATIONS"],
  "evaluator-assignments": ["EVALUATIONS"],
  "eval-panels": ["EVALUATIONS"],
  "eval-results": ["RESULTS", "EVALUATIONS"],
  "eval-moderation": ["RESULTS", "EVALUATIONS"],
  "obe-outcomes": ["OBE", "OBE_ACCREDITATION"],
  "exports": ["REPORTS"],
  "communications": ["REPORTS"]
};

export function AmsShell({ access, user, activeTab, setActiveTab, children }: AmsShellProps) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const superAdminNav = [
    { section: "OVERVIEW", items: [{ id: "dashboard", label: "Dashboard", icon: Layers }] },
    { section: "ADMINISTRATION", items: [
      { id: "institutions", label: "Institutions", icon: Building2 },
      { id: "users", label: "Users & Access", icon: Users }
    ]},
    { section: "EVALUATION GOVERNANCE", items: [
      { id: "eval-policies", label: "Evaluation Policies", icon: Award },
      { id: "evaluators", label: "Evaluators", icon: Users },
      { id: "evaluator-assignments", label: "Evaluator Assignments", icon: Briefcase },
      { id: "eval-panels", label: "Panels & Scheduling", icon: Calendar },
      { id: "eval-results", label: "Official Results", icon: Award },
      { id: "eval-moderation", label: "Moderation & Finalization", icon: ShieldCheck },
      { id: "obe-outcomes", label: "OBE & Accreditation", icon: GraduationCap }
    ]},
    { section: "GOVERNANCE", items: [
      { id: "operations", label: "Operations & Governance", icon: ShieldCheck },
      { id: "audit", label: "Audit Activity", icon: History }
    ]},
    { section: "GOVERNANCE & POLICIES", items: [
      { id: "compliance", label: "Governance & Policies", icon: ShieldCheck }
    ]}
  ];

  const academicAdminNav = [
    { section: "ADMINISTRATION", items: [
      { id: "users", label: "Users & Access", icon: Users }
    ]},
    { section: "OVERVIEW", items: [{ id: "dashboard", label: "Dashboard", icon: Layers }] },
    { section: "SETUP", items: [
      { id: "expertise", label: "Faculty Expertise", icon: Users },
      { id: "cycles", label: "Academic Cycles", icon: BookOpen },
      { id: "students-faculty", label: "Students & Faculty", icon: Users },
      { id: "faculty", label: "Faculty Capacity", icon: Users },
      { id: "schemes", label: "Evaluation Schemes", icon: Award }
    ]},
    { section: "OPERATIONS & GOVERNANCE", items: [
      { id: "operations", label: "Operations & Governance", icon: ShieldCheck },
      { id: "projects", label: "Projects", icon: Briefcase },
      { id: "roster", label: "Roster Requests", icon: Clock },
      { id: "reports", label: "Shared Reports", icon: FileSpreadsheet }
    ]},
    { section: "EVALUATION GOVERNANCE", items: [
      { id: "eval-policies", label: "Evaluation Policies", icon: Award },
      { id: "evaluators", label: "Evaluators", icon: Users },
      { id: "evaluator-assignments", label: "Evaluator Assignments", icon: Briefcase },
      { id: "eval-panels", label: "Panels & Scheduling", icon: Calendar },
      { id: "eval-results", label: "Official Results", icon: Award },
      { id: "eval-moderation", label: "Moderation & Finalization", icon: ShieldCheck },
      { id: "obe-outcomes", label: "OBE & Accreditation", icon: GraduationCap }
    ]},
    { section: "REPORTING", items: [
      { id: "exports", label: "Exports", icon: Download },
      { id: "communications", label: "Communications", icon: Mail }
    ]},
    { section: "GOVERNANCE & POLICIES", items: [
      { id: "compliance", label: "Governance & Policies", icon: ShieldCheck }
    ]}
  ];

  const filteredAcademicNav = (access.isSuperAdmin || access.isSuperAcademicAdmin || !access.allowedModules)
    ? academicAdminNav
    : academicAdminNav.map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.id === "dashboard" || item.id === "operations" || item.id === "compliance" || item.id === "users") return true;
        const req = TAB_MODULE_MAP[item.id];
        if (!req) return true;
        return req.some((m) => access.allowedModules?.includes(m));
      })
    })).filter((section) => section.items.length > 0);

  const navToUse = access.isSuperAdmin ? superAdminNav : filteredAcademicNav;

  const handleNavClick = (id: string) => {
    setActiveTab(id as AmsTab);
    setIsMobileOpen(false);
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full" style={{ backgroundColor: '#ffffff', borderRight: '1px solid #e4e4e8' }}>
      {/* Brand */}
      <div className="p-4 flex items-center gap-3" style={{ borderBottom: '1px solid #e4e4e8' }}>
        <img 
          src="/skilllinkr-logo.png" 
          alt="SkillLinkr Logo" 
          className="w-10 h-10 rounded-xl shadow-sm object-cover shrink-0" 
        />
        <div>
          <h1 className="font-bold text-lg leading-none" style={{ color: '#1a1a2e' }}>AMS</h1>
          <p className="text-xs mt-1 font-medium" style={{ color: '#6b6b80' }}>
            {access.isSuperAdmin 
              ? "Super Admin" 
              : (access.isSuperAcademicAdmin 
                  ? "Super Admin" 
                  : (access.isBranchAdmin 
                      ? "Branch Admin" 
                      : "Academic Admin"))}
          </p>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar">
        {navToUse.map((group, idx) => (
          <div key={idx}>
            <h3 className="text-[10px] font-bold uppercase tracking-wider mb-1 px-2.5" style={{ color: '#a1a1aa' }}>
              {group.section}
            </h3>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id || (item.id === "users" && activeTab === "admins");
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-sm font-medium transition-colors"
                    style={
                      isActive 
                        ? { backgroundColor: '#e6f8f1', color: '#10b981' }
                        : { backgroundColor: 'transparent', color: '#6b6b80' }
                    }
                  >
                    <Icon className="w-4 h-4" style={{ color: isActive ? '#10b981' : '#6b6b80' }} />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* User / Exit */}
      <div className="p-3 space-y-2" style={{ borderTop: '1px solid #e4e4e8', backgroundColor: '#f9fafb' }}>
        <div className="px-3 py-2">
            {access.name && <p className="text-sm font-bold truncate mb-0.5" style={{ color: '#1a1a2e' }}>{access.name}</p>}
            <p className="text-xs font-semibold truncate" style={{ color: access.name ? '#6b6b80' : '#1a1a2e' }}>{user?.email}</p>
          <p className="text-[10px] mt-0.5" style={{ color: '#6b6b80' }}>
            {access.isSuperAdmin ? "Global Access" : access.institutionName || access.domain || "Unknown Institution"}
          </p>
        </div>
        <button onClick={async () => {
            try {
              await fetch("/api/ams/auth/logout", { method: "POST" });
            } catch (e) {}
            try {
              if (typeof window !== "undefined") {
                localStorage.removeItem("p473_kc_token");
                localStorage.removeItem("p473_kc_user_id");
              }
            } catch (e) {}
            window.location.href = "/ams/login";
          }} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors hover:bg-red-50" style={{ color: '#ef4444' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
            Log Out
          </button>
          <Link href="/main/academic" prefetch={false} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors hover:bg-white mt-1" style={{ color: '#6b6b80' }}>
            <ArrowLeft className="w-4 h-4" />
            Main Portal
          </Link>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden text-[#1a1a2e]" style={{ backgroundColor: '#F0F0F3', color: '#1a1a2e' }} data-theme="light">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 h-full border-r border-[#d4d4dc] bg-[#ffffff]">
        <SidebarContent />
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
        className="fixed inset-y-0 left-0 w-[264px] z-50 lg:hidden transition-transform duration-300"
        style={{ 
          backgroundColor: '#ffffff',
          transform: isMobileOpen ? 'translateX(0)' : 'translateX(-100%)'
        }}
      >
        <div className="absolute top-4 right-4">
          <button onClick={() => setIsMobileOpen(false)} className="p-2 rounded-full" style={{ color: '#6b6b80', backgroundColor: '#e4e4e8' }}>
            <X className="w-5 h-5" />
          </button>
        </div>
        <SidebarContent />
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Mobile Header */}
        <header className="lg:hidden flex items-center justify-between p-4" style={{ backgroundColor: '#ffffff', borderBottom: '1px solid #e4e4e8' }}>
          <div className="flex items-center gap-3">
            <button onClick={() => setIsMobileOpen(true)} className="p-2 -ml-2 rounded-lg" style={{ color: '#1a1a2e' }}>
              <Menu className="w-7 h-7" />
            </button>
            <div className="flex items-center gap-2.5">
               <img 
                 src="/skilllinkr-logo.png" 
                 alt="SkillLinkr Logo" 
                 className="w-7 h-7 rounded-lg shadow-sm object-cover shrink-0" 
               />
               <span className="font-bold text-lg" style={{ color: '#1a1a2e' }}>AMS</span>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-6 md:p-8 custom-scrollbar w-full max-w-full min-w-0">
          <div className="max-w-6xl mx-auto w-full max-w-full min-w-0">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
