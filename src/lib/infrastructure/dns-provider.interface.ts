/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Canonical DNS & Custom Domain Provider Interface (Phase 4 Edge & Routing)
 */

import { HealthCheckResult } from './types';

export type DnsProviderType = 'CLOUDFLARE' | 'ROUTE53' | 'MOCK';

export type CanonicalCustomDomainStatus = 
  | 'PENDING_CONFIGURATION'
  | 'PENDING_VERIFICATION'
  | 'PENDING_TLS'
  | 'ACTIVE'
  | 'FAILED'
  | 'SUSPENDED'
  | 'REMOVING';

export interface CustomHostnameVerification {
  type: 'TXT' | 'CNAME';
  name: string;
  value: string;
}

export interface CustomHostnameResult {
  hostname: string;
  status: 'PENDING' | 'ACTIVE' | 'ERROR' | 'DELETED' | CanonicalCustomDomainStatus;
  sslStatus: 'INITIALIZING' | 'PENDING_VALIDATION' | 'ACTIVE' | 'EXPIRED' | 'FAILED';
  verification?: CustomHostnameVerification;
  sslVerification?: CustomHostnameVerification;
  createdAt: string;
  error?: string;
  cloudflareHostnameId?: string;
}

export interface DnsCertificateStatus {
  hostname: string;
  sslStatus: 'INITIALIZING' | 'PENDING_VALIDATION' | 'ACTIVE' | 'EXPIRED' | 'FAILED';
  certificateDetails?: {
    issuer?: string;
    expiresOn?: string;
    serialNumber?: string;
  };
  validationErrors?: string[];
}

export interface DnsOwnershipVerificationResult {
  verified: boolean;
  hostname: string;
  method: 'TXT' | 'CNAME';
  expectedRecord: { name: string; value: string };
  actualRecords?: string[];
  error?: string;
}

export interface DnsProvider {
  readonly providerType: DnsProviderType;
  
  // Base DNS lookups
  lookupTxt(hostname: string): Promise<string[]>;
  lookupCname(hostname: string): Promise<string | null>;
  
  // Phase 4 Canonical Capabilities
  createTenantHostname(slug: string): Promise<CustomHostnameResult>;
  createCustomHostname(hostname: string): Promise<CustomHostnameResult>;
  getHostnameStatus(hostname: string): Promise<CustomHostnameResult>;
  getCustomHostnameStatus(hostname: string): Promise<CustomHostnameResult>;
  verifyDomainOwnership(hostname: string, expectedToken: string, method?: 'TXT' | 'CNAME'): Promise<DnsOwnershipVerificationResult>;
  getCertificateStatus(hostname: string): Promise<DnsCertificateStatus>;
  deleteHostname(hostname: string): Promise<boolean>;
  deleteCustomHostname(hostname: string): Promise<boolean>;
  
  // Health diagnostics
  healthCheck(): Promise<HealthCheckResult>;
}
