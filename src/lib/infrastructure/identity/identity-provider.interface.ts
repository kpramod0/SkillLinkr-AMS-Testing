/**
 * Multi-Tenant Architecture Phase 15: Identity Provider Abstraction
 * Supports decoupled authentication models across SaaS, Connected Private, and Air-Gapped environments.
 */

import { HealthCheckResult, LocalAuthRole } from '../types';

export interface AuthCredentials {
  username?: string;
  email?: string;
  password?: string;
  token?: string;
  institutionId?: string;
}

export interface AuthActor {
  id: string;
  institutionId: string;
  tenantId?: string;
  username: string;
  email: string;
  role: LocalAuthRole | string;
  fullName: string;
  metadata?: Record<string, unknown>;
}

export interface AuthSession {
  token: string;
  refreshToken?: string;
  expiresAt: string;
  actor: AuthActor;
}

export interface IdentityProvider {
  readonly providerType: string;
  authenticate(credentials: AuthCredentials): Promise<AuthSession>;
  resolveActor(token: string): Promise<AuthActor | null>;
  refreshSession(refreshToken: string): Promise<AuthSession>;
  logout(token: string): Promise<void>;
  healthCheck(): Promise<HealthCheckResult>;
}
