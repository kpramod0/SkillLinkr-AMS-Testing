/**
 * SkillLinkr AMS Operational Telemetry: Metrics Collector Abstraction
 * Gathers sanitized internal metrics for latency, failure rates, connection saturation, and security events.
 */

export interface MetricSummary {
  httpRequestsTotal: number;
  http5xxTotal: number;
  httpLatencyP50Ms: number;
  httpLatencyP95Ms: number;
  dbQueriesTotal: number;
  dbLatencyAvgMs: number;
  poolActiveConnections: number;
  poolSaturationPercent: number;
  authFailuresTotal: number;
  ssoFailuresTotal: number;
  storageFailuresTotal: number;
  backupFailuresTotal: number;
  migrationFailuresTotal: number;
}

export class MetricsCollector {
  private httpRequests: { status: number; durationMs: number; timestamp: number }[] = [];
  private dbLatencies: number[] = [];
  private authFailures: number = 0;
  private ssoFailures: number = 0;
  private storageFailures: number = 0;
  private backupFailures: number = 0;
  private migrationFailures: number = 0;
  private poolActive: number = 0;
  private poolMax: number = 20;

  recordHttpRequest(status: number, durationMs: number): void {
    this.httpRequests.push({ status, durationMs, timestamp: Date.now() });
    if (this.httpRequests.length > 1000) {
      this.httpRequests.shift();
    }
  }

  recordDbQuery(durationMs: number): void {
    this.dbLatencies.push(durationMs);
    if (this.dbLatencies.length > 1000) {
      this.dbLatencies.shift();
    }
  }

  recordAuthFailure(): void {
    this.authFailures++;
  }

  recordSsoFailure(): void {
    this.ssoFailures++;
  }

  recordStorageFailure(): void {
    this.storageFailures++;
  }

  recordBackupFailure(): void {
    this.backupFailures++;
  }

  recordMigrationFailure(): void {
    this.migrationFailures++;
  }

  updatePoolStatus(active: number, max: number): void {
    this.poolActive = active;
    this.poolMax = Math.max(1, max);
  }

  getSanitizedMetrics(): MetricSummary {
    const totalHttp = this.httpRequests.length;
    const http5xx = this.httpRequests.filter(r => r.status >= 500).length;

    const sortedLatencies = [...this.httpRequests.map(r => r.durationMs)].sort((a, b) => a - b);
    const p50 = sortedLatencies.length > 0 ? sortedLatencies[Math.floor(sortedLatencies.length * 0.5)] : 0;
    const p95 = sortedLatencies.length > 0 ? sortedLatencies[Math.floor(sortedLatencies.length * 0.95)] : 0;

    const dbTotal = this.dbLatencies.length;
    const dbAvg = dbTotal > 0 ? this.dbLatencies.reduce((a, b) => a + b, 0) / dbTotal : 0;

    return {
      httpRequestsTotal: totalHttp,
      http5xxTotal: http5xx,
      httpLatencyP50Ms: Math.round(p50),
      httpLatencyP95Ms: Math.round(p95),
      dbQueriesTotal: dbTotal,
      dbLatencyAvgMs: Math.round(dbAvg * 10) / 10,
      poolActiveConnections: this.poolActive,
      poolSaturationPercent: Math.round((this.poolActive / this.poolMax) * 100),
      authFailuresTotal: this.authFailures,
      ssoFailuresTotal: this.ssoFailures,
      storageFailuresTotal: this.storageFailures,
      backupFailuresTotal: this.backupFailures,
      migrationFailuresTotal: this.migrationFailures,
    };
  }

  reset(): void {
    this.httpRequests = [];
    this.dbLatencies = [];
    this.authFailures = 0;
    this.ssoFailures = 0;
    this.storageFailures = 0;
    this.backupFailures = 0;
    this.migrationFailures = 0;
    this.poolActive = 0;
  }
}

export const globalMetrics = new MetricsCollector();
