"use client";

import React from "react";
import { ResolvedTenantBranding } from "@/lib/branding/types";
import { browserBrandingAssetUrl } from "@/lib/branding/browser-asset-url";
import { BookOpen, Layers, CheckCircle2, ExternalLink, Mail, Shield } from "lucide-react";

interface BrandingPreviewProps {
  branding: ResolvedTenantBranding;
}

export function BrandingPreview({ branding }: BrandingPreviewProps) {
  return (
    <div className="bg-white border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-6">
      <div className="flex items-center justify-between pb-3 border-b border-[#e4e4e8]">
        <div>
          <h3 className="font-bold text-sm text-[#1a1a2e]">Live Visual Identity Preview</h3>
          <p className="text-xs text-[#6b6b80]">
            Real-time preview of header, navigation active states, and institutional accents.
          </p>
        </div>
        <span
          className="px-2.5 py-1 text-[11px] font-semibold rounded-full uppercase"
          style={{
            backgroundColor: branding.secondaryColor + "20",
            color: branding.secondaryColor,
          }}
        >
          {branding.isFallback ? "Fallback Branding" : `Version ${branding.brandingVersion}`}
        </span>
      </div>

      {/* Mock Workspace Header */}
      <div className="border border-[#e4e4e8] rounded-xl overflow-hidden bg-[#fafafa]">
        <div className="bg-white p-4 border-b border-[#e4e4e8] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              key={branding.logoUrl || "preview-logo"}
              src={browserBrandingAssetUrl(branding.logoUrl)}
              alt={`${branding.displayName} Logo`}
              className="w-14 h-14 rounded-xl shadow-xs object-contain border border-[#e4e4e8] bg-white p-0.5 shrink-0"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.onerror = null;
                target.src = "/skilllinkr-logo.png";
              }}
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base text-[#1a1a2e] leading-tight">
                  {branding.displayName}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                  {branding.shortName}
                </span>
              </div>
              <p className="text-xs text-[#6b6b80] mt-0.5">
                {branding.workspaceTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#8e8ea0] font-medium">
            <span>Powered by</span>
            <span className="font-bold text-[#1a1a2e]">SkillLinkr</span>
          </div>
        </div>

        {/* Mock Content & Navigation Elements */}
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Mock Navigation State */}
          <div className="bg-white p-3 rounded-lg border border-[#e4e4e8] space-y-1.5">
            <span className="text-[10px] font-bold text-[#8e8ea0] uppercase tracking-wider px-2">
              Navigation State
            </span>

            {/* Active item using primary accent */}
            <div
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold shadow-xs"
              style={{
                backgroundColor: branding.primaryColor,
                color: branding.primaryForeground,
              }}
            >
              <Layers className="w-4 h-4" />
              <span>Active Workspace Cycle</span>
            </div>

            {/* Inactive item */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#6b6b80]">
              <BookOpen className="w-4 h-4 text-[#8e8ea0]" />
              <span>Academic Projects</span>
            </div>
          </div>

          {/* Mock Interactive Buttons & Badges */}
          <div className="bg-white p-3 rounded-lg border border-[#e4e4e8] space-y-3">
            <span className="text-[10px] font-bold text-[#8e8ea0] uppercase tracking-wider">
              Accents & Buttons
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold shadow-xs transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: branding.primaryColor,
                  color: branding.primaryForeground,
                }}
              >
                Primary Action
              </button>

              <button
                type="button"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold shadow-xs transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: branding.accentColor,
                  color: branding.accentForeground,
                }}
              >
                Accent Action
              </button>

              <span
                className="px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center gap-1"
                style={{
                  backgroundColor: branding.secondaryColor + "20",
                  color: branding.secondaryColor,
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Verified Tenant
              </span>
            </div>
          </div>
        </div>

        {/* Footer Support Info */}
        {(branding.supportEmail || branding.websiteUrl) && (
          <div className="px-4 py-2.5 bg-white border-t border-[#e4e4e8] flex flex-wrap items-center justify-between text-xs text-[#6b6b80]">
            {branding.supportEmail && (
              <span className="flex items-center gap-1">
                <Mail className="w-3.5 h-3.5 text-[#8e8ea0]" /> Support: {branding.supportEmail}
              </span>
            )}
            {branding.websiteUrl && (
              <span className="flex items-center gap-1">
                <ExternalLink className="w-3.5 h-3.5 text-[#8e8ea0]" /> {branding.websiteUrl}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
