/**
 * Multi-Tenant Architecture Phase 15: Local Authentication Provider
 * Offline-capable, zero-cloud identity provider for Air-Gapped and Private On-Prem deployments.
 */

import crypto from 'crypto';
import { Client } from 'pg';
import { IdentityProvider, AuthCredentials, AuthSession, AuthActor } from './identity-provider.interface';
import { LocalAuthError, InfrastructureConfigurationError } from '../errors';
import { HealthCheckResult, LocalAuthRole } from '../types';

export interface LocalUserRecord {
  id: string;
  installationId: string;
  institutionId: string;
  username: string;
  email: string;
  passwordHash: string;
  role: LocalAuthRole;
  fullName: string;
  active: boolean;
  createdAt: string;
}

export class LocalAuthIdentityProvider implements IdentityProvider {
  readonly providerType = 'LOCAL_AUTH';
  private connectionString: string;
  private tokenSecret: string;
  private activeSessions: Map<string, { actor: AuthActor; expiresAt: number }> = new Map();
  private failedAttempts: Map<string, { count: number; lockedUntil: number; lastFailedAt: number }> = new Map();

  constructor(options: { connectionString: string; tokenSecret?: string }) {
    this.connectionString = options.connectionString;
    this.tokenSecret = options.tokenSecret || 'local-offline-session-secret-key-salt-32bytes';
  }

  /**
   * Password policy validator for local auth accounts
   */
  static validatePasswordPolicy(password: string): { valid: boolean; error?: string } {
    if (!password || typeof password !== 'string') {
      return { valid: false, error: 'Password is required' };
    }
    if (password.length < 8) {
      return { valid: false, error: 'Password must be at least 8 characters in length' };
    }
    if (password.length > 72) {
      return { valid: false, error: 'Password must not exceed 72 characters' };
    }

    const lower = password.toLowerCase();
    const commonWeak = ['password', '12345678', 'admin1234', 'skilllinkr', 'welcome123'];
    if (commonWeak.some(w => lower === w || lower.includes(w))) {
      return { valid: false, error: 'Password contains a prohibited common dictionary pattern' };
    }

    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasDigitOrSpecial = /[\d\W_]/.test(password);

    if (!hasUpper || !hasLower || !hasDigitOrSpecial) {
      return {
        valid: false,
        error: 'Password must contain uppercase, lowercase, and numeric or special characters',
      };
    }

    return { valid: true };
  }

  /**
   * Upgraded password hashing using standard PBKDF2-HMAC-SHA256 with 100,000 iterations and per-user salt.
   * Format: pbkdf2:sha256:<iterations>:<salt>:<hash>
   */
  static hashPassword(password: string, customSalt?: string, iterations = 100000): string {
    const salt = customSalt || crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex');
    return `pbkdf2:sha256:${iterations}:${salt}:${hash}`;
  }

  /**
   * Verifies password against stored hash with backward compatibility for legacy 10k round hashes.
   */
  static verifyPassword(password: string, storedHash: string): { valid: boolean; needsRehash: boolean } {
    if (!storedHash) return { valid: false, needsRehash: false };

    // Format: pbkdf2:sha256:<iterations>:<salt>:<hash>
    if (storedHash.startsWith('pbkdf2:sha256:')) {
      const parts = storedHash.split(':');
      if (parts.length === 5) {
        const iterations = parseInt(parts[2], 10);
        const salt = parts[3];
        const expectedHashHex = parts[4];

        const computedHash = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256');
        const expectedBuf = Buffer.from(expectedHashHex, 'hex');

        if (computedHash.length === expectedBuf.length && crypto.timingSafeEqual(computedHash, expectedBuf)) {
          return { valid: true, needsRehash: iterations < 100000 };
        }
      }
      return { valid: false, needsRehash: false };
    }

    // Legacy unformatted hash (10,000 rounds with default salt)
    const legacyHash = crypto.pbkdf2Sync(password, 'local_salt_offline', 10000, 32, 'sha256').toString('hex');
    if (storedHash === legacyHash) {
      return { valid: true, needsRehash: true };
    }

    return { valid: false, needsRehash: false };
  }

  /**
   * RFC 6238 TOTP Multi-Factor Authentication Implementation for Local/Airgap Admin Accounts
   */
  static generateTotpSecret(): string {
    return crypto.randomBytes(20).toString('hex');
  }

  static generateTotpCode(secret: string, timeStep = Math.floor(Date.now() / 30000)): string {
    const timeBuffer = Buffer.alloc(8);
    timeBuffer.writeBigInt64BE(BigInt(timeStep));

    const hmac = crypto.createHmac('sha1', Buffer.from(secret, 'hex'));
    hmac.update(timeBuffer);
    const digest = hmac.digest();

    const offset = digest[digest.length - 1] & 0xf;
    const code = (
      ((digest[offset] & 0x7f) << 24) |
      ((digest[offset + 1] & 0xff) << 16) |
      ((digest[offset + 2] & 0xff) << 8) |
      (digest[offset + 3] & 0xff)
    ) % 1000000;

    return code.toString().padStart(6, '0');
  }

  static verifyTotp(code: string, secret: string, windowSteps = 1): boolean {
    const currentStep = Math.floor(Date.now() / 30000);
    for (let step = currentStep - windowSteps; step <= currentStep + windowSteps; step++) {
      if (this.generateTotpCode(secret, step) === code.trim()) {
        return true;
      }
    }
    return false;
  }

  async registerUser(user: {
    id?: string;
    installationId: string;
    institutionId: string;
    username: string;
    email: string;
    password: string;
    role: LocalAuthRole;
    fullName: string;
  }): Promise<AuthActor> {
    const userId = user.id || crypto.randomUUID();

    // Reject global SaaS SUPER_ADMIN in local auth
    if ((user.role as string) === 'SUPER_ADMIN') {
      throw new InfrastructureConfigurationError(
        'Global SaaS SUPER_ADMIN is invalid for local air-gapped authentication. Use LOCAL_PLATFORM_ADMIN.'
      );
    }

    // Validate password policy
    const policyResult = LocalAuthIdentityProvider.validatePasswordPolicy(user.password);
    if (!policyResult.valid) {
      throw new LocalAuthError(policyResult.error || 'Password policy violation');
    }

    // Modern 100k iteration hash with unique salt
    const passwordHash = LocalAuthIdentityProvider.hashPassword(user.password);

    const client = new Client(this.connectionString);
    await client.connect();
    try {
      await client.query(`
        INSERT INTO public.local_auth_users (
          id, installation_id, institution_id, username, email, password_hash, role, full_name, active
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
        ON CONFLICT (username) DO UPDATE SET
          password_hash = EXCLUDED.password_hash,
          role = EXCLUDED.role,
          full_name = EXCLUDED.full_name,
          active = true;
      `, [userId, user.installationId, user.institutionId, user.username, user.email, passwordHash, user.role, user.fullName]);

      return {
        id: userId,
        institutionId: user.institutionId,
        username: user.username,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
      };
    } finally {
      await client.end();
    }
  }

  async authenticate(credentials: AuthCredentials): Promise<AuthSession> {
    if (!credentials.username && !credentials.email) {
      throw new LocalAuthError('Username or email is required for local authentication.');
    }
    if (!credentials.password) {
      throw new LocalAuthError('Password is required for local authentication.');
    }

    const accountKey = (credentials.username || credentials.email || '').toLowerCase().trim();
    const now = Date.now();

    // Check account lockout
    const attempt = this.failedAttempts.get(accountKey);
    if (attempt && attempt.lockedUntil > now) {
      const waitSeconds = Math.ceil((attempt.lockedUntil - now) / 1000);
      throw new LocalAuthError(`Account temporarily locked due to excessive failed attempts. Please try again in ${waitSeconds} seconds.`);
    }

    const client = new Client(this.connectionString);
    await client.connect();
    try {
      const query = credentials.username
        ? 'SELECT * FROM public.local_auth_users WHERE username = $1'
        : 'SELECT * FROM public.local_auth_users WHERE email = $1';
      const val = credentials.username || credentials.email;

      const res = await client.query(query, [val]);
      if (res.rows.length === 0) {
        this.recordFailedAttempt(accountKey);
        throw new LocalAuthError('Invalid local credentials or user not found.');
      }

      const row = res.rows[0];
      if (!row.active) {
        throw new LocalAuthError('User account is deactivated.');
      }

      const verifyResult = LocalAuthIdentityProvider.verifyPassword(credentials.password, row.password_hash);
      if (!verifyResult.valid) {
        this.recordFailedAttempt(accountKey);
        throw new LocalAuthError('Invalid local credentials.');
      }

      // Successful authentication: clear lockout counters
      this.failedAttempts.delete(accountKey);

      // Rehash-on-login if upgrade needed
      if (verifyResult.needsRehash) {
        const upgradedHash = LocalAuthIdentityProvider.hashPassword(credentials.password);
        await client.query('UPDATE public.local_auth_users SET password_hash = $1 WHERE id = $2', [upgradedHash, row.id]);
      }

      const actor: AuthActor = {
        id: row.id,
        institutionId: row.institution_id,
        username: row.username,
        email: row.email,
        role: row.role as LocalAuthRole,
        fullName: row.full_name,
      };

      const token = `local_${crypto.randomUUID()}`;
      const expiresAt = Date.now() + 24 * 60 * 60 * 1000; // 24 hours
      this.activeSessions.set(token, { actor, expiresAt });

      return {
        token,
        refreshToken: `refresh_${crypto.randomUUID()}`,
        expiresAt: new Date(expiresAt).toISOString(),
        actor,
      };
    } finally {
      await client.end();
    }
  }

  private recordFailedAttempt(accountKey: string): void {
    const now = Date.now();
    const existing = this.failedAttempts.get(accountKey);
    const count = (existing ? existing.count : 0) + 1;
    // 5 attempts within 15 minutes leads to a 15-minute lockout
    const lockedUntil = count >= 5 ? now + 15 * 60 * 1000 : 0;
    this.failedAttempts.set(accountKey, { count, lockedUntil, lastFailedAt: now });
  }

  async resolveActor(token: string): Promise<AuthActor | null> {
    const session = this.activeSessions.get(token);
    if (!session) {
      return null;
    }
    if (Date.now() > session.expiresAt) {
      this.activeSessions.delete(token);
      return null;
    }
    return session.actor;
  }

  async refreshSession(refreshToken: string): Promise<AuthSession> {
    throw new LocalAuthError('Token refresh not supported for simulated session.');
  }

  async logout(token: string): Promise<void> {
    this.activeSessions.delete(token);
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      const client = new Client(this.connectionString);
      await client.connect();
      await client.query('SELECT count(*) FROM public.local_auth_users');
      await client.end();
      return {
        status: 'HEALTHY',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        details: { userStore: 'LOCAL_POSTGRES', activeSessionsCount: this.activeSessions.size },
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
