"use client";

import React, { useState, useEffect } from "react";
import { ResolvedTenantBranding } from "@/lib/branding/types";
import { BrandingPreview } from "./BrandingPreview";
import { useTenantBranding } from "./TenantBrandingProvider";
import { browserBrandingAssetUrl } from "@/lib/branding/browser-asset-url";
import { 
  Palette, Upload, Trash2, RefreshCw, CheckCircle2, 
  AlertCircle, Building2, Globe, Mail, ShieldCheck, 
  Sparkles, RotateCcw, Image as ImageIcon
} from "lucide-react";

interface TenantBrandingManagerProps {
  tenantId?: string; // Optional: when used in Control Plane for a specific tenant
  readOnly?: boolean; // When viewed by Academic/Branch Admin
  onUpdated?: (branding: ResolvedTenantBranding) => void;
}

export function TenantBrandingManager({
  tenantId,
  readOnly = false,
  onUpdated,
}: TenantBrandingManagerProps) {
  const [branding, setBranding] = useState<ResolvedTenantBranding | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Form State
  const [displayName, setDisplayName] = useState("");
  const [shortName, setShortName] = useState("");
  const [workspaceTitle, setWorkspaceTitle] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#4F46E5");
  const [secondaryColor, setSecondaryColor] = useState("#10B981");
  const [accentColor, setAccentColor] = useState("#2563EB");

  const apiBase = tenantId 
    ? `/api/ams/platform/tenants/${tenantId}/branding`
    : `/api/ams/tenant/branding`;

  useEffect(() => {
    fetchBranding();
  }, [tenantId]);

  const fetchBranding = async () => {
    try {
      setLoading(true);
      const res = await fetch(apiBase);
      if (res.ok) {
        const data = await res.json();
        if (data.branding) {
          updateLocalState(data.branding);
        }
      } else {
        const data = await res.json().catch(() => ({}));
        setStatusMessage({ text: data.error || "Failed to load branding", type: "error" });
      }
    } catch {
      setStatusMessage({ text: "Network error loading branding", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const { refreshBranding } = useTenantBranding();

  const updateLocalState = (b: ResolvedTenantBranding) => {
    setBranding(b);
    setDisplayName(b.displayName || "");
    setShortName(b.shortName || "");
    setWorkspaceTitle(b.workspaceTitle || "");
    setSupportEmail(b.supportEmail || "");
    setWebsiteUrl(b.websiteUrl || "");
    setPrimaryColor(b.primaryColor || "#4F46E5");
    setSecondaryColor(b.secondaryColor || "#10B981");
    setAccentColor(b.accentColor || "#2563EB");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setStatusMessage(null);
    setSaving(true);

    try {
      const res = await fetch(apiBase, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: displayName,
          short_name: shortName,
          workspace_title: workspaceTitle,
          support_email: supportEmail || null,
          website_url: websiteUrl || null,
          primary_color: primaryColor,
          secondary_color: secondaryColor,
          accent_color: accentColor,
          logo_url: branding?.logoUrl || undefined,
          favicon_url: branding?.faviconUrl || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update branding");
      }

      updateLocalState(data.branding);
      await refreshBranding(data.branding);
      setStatusMessage({ text: "University branding updated successfully!", type: "success" });
      if (onUpdated) onUpdated(data.branding);
    } catch (err: any) {
      setStatusMessage({ text: err.message || "Failed to save branding", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (file: File) => {
    if (readOnly || !file) return;
    setStatusMessage(null);
    setUploadingLogo(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`${apiBase}/logo`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to upload logo");
      }

      updateLocalState(data.branding);
      await refreshBranding(data.branding);
      setStatusMessage({ text: "University logo updated successfully!", type: "success" });
      if (onUpdated) onUpdated(data.branding);
    } catch (err: any) {
      setStatusMessage({ text: err.message || "Logo upload failed", type: "error" });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (readOnly) return;
    if (!confirm("Are you sure you want to remove the custom university logo?")) return;
    setStatusMessage(null);

    try {
      const res = await fetch(`${apiBase}/logo`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove logo");

      updateLocalState(data.branding);
      await refreshBranding(data.branding);
      setStatusMessage({ text: "Custom logo removed, reverted to default.", type: "success" });
      if (onUpdated) onUpdated(data.branding);
    } catch (err: any) {
      setStatusMessage({ text: err.message || "Failed to remove logo", type: "error" });
    }
  };

  const handleFaviconUpload = async (file: File) => {
    if (readOnly || !file) return;
    setStatusMessage(null);
    setUploadingFavicon(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`${apiBase}/favicon`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to upload favicon");
      }

      updateLocalState(data.branding);
      await refreshBranding(data.branding);
      setStatusMessage({ text: "University favicon updated successfully!", type: "success" });
      if (onUpdated) onUpdated(data.branding);
    } catch (err: any) {
      setStatusMessage({ text: err.message || "Favicon upload failed", type: "error" });
    } finally {
      setUploadingFavicon(false);
    }
  };

  const handleRemoveFavicon = async () => {
    if (readOnly) return;
    if (!confirm("Are you sure you want to remove the custom university favicon?")) return;
    setStatusMessage(null);

    try {
      const res = await fetch(`${apiBase}/favicon`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove favicon");

      updateLocalState(data.branding);
      await refreshBranding(data.branding);
      setStatusMessage({ text: "Custom favicon removed, reverted to default.", type: "success" });
      if (onUpdated) onUpdated(data.branding);
    } catch (err: any) {
      setStatusMessage({ text: err.message || "Failed to remove favicon", type: "error" });
    }
  };

  const handleResetBranding = async () => {
    if (readOnly) return;
    if (!confirm("Reset visual branding to platform defaults? All custom colors, logos, and titles will be removed.")) {
      return;
    }
    setStatusMessage(null);
    setResetting(true);

    try {
      const resetUrl = tenantId 
        ? `/api/ams/platform/tenants/${tenantId}/branding/reset`
        : `/api/ams/tenant/branding`; // For tenant API, reset can be triggered via reset endpoint or patch

      const res = await fetch(resetUrl, {
        method: "POST",
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset branding");

      updateLocalState(data.branding);
      await refreshBranding(data.branding);
      setStatusMessage({ text: "Branding reset to platform defaults.", type: "success" });
      if (onUpdated) onUpdated(data.branding);
    } catch (err: any) {
      setStatusMessage({ text: err.message || "Failed to reset branding", type: "error" });
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center bg-white rounded-2xl border border-[#e4e4e8] shadow-sm">
        <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto mb-2" />
        <p className="text-sm text-[#6b6b80]">Loading university branding...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Status Alert */}
      {statusMessage && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-xs ${
            statusMessage.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="font-semibold underline ml-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Read Only Notice for Non-Institution Admins */}
      {readOnly && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-600">
            <span className="font-bold text-slate-800">Read-Only Mode: </span>
            Institutional branding configuration is restricted to Institution Administrators. Academic Admins and Branch Admins can inspect current visual identity settings.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form: Visual Configuration */}
        <div className="lg:col-span-7 bg-white border border-[#e4e4e8] rounded-2xl p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#e4e4e8]">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
                <Palette className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-[#1a1a2e]">University Visual Identity</h3>
                <p className="text-xs text-[#6b6b80]">
                  Configure your institution's name, brand colors, logo, and favicon.
                </p>
              </div>
            </div>

            {!readOnly && (
              <button
                type="button"
                onClick={handleResetBranding}
                disabled={resetting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 border border-red-200 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
            )}
          </div>

          <form onSubmit={handleSave} className="space-y-5">
            {/* Display Name & Short Name */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider">
                  University Display Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={readOnly}
                  placeholder="e.g. KIIT University"
                  className="w-full px-3.5 py-2 text-sm border border-[#e4e4e8] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider">
                  Short Name / Code
                </label>
                <input
                  type="text"
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value.toUpperCase())}
                  disabled={readOnly}
                  maxLength={10}
                  placeholder="e.g. KIIT"
                  className="w-full px-3.5 py-2 text-sm font-mono border border-[#e4e4e8] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                />
              </div>
            </div>

            {/* Workspace Title */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider">
                Workspace Header Title
              </label>
              <input
                type="text"
                value={workspaceTitle}
                onChange={(e) => setWorkspaceTitle(e.target.value)}
                disabled={readOnly}
                placeholder="e.g. Academic Project Workspace"
                className="w-full px-3.5 py-2 text-sm border border-[#e4e4e8] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
              />
            </div>

            {/* Support Email & Website URL */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-slate-400" /> Support Contact Email
                </label>
                <input
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  disabled={readOnly}
                  placeholder="academic-help@university.edu"
                  className="w-full px-3.5 py-2 text-sm border border-[#e4e4e8] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-slate-400" /> Official Website
                </label>
                <input
                  type="text"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  disabled={readOnly}
                  placeholder="https://www.university.edu"
                  className="w-full px-3.5 py-2 text-sm border border-[#e4e4e8] rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                />
              </div>
            </div>

            {/* Brand Color Accents */}
            <div className="space-y-3 pt-2 border-t border-[#e4e4e8]">
              <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider block">
                Brand Color Accents (#RRGGBB)
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Primary Accent */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[#6b6b80] block">
                    Primary Accent
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                      disabled={readOnly}
                      className="w-9 h-9 rounded-lg border border-[#e4e4e8] cursor-pointer p-0.5 bg-white shrink-0"
                    />
                    <input
                      type="text"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                      disabled={readOnly}
                      maxLength={7}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#e4e4e8] rounded-lg bg-white"
                    />
                  </div>
                </div>

                {/* Secondary Accent */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[#6b6b80] block">
                    Secondary Accent
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value.toUpperCase())}
                      disabled={readOnly}
                      className="w-9 h-9 rounded-lg border border-[#e4e4e8] cursor-pointer p-0.5 bg-white shrink-0"
                    />
                    <input
                      type="text"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value.toUpperCase())}
                      disabled={readOnly}
                      maxLength={7}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#e4e4e8] rounded-lg bg-white"
                    />
                  </div>
                </div>

                {/* Additional Accent */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[#6b6b80] block">
                    Tertiary Accent
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                      disabled={readOnly}
                      className="w-9 h-9 rounded-lg border border-[#e4e4e8] cursor-pointer p-0.5 bg-white shrink-0"
                    />
                    <input
                      type="text"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                      disabled={readOnly}
                      maxLength={7}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#e4e4e8] rounded-lg bg-white"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Asset Uploaders: Logo & Favicon */}
            <div className="pt-2 border-t border-[#e4e4e8] grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Logo Uploader */}
              <div className="p-4 bg-[#f9fafb] border border-[#e4e4e8] rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-slate-500" /> University Logo
                  </span>
                  {branding?.logoUrl && !readOnly && !branding.isFallback && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="text-[11px] text-red-600 hover:underline flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <img
                    key={branding?.logoUrl || "logo-thumb"}
                    src={browserBrandingAssetUrl(branding?.logoUrl) || "/skilllinkr-logo.png"}
                    alt="Logo"
                    className="w-16 h-16 rounded-xl object-contain border border-[#e4e4e8] bg-white p-0.5 shrink-0"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      target.onerror = null;
                      target.src = "/skilllinkr-logo.png";
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-[#6b6b80] leading-tight">
                      SVG, PNG, JPG, JPEG, WEBP. Max 5MB. Square or horizontal emblem.
                    </p>
                    {!readOnly && (
                      <label className="inline-flex items-center gap-1 px-3 py-1 mt-2 bg-white border border-[#e4e4e8] hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer shadow-2xs">
                        <Upload className="w-3.5 h-3.5 text-slate-500" />
                        <span>{uploadingLogo ? "Uploading..." : "Upload Logo"}</span>
                        <input
                          type="file"
                          accept="image/svg+xml,image/png,image/jpeg,image/jpg,image/webp,.svg,.png,.jpg,.jpeg,.webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleLogoUpload(file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {/* Favicon Uploader */}
              <div className="p-4 bg-[#f9fafb] border border-[#e4e4e8] rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-slate-500" /> Tab Favicon
                  </span>
                  {branding?.faviconUrl && !readOnly && !branding.isFallback && (
                    <button
                      type="button"
                      onClick={handleRemoveFavicon}
                      className="text-[11px] text-red-600 hover:underline flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <img
                    key={branding?.faviconUrl || "fav-thumb"}
                    src={browserBrandingAssetUrl(branding?.faviconUrl) || "/icon.png"}
                    alt="Favicon"
                    className="w-10 h-10 rounded-lg object-contain border border-[#e4e4e8] bg-white p-1 shrink-0"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      target.onerror = null;
                      target.src = "/icon.png";
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-[#6b6b80] leading-tight">
                      SVG, PNG, ICO, JPG, WEBP. Max 2MB. Displayed in browser tab.
                    </p>
                    {!readOnly && (
                      <label className="inline-flex items-center gap-1 px-3 py-1 mt-2 bg-white border border-[#e4e4e8] hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer shadow-2xs">
                        <Upload className="w-3.5 h-3.5 text-slate-500" />
                        <span>{uploadingFavicon ? "Uploading..." : "Upload Favicon"}</span>
                        <input
                          type="file"
                          accept="image/svg+xml,image/png,image/x-icon,image/vnd.microsoft.icon,image/jpeg,image/webp,image/ico,.svg,.png,.ico,.jpg,.jpeg,.webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleFaviconUpload(file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Submit Action */}
            {!readOnly && (
              <div className="pt-4 border-t border-[#e4e4e8] flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition-colors shadow-sm disabled:opacity-50"
                >
                  {saving ? "Saving Changes..." : "Save Visual Identity"}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Right Column: Live Interactive Preview */}
        <div className="lg:col-span-5 space-y-4">
          {branding && <BrandingPreview branding={branding} />}
        </div>
      </div>
    </div>
  );
}
