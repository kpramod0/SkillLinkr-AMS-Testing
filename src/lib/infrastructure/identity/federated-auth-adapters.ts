/**
 * Multi-Tenant Architecture Phase 15: Federated Identity Provider Adapters (OIDC, SAML, LDAP)
 * Typed integration stubs for enterprise university federation in connected/private environments.
 */

import { IdentityProvider, AuthCredentials, AuthSession, AuthActor } from './identity-provider.interface';
import { InfrastructureCapabilityError } from '../errors';
import { HealthCheckResult } from '../types';

export class OIDCIdentityProvider implements IdentityProvider {
  readonly providerType = 'OIDC';
  constructor(private config?: { issuerUrl: string; clientId: string }) {}

  async authenticate(credentials: AuthCredentials): Promise<AuthSession> {
    throw new InfrastructureCapabilityError('OIDC provider is not configured or unsupported in this offline environment.');
  }
  async resolveActor(token: string): Promise<AuthActor | null> {
    throw new InfrastructureCapabilityError('OIDC token verification is unavailable offline.');
  }
  async refreshSession(refreshToken: string): Promise<AuthSession> {
    throw new InfrastructureCapabilityError('OIDC session refresh is unavailable offline.');
  }
  async logout(token: string): Promise<void> {}
  async healthCheck(): Promise<HealthCheckResult> {
    return {
      status: 'MISCONFIGURED',
      providerType: this.providerType,
      latencyMs: 0,
      details: { note: 'Federated OIDC adapter inactive in air-gapped deployment' },
    };
  }
}

export class SAMLIdentityProvider implements IdentityProvider {
  readonly providerType = 'SAML';
  constructor(private config?: { idpMetadataUrl: string; entityId: string }) {}

  async authenticate(credentials: AuthCredentials): Promise<AuthSession> {
    throw new InfrastructureCapabilityError('SAML provider is not configured or unsupported in this offline environment.');
  }
  async resolveActor(token: string): Promise<AuthActor | null> {
    throw new InfrastructureCapabilityError('SAML assertion parsing is unavailable offline.');
  }
  async refreshSession(refreshToken: string): Promise<AuthSession> {
    throw new InfrastructureCapabilityError('SAML does not support token refresh.');
  }
  async logout(token: string): Promise<void> {}
  async healthCheck(): Promise<HealthCheckResult> {
    return {
      status: 'MISCONFIGURED',
      providerType: this.providerType,
      latencyMs: 0,
      details: { note: 'Federated SAML adapter inactive in air-gapped deployment' },
    };
  }
}

export class LDAPIdentityProvider implements IdentityProvider {
  readonly providerType = 'LDAP';
  constructor(private config?: { serverUrl: string; baseDn: string }) {}

  async authenticate(credentials: AuthCredentials): Promise<AuthSession> {
    throw new InfrastructureCapabilityError('LDAP provider is not configured or unsupported in this offline environment.');
  }
  async resolveActor(token: string): Promise<AuthActor | null> {
    throw new InfrastructureCapabilityError('LDAP actor resolution is unavailable offline.');
  }
  async refreshSession(refreshToken: string): Promise<AuthSession> {
    throw new InfrastructureCapabilityError('LDAP does not support token refresh.');
  }
  async logout(token: string): Promise<void> {}
  async healthCheck(): Promise<HealthCheckResult> {
    return {
      status: 'MISCONFIGURED',
      providerType: this.providerType,
      latencyMs: 0,
      details: { note: 'Federated LDAP adapter inactive in air-gapped deployment' },
    };
  }
}
