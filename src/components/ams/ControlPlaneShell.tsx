"use client";
import React, { useState } from "react";
import { 
  Layers, Building2, Globe, Shield, Users, 
  Bell, History, Activity, LogOut, ArrowLeft, Menu, X, Palette, Calculator
} from "lucide-react";
import Link from "next/link";


export type ControlPlaneTab = 
  | "dashboard" 
  | "tenants" 
  | "identity-domains" 
  | "tenant-hostnames" 
  | "branding"
  | "admins" 
  | "notifications" 
  | "audit" 
  | "health"
  | "cost-engine";

interface ControlPlaneShellProps {
  access: {
    isSuperAdmin: boolean;
    name?: string | null;
  };
  user: { email: string } | null;
  activeTab: ControlPlaneTab;
  setActiveTab: (tab: ControlPlaneTab) => void;
  children: React.ReactNode;
}

export function ControlPlaneShell({ access, user, activeTab, setActiveTab, children }: ControlPlaneShellProps) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const navSections = [
    {
      section: "PLATFORM OVERVIEW",
      items: [
        { id: "dashboard", label: "Dashboard", icon: Layers },
        { id: "health", label: "Platform Health", icon: Activity },
      ]
    },
    {
      section: "TENANT GOVERNANCE",
      items: [
        { id: "tenants", label: "Universities / Tenants", icon: Building2 },
        { id: "identity-domains", label: "Identity Domains", icon: Globe },
        { id: "tenant-hostnames", label: "Tenant Hostnames", icon: Globe },
        { id: "branding", label: "University Branding", icon: Palette },
        { id: "admins", label: "Institution Admins", icon: Users },
      ]
    },
    {
      section: "FINANCIAL GOVERNANCE",
      items: [
        { id: "cost-engine", label: "Internal Cost Engine", icon: Calculator },
      ]
    },
    {
      section: "PLATFORM AUDIT & OPS",
      items: [
        { id: "notifications", label: "Platform Notifications", icon: Bell },
        { id: "audit", label: "Platform Audit Log", icon: History },
      ]
    }
  ];

  const handleNavClick = (id: string) => {
    setActiveTab(id as ControlPlaneTab);
    setIsMobileOpen(false);
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#ffffff] border-r border-[#e4e4e8]">
      {/* Brand */}
      <div className="p-4 flex items-center gap-3 border-b border-[#e4e4e8]">
        <img 
          src="/skilllinkr-logo.png" 
          alt="SkillLinkr Logo" 
          className="w-10 h-10 rounded-xl shadow-sm object-cover shrink-0" 
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="font-bold text-base leading-none text-[#1a1a2e]">Control Plane</h1>
          </div>
          <p className="text-[11px] mt-1 font-semibold text-[#10b981] truncate">
            SkillLinkr Global AMS
          </p>
        </div>
      </div>

      {/* Target Hostname Notice */}
      <div className="px-4 py-2 bg-[#f7f7f9] border-b border-[#e4e4e8]">
        <div className="flex items-center justify-between text-[11px] text-[#6b6b80]">
          <span className="font-medium">Hostname:</span>
          <span className="font-mono text-[#1a1a2e] font-semibold">ams.skilllinkr.com</span>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4 custom-scrollbar">
        {navSections.map((group, idx) => (
          <div key={idx}>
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
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive 
                        ? "bg-[#e6f8f1] text-[#10b981]" 
                        : "bg-transparent text-[#6b6b80] hover:bg-[#f7f7f9] hover:text-[#1a1a2e]"
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? "text-[#10b981]" : "text-[#6b6b80]"}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* User / Exit */}
      <div className="p-3 space-y-2 border-t border-[#e4e4e8] bg-[#f9fafb]">
        <div className="px-3 py-1.5">
          <p className="text-sm font-bold truncate text-[#1a1a2e]">{access.name || "Global Super Admin"}</p>
          <p className="text-xs font-medium truncate text-[#6b6b80]">{user?.email}</p>
          <div className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Shield className="w-2.5 h-2.5" />
            Global Authority
          </div>
        </div>
        <button 
          onClick={async () => {
            try { await fetch("/api/ams/auth/logout", { method: "POST" }); } catch (e) {}
            try {
              if (typeof window !== "undefined") {
                localStorage.removeItem("p473_kc_token");
                localStorage.removeItem("p473_kc_user_id");
              }
            } catch (e) {}
            window.location.href = "/ams/login";
          }} 
          className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg text-red-600 hover:bg-red-50 transition-colors"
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

  return (
    <div className="flex h-screen overflow-hidden text-[#1a1a2e] bg-[#F0F0F3]" data-theme="light">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 h-full border-r border-[#e4e4e8] bg-[#ffffff]">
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
        className={`fixed inset-y-0 left-0 w-[264px] z-50 lg:hidden transition-transform duration-300 bg-[#ffffff] ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="absolute top-4 right-4">
          <button 
            onClick={() => setIsMobileOpen(false)} 
            className="p-2 rounded-full text-[#6b6b80] bg-[#e4e4e8]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <SidebarContent />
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
                src="/skilllinkr-logo.png" 
                alt="SkillLinkr Logo" 
                className="w-7 h-7 rounded-lg shadow-sm object-cover shrink-0" 
              />
              <span className="font-bold text-base text-[#1a1a2e]">Control Plane</span>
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
