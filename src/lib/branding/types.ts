/**
 * Multi-Tenant Architecture Phase 9: Tenant Branding Types & Definitions
 */

export interface TenantBrandingRecord {
  tenant_id: string;
  institution_id: string;
  display_name: string | null;
  short_name: string | null;
  logo_url: string | null;
  logo_storage_key: string | null;
  favicon_url: string | null;
  favicon_storage_key: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  accent_color: string | null;
  workspace_title: string | null;
  support_email: string | null;
  website_url: string | null;
  is_configured: boolean;
  branding_version: number;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

export interface ResolvedTenantBranding {
  tenantId: string;
  institutionId: string;
  displayName: string;
  shortName: string;
  logoUrl: string;
  faviconUrl: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  primaryForeground: string; // Calculated high-contrast foreground (#0F172A or #FFFFFF)
  secondaryForeground: string;
  accentForeground: string;
  workspaceTitle: string;
  supportEmail: string | null;
  websiteUrl: string | null;
  isFallback: boolean;
  brandingVersion: number;
}

export interface TenantBrandingUpdateInput {
  display_name?: string | null;
  short_name?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
  accent_color?: string | null;
  workspace_title?: string | null;
  support_email?: string | null;
  website_url?: string | null;
  logo_url?: string | null;
  favicon_url?: string | null;
}

export interface BrandingActorContext {
  actorId: string;
  role: string;
  institutionId?: string | null;
  isSuperAdmin: boolean;
}

export const BRANDING_ERROR_CODES = {
  BRANDING_FORBIDDEN: 'BRANDING_FORBIDDEN',
  BRANDING_TENANT_MISMATCH: 'BRANDING_TENANT_MISMATCH',
  INVALID_BRANDING_COLOR: 'INVALID_BRANDING_COLOR',
  BRANDING_COLOR_CONTRAST_TOO_LOW: 'BRANDING_COLOR_CONTRAST_TOO_LOW',
  INVALID_BRANDING_URL: 'INVALID_BRANDING_URL',
  INVALID_BRANDING_EMAIL: 'INVALID_BRANDING_EMAIL',
  INVALID_BRANDING_FILE: 'INVALID_BRANDING_FILE',
  BRANDING_FILE_TOO_LARGE: 'BRANDING_FILE_TOO_LARGE',
  BRANDING_FILE_TYPE_NOT_ALLOWED: 'BRANDING_FILE_TYPE_NOT_ALLOWED',
  BRANDING_STORAGE_PATH_INVALID: 'BRANDING_STORAGE_PATH_INVALID',
  BRANDING_TENANT_NOT_FOUND: 'BRANDING_TENANT_NOT_FOUND',
} as const;

export type BrandingErrorCode = typeof BRANDING_ERROR_CODES[keyof typeof BRANDING_ERROR_CODES];

export const BRANDING_AUDIT_EVENTS = {
  TENANT_BRANDING_CREATED: 'TENANT_BRANDING_CREATED',
  TENANT_BRANDING_UPDATED: 'TENANT_BRANDING_UPDATED',
  TENANT_LOGO_UPDATED: 'TENANT_LOGO_UPDATED',
  TENANT_LOGO_REMOVED: 'TENANT_LOGO_REMOVED',
  TENANT_FAVICON_UPDATED: 'TENANT_FAVICON_UPDATED',
  TENANT_FAVICON_REMOVED: 'TENANT_FAVICON_REMOVED',
  TENANT_BRANDING_RESET: 'TENANT_BRANDING_RESET',
} as const;

export type BrandingAuditEvent = typeof BRANDING_AUDIT_EVENTS[keyof typeof BRANDING_AUDIT_EVENTS];
