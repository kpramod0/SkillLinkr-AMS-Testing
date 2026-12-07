/**
 * Multi-Tenant Architecture Phase 15: Support Bundle Service
 * Generates offline diagnostic archives for university administrators without leaking secrets or student data.
 */

import crypto from 'crypto';
import { SupportBundleMetadata, TenantInfrastructureHealth, NetworkMode } from '../types';

export interface SupportBundlePackage {
  metadata: SupportBundleMetadata;
  sanitizedLogs: string[];
  diagnostics: {
    nodeVersion: string;
    platform: string;
    uptimeSeconds: number;
    memoryUsageMb: number;
  };
}

export class SupportBundleService {
  static sanitizeLogLine(line: string): string {
    // Redact tokens, passwords, bearer headers, connection strings
    return line
      .replace(/password=['"]?[^'"\s]+['"]?/gi, 'password=[REDACTED]')
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/postgres(ql)?:\/\/[^:]+:[^@]+@/gi, 'postgresql://[REDACTED]:[REDACTED]@')
      .replace(/secret=['"]?[^'"\s]+['"]?/gi, 'secret=[REDACTED]')
      .replace(/token=['"]?[^'"\s]+['"]?/gi, 'token=[REDACTED]');
  }

  static generateSupportBundle(options: {
    installationId: string;
    tenantId: string;
    institutionId: string;
    applicationVersion?: string;
    schemaVersion?: string;
    networkMode?: NetworkMode;
    health: TenantInfrastructureHealth;
    rawLogs?: string[];
    includeStudentSubmissions?: boolean;
  }): SupportBundlePackage {
    const sanitizedLogs = (options.rawLogs || []).map((l) => this.sanitizeLogLine(l));

    const metadata: SupportBundleMetadata = {
      bundleId: `bundle_${crypto.randomUUID()}`,
      installationId: options.installationId,
      tenantId: options.tenantId,
      institutionId: options.institutionId,
      applicationVersion: options.applicationVersion || '1.0.0',
      schemaVersion: options.schemaVersion || '1.0.0',
      networkMode: options.networkMode || 'AIR_GAPPED',
      generatedAt: new Date().toISOString(),
      logsCount: sanitizedLogs.length,
      health: options.health,
    };

    return {
      metadata,
      sanitizedLogs,
      diagnostics: {
        nodeVersion: process.version,
        platform: process.platform,
        uptimeSeconds: Math.floor(process.uptime()),
        memoryUsageMb: Math.round(process.memoryUsage().heapUsed / (1024 * 1024)),
      },
    };
  }
}
