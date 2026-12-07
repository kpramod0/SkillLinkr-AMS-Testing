/**
 * Multi-Tenant Architecture Phase 15: Environment Secret Provider
 * Resolves secrets from server process environment variables without disk storage.
 */

import { SecretProvider } from './secret-provider.interface';
import { HealthCheckResult } from '../types';

export class EnvironmentSecretProvider implements SecretProvider {
  readonly providerType = 'ENV_SECRETS';
  private prefix: string;

  constructor(options?: { prefix?: string }) {
    this.prefix = options?.prefix || 'SKILLLINKR_SECRET_';
  }

  private keyToEnvVar(key: string): string {
    const sanitized = key.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    return `${this.prefix}${sanitized}`;
  }

  async getSecret(key: string): Promise<string | null> {
    const envVar = this.keyToEnvVar(key);
    return process.env[envVar] || null;
  }

  async setSecret(key: string, value: string): Promise<void> {
    const envVar = this.keyToEnvVar(key);
    process.env[envVar] = value;
  }

  async deleteSecret(key: string): Promise<void> {
    const envVar = this.keyToEnvVar(key);
    delete process.env[envVar];
  }

  async listSecretKeys(): Promise<string[]> {
    return Object.keys(process.env)
      .filter((k) => k.startsWith(this.prefix))
      .map((k) => k.slice(this.prefix.length).toLowerCase())
      .sort();
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return {
      status: 'HEALTHY',
      providerType: this.providerType,
      latencyMs: 0,
      details: { prefix: this.prefix, keysCount: (await this.listSecretKeys()).length },
    };
  }
}
