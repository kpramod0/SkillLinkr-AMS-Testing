export type TenantStatus = 
  | 'DRAFT' 
  | 'PROVISIONING' 
  | 'ACTIVE' 
  | 'SUSPENDED' 
  | 'ARCHIVED' 
  | 'DECOMMISSIONING' 
  | 'DECOMMISSIONED';

export type TenantDeploymentMode = 
  | 'SHARED_DB' 
  | 'DEDICATED_DB' 
  | 'SELF_HOSTED';

export type TenantHostnameType = 
  | 'DEFAULT' 
  | 'CUSTOM';

export type TenantHostnameStatus = 
  | 'PENDING_VERIFICATION' 
  | 'ACTIVE' 
  | 'DISABLED';

export interface Tenant {
  id: string;
  institution_id: string;
  slug: string;
  status: TenantStatus;
  global_access_enabled: boolean;
  academic_projects_enabled: boolean;
  deployment_mode: TenantDeploymentMode;
  schema_version?: string;
  created_at: string;
  updated_at?: string;
}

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

export interface TenantHostname {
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

export interface CreateTenantParams {
  institution_id: string;
  slug: string;
  status?: TenantStatus;
  global_access_enabled?: boolean;
  academic_projects_enabled?: boolean;
  deployment_mode?: TenantDeploymentMode;
  schema_version?: string;
}

export interface AddTenantHostnameParams {
  tenant_id: string;
  hostname: string;
  type?: TenantHostnameType;
  status?: TenantHostnameStatus;
  is_primary?: boolean;
  verified_at?: string | null;
}
