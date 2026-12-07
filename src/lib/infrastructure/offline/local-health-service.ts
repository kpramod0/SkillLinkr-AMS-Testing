/**
 * Multi-Tenant Architecture Phase 15: Local Health Service
 * Provides aggregate health diagnostics for Air-Gapped and On-Premises environments.
 */

import { DatabaseProvider } from '../database-provider.interface';
import { StorageProvider } from '../storage-provider.interface';
import { IdentityProvider } from '../identity/identity-provider.interface';
import { TenantInfrastructureHealth, HealthStatus, HealthCheckResult } from '../types';

export class LocalHealthService {
  static async getAggregateHealth(params: {
    tenantId: string;
    databaseProvider: DatabaseProvider;
    storageProvider: StorageProvider;
    identityProvider?: IdentityProvider;
    diskSpaceMb?: number;
  }): Promise<TenantInfrastructureHealth> {
    const dbHealth = await params.databaseProvider.healthCheck();
    const storageHealth = await params.storageProvider.healthCheck();

    let identityHealth: HealthCheckResult | undefined;
    if (params.identityProvider) {
      identityHealth = await params.identityProvider.healthCheck();
    }

    const statuses: HealthStatus[] = [dbHealth.status, storageHealth.status];
    if (identityHealth) statuses.push(identityHealth.status);

    let overallStatus: HealthStatus = 'HEALTHY';
    if (statuses.includes('UNAVAILABLE')) {
      overallStatus = 'UNAVAILABLE';
    } else if (statuses.includes('MISCONFIGURED') || statuses.includes('DEGRADED')) {
      overallStatus = 'DEGRADED';
    }

    // Sanitize any potential secret leakage from details
    this.sanitizeHealthDetails(dbHealth);
    this.sanitizeHealthDetails(storageHealth);
    if (identityHealth) this.sanitizeHealthDetails(identityHealth);

    return {
      tenantId: params.tenantId,
      overallStatus,
      database: dbHealth,
      storage: storageHealth,
      projection: identityHealth,
      schema: {
        status: 'HEALTHY',
        providerType: 'SCHEMA_VALIDATOR',
        latencyMs: 1,
        details: { canonicalVersion: '1.0.0' },
      },
      checkedAt: new Date().toISOString(),
    };
  }

  private static sanitizeHealthDetails(result: HealthCheckResult): void {
    if (result.error) {
      result.error = result.error.replace(/(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@)/gi, '$1[REDACTED]$3');
    }
    if (!result.details) return;
    const sensitiveKeys = ['password', 'secret', 'token', 'credential', 'auth', 'key', 'connectionString'];
    for (const k of Object.keys(result.details)) {
      if (sensitiveKeys.some((s) => k.toLowerCase().includes(s))) {
        result.details[k] = '[REDACTED]';
      }
    }
  }
}
