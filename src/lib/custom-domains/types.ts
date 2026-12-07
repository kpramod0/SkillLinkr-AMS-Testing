import { TenantHostnameType, TenantHostnameStatus } from '../tenants/types';

export type TenantHostnameVerificationStatus = 
  | 'PENDING' 
  | 'VERIFYING' 
  | 'VERIFIED' 
  | 'FAILED';

export type TenantHostnameVerificationMethod = 
  | 'TXT' 
  | 'CNAME';

export type TenantHostnameTlsStatus = 
  | 'PENDING' 
  | 'READY' 
  | 'FAILED';

export interface CustomDomainRecord {
  id: string;
  tenant_id: string;
  hostname: string;
  type: TenantHostnameType;
  status: TenantHostnameStatus;
  is_primary: boolean;
  verification_status: TenantHostnameVerificationStatus;
  verification_token: string | null;
  verification_method: TenantHostnameVerificationMethod;
  verification_challenge_host: string | null;
  tls_status: TenantHostnameTlsStatus;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VerificationInstructions {
  hostname: string;
  recordType: 'TXT';
  recordName: string;
  recordValue: string;
  cnameTarget: string;
  verificationStatus: TenantHostnameVerificationStatus;
  tlsStatus: TenantHostnameTlsStatus;
  isActive: boolean;
  isPrimary: boolean;
}

export interface DomainActorContext {
  actorId: string;
  isSuperAdmin?: boolean;
  role?: string;
  institutionId?: string;
}

export const CUSTOM_DOMAIN_ERROR_CODES = {
  CUSTOM_DOMAIN_FORBIDDEN: 'CUSTOM_DOMAIN_FORBIDDEN',
  CUSTOM_DOMAIN_TENANT_MISMATCH: 'CUSTOM_DOMAIN_TENANT_MISMATCH',
  CUSTOM_DOMAIN_INVALID_SYNTAX: 'CUSTOM_DOMAIN_INVALID_SYNTAX',
  CUSTOM_DOMAIN_PUBLIC_SUFFIX: 'CUSTOM_DOMAIN_PUBLIC_SUFFIX',
  CUSTOM_DOMAIN_RESERVED: 'CUSTOM_DOMAIN_RESERVED',
  CUSTOM_DOMAIN_ALREADY_ASSIGNED: 'CUSTOM_DOMAIN_ALREADY_ASSIGNED',
  CUSTOM_DOMAIN_NOT_FOUND: 'CUSTOM_DOMAIN_NOT_FOUND',
  CUSTOM_DOMAIN_UNVERIFIED: 'CUSTOM_DOMAIN_UNVERIFIED',
  CUSTOM_DOMAIN_VERIFICATION_FAILED: 'CUSTOM_DOMAIN_VERIFICATION_FAILED',
  CUSTOM_DOMAIN_DISABLED: 'CUSTOM_DOMAIN_DISABLED',
  DEFAULT_HOSTNAME_CANNOT_BE_REMOVED: 'DEFAULT_HOSTNAME_CANNOT_BE_REMOVED',
  DEFAULT_HOSTNAME_CANNOT_BE_MODIFIED: 'DEFAULT_HOSTNAME_CANNOT_BE_MODIFIED',
} as const;

export const CUSTOM_DOMAIN_AUDIT_EVENTS = {
  CUSTOM_DOMAIN_ADDED: 'CUSTOM_DOMAIN_ADDED',
  CUSTOM_DOMAIN_VERIFICATION_STARTED: 'CUSTOM_DOMAIN_VERIFICATION_STARTED',
  CUSTOM_DOMAIN_VERIFIED: 'CUSTOM_DOMAIN_VERIFIED',
  CUSTOM_DOMAIN_VERIFICATION_FAILED: 'CUSTOM_DOMAIN_VERIFICATION_FAILED',
  CUSTOM_DOMAIN_TOKEN_ROTATED: 'CUSTOM_DOMAIN_TOKEN_ROTATED',
  CUSTOM_DOMAIN_ACTIVATED: 'CUSTOM_DOMAIN_ACTIVATED',
  CUSTOM_DOMAIN_DISABLED: 'CUSTOM_DOMAIN_DISABLED',
  CUSTOM_DOMAIN_MADE_PRIMARY: 'CUSTOM_DOMAIN_MADE_PRIMARY',
  CUSTOM_DOMAIN_REMOVED: 'CUSTOM_DOMAIN_REMOVED',
} as const;

export function mapCustomDomainErrorToStatus(err: any): number {
  const code = err?.code || err?.message || '';
  if (
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_FORBIDDEN ||
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_TENANT_MISMATCH
  ) {
    return 403;
  }
  if (code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_NOT_FOUND) {
    return 404;
  }
  if (code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_ALREADY_ASSIGNED) {
    return 409;
  }
  if (
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX ||
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_PUBLIC_SUFFIX ||
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_RESERVED ||
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_UNVERIFIED ||
    code === CUSTOM_DOMAIN_ERROR_CODES.DEFAULT_HOSTNAME_CANNOT_BE_REMOVED ||
    code === CUSTOM_DOMAIN_ERROR_CODES.DEFAULT_HOSTNAME_CANNOT_BE_MODIFIED
  ) {
    return 400;
  }
  return 500;
}
