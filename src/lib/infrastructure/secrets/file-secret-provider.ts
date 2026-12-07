/**
 * Multi-Tenant Architecture Phase 15: File-Based Secret Provider
 * Stores and retrieves secrets from a protected local filesystem path in air-gapped environments.
 */

import fs from 'fs';
import path from 'path';
import { SecretProvider } from './secret-provider.interface';
import { HealthCheckResult } from '../types';

export class FileSecretProvider implements SecretProvider {
  readonly providerType = 'FILE_SECRETS';
  private secretsDir: string;

  constructor(options?: { secretsDir?: string }) {
    this.secretsDir = options?.secretsDir || path.resolve(process.cwd(), '.secrets');
    if (!fs.existsSync(this.secretsDir)) {
      fs.mkdirSync(this.secretsDir, { recursive: true, mode: 0o700 });
    }
  }

  private keyToFilename(key: string): string {
    const encoded = Buffer.from(key).toString('hex');
    return path.join(this.secretsDir, `${encoded}.secret`);
  }

  private filenameToKey(filename: string): string | null {
    if (!filename.endsWith('.secret')) return null;
    const hex = filename.replace('.secret', '');
    try {
      return Buffer.from(hex, 'hex').toString('utf-8');
    } catch {
      return null;
    }
  }

  async getSecret(key: string): Promise<string | null> {
    const file = this.keyToFilename(key);
    if (!fs.existsSync(file)) {
      return null;
    }
    return fs.readFileSync(file, 'utf-8');
  }

  async setSecret(key: string, value: string): Promise<void> {
    const file = this.keyToFilename(key);
    fs.writeFileSync(file, value, { encoding: 'utf-8', mode: 0o600 });
  }

  async deleteSecret(key: string): Promise<void> {
    const file = this.keyToFilename(key);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }

  async listSecretKeys(): Promise<string[]> {
    if (!fs.existsSync(this.secretsDir)) {
      return [];
    }
    const files = fs.readdirSync(this.secretsDir);
    const keys: string[] = [];
    for (const file of files) {
      const k = this.filenameToKey(file);
      if (k) keys.push(k);
    }
    return keys.sort();
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      // Test read/write probe
      const probeKey = '__health_probe__';
      await this.setSecret(probeKey, 'probe');
      await this.deleteSecret(probeKey);
      return {
        status: 'HEALTHY',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        details: { directory: this.secretsDir, keysCount: (await this.listSecretKeys()).length },
      };
    } catch (err: any) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        error: err.message,
      };
    }
  }
}
