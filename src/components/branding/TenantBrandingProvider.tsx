"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { ResolvedTenantBranding } from "@/lib/branding/types";
import { generateTenantCssVariables } from "@/lib/branding/color-utils";
import { browserBrandingAssetUrl } from "@/lib/branding/browser-asset-url";

interface TenantBrandingContextType {
  branding: ResolvedTenantBranding;
  refreshBranding: (override?: ResolvedTenantBranding) => Promise<void>;
  loading: boolean;
}

const defaultFallbackBranding: ResolvedTenantBranding = {
  tenantId: "",
  institutionId: "",
  displayName: "University Academic Workspace",
  shortName: "SKILL",
  logoUrl: "/skilllinkr-logo.png",
  faviconUrl: "/icon.png",
  primaryColor: "#4F46E5",
  secondaryColor: "#10B981",
  accentColor: "#2563EB",
  primaryForeground: "#FFFFFF",
  secondaryForeground: "#FFFFFF",
  accentForeground: "#FFFFFF",
  workspaceTitle: "University Academic Workspace",
  supportEmail: null,
  websiteUrl: null,
  isFallback: true,
  brandingVersion: 1,
};

const TenantBrandingContext = createContext<TenantBrandingContextType>({
  branding: defaultFallbackBranding,
  refreshBranding: async () => {},
  loading: false,
});

export function useTenantBranding() {
  return useContext(TenantBrandingContext);
}

interface TenantBrandingProviderProps {
  initialBranding?: ResolvedTenantBranding | null;
  children: React.ReactNode;
}

export function TenantBrandingProvider({ initialBranding, children }: TenantBrandingProviderProps) {
  const [branding, setBranding] = useState<ResolvedTenantBranding>(
    initialBranding || defaultFallbackBranding
  );
  const [loading, setLoading] = useState(false);

  const refreshBranding = async (override?: ResolvedTenantBranding) => {
    if (override) {
      setBranding(override);
      return;
    }
    try {
      setLoading(true);
      const res = await fetch("/api/ams/tenant/branding");
      if (res.ok) {
        const data = await res.json();
        if (data.branding) {
          setBranding(data.branding);
        }
      }
    } catch {
      // Non-blocking fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!initialBranding) {
      refreshBranding();
    }
  }, []);

  // Update dynamic document title and favicon
  useEffect(() => {
    if (typeof document !== "undefined") {
      const titlePrefix = branding.displayName || "SkillLinkr";
      const workspaceTitle = branding.workspaceTitle || "Academic Workspace";
      document.title = `${titlePrefix} | ${workspaceTitle} | SkillLinkr`;

      if (branding.faviconUrl) {
        let link = document.querySelector("link[rel*='icon']") as HTMLLinkElement | null;
        if (!link) {
          link = document.createElement("link");
          link.rel = "icon";
          document.head.appendChild(link);
        }
        const faviconUrl = browserBrandingAssetUrl(branding.faviconUrl);
        if (link.getAttribute("href") !== faviconUrl) {
          link.href = faviconUrl;
        }
      }
    }
  }, [branding.displayName, branding.workspaceTitle, branding.faviconUrl]);

  const cssVariables = generateTenantCssVariables(branding);

  return (
    <TenantBrandingContext.Provider value={{ branding, refreshBranding, loading }}>
      <div 
        style={cssVariables as React.CSSProperties} 
        className="w-full h-full contents"
        data-tenant-branding={branding.tenantId || "default"}
      >
        {children}
      </div>
    </TenantBrandingContext.Provider>
  );
}
