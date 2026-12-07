/**
 * Multi-Tenant Architecture Phase 15: Secret Provider Abstraction
 * Decouples secret management for Air-Gapped, On-Prem, and Cloud environments.
 */

import { HealthCheckResult } from '../types';

export interface SecretProvider {
  readonly providerType: string;
  getSecret(key: string): Promise<string | null>;
  setSecret(key: string, value: string): Promise<void>;
  deleteSecret(key: string): Promise<void>;
  listSecretKeys(): Promise<string[]>; // Returns key names only, NEVER plaintext secret values
  healthCheck(): Promise<HealthCheckResult>;
}
