/**
 * Multi-Tenant Architecture: Scheduled Backup Orchestration & Retention Manager
 * Orchestrates automated periodic PTBF backups, mandatory verification, and local retention pruning.
 */

import { TenantBackupService } from './tenant-backup-service';
import { TenantBackupManifest } from './types';

export type PortableTenantBackupPackage = {
  manifest?: TenantBackupManifest | any;
  dataset?: Record<string, any[]>;
  storageObjects?: any[];
  [key: string]: any;
};

export interface ITenantBackupProvider {
  createBackup(tenantId: string, options?: any): Promise<PortableTenantBackupPackage>;
  verifyBackup(pkg: PortableTenantBackupPackage): Promise<{ valid: boolean; errors: string[] }>;
  restoreBackup?(pkg: PortableTenantBackupPackage, options?: any): Promise<any>;
}

export interface ScheduledBackupRecord {
  backupId: string;
  tenantId: string;
  createdAt: string;
  verified: boolean;
  tableCount: number;
  totalRowCount: number;
  package: PortableTenantBackupPackage;
}

export interface BackupExecutionResult {
  success: boolean;
  backupId: string;
  verified: boolean;
  retainedCount: number;
  prunedCount: number;
  error?: string;
}

export class TenantBackupScheduler {
  private backupService: ITenantBackupProvider;
  private retentionLimit: number;
  private backupHistory: Map<string, ScheduledBackupRecord[]> = new Map();

  constructor(backupService: ITenantBackupProvider, retentionLimit = 7) {
    this.backupService = backupService;
    this.retentionLimit = Math.max(1, retentionLimit);
  }

  /**
   * Executes a scheduled tenant backup with mandatory post-backup verification and retention pruning.
   */
  async executeScheduledBackup(tenantId: string): Promise<BackupExecutionResult> {
    const timestamp = Date.now();
    const backupId = `auto-backup-${tenantId.slice(0, 8)}-${timestamp}`;

    try {
      // 1. Generate PTBF backup
      const backupPackage = await this.backupService.createBackup(tenantId, { backupId });

      // 2. Mandatory cryptographic verification
      const verifyResult = await this.backupService.verifyBackup(backupPackage);
      if (!verifyResult.valid) {
        return {
          success: false,
          backupId,
          verified: false,
          retainedCount: this.getHistory(tenantId).length,
          prunedCount: 0,
          error: `Scheduled backup verification failed: ${verifyResult.errors.join('; ')}`,
        };
      }

      // 3. Record in tenant backup registry
      const record: ScheduledBackupRecord = {
        backupId,
        tenantId,
        createdAt: new Date(timestamp).toISOString(),
        verified: true,
        tableCount: backupPackage.manifest.tables.length,
        totalRowCount: backupPackage.manifest.total_rows,
        package: backupPackage,
      };

      const history = this.getHistory(tenantId);
      history.unshift(record);

      // 4. Retention Pruning: enforce retention limit
      let prunedCount = 0;
      if (history.length > this.retentionLimit) {
        prunedCount = history.length - this.retentionLimit;
        history.splice(this.retentionLimit);
      }

      return {
        success: true,
        backupId,
        verified: true,
        retainedCount: history.length,
        prunedCount,
      };
    } catch (err: any) {
      return {
        success: false,
        backupId,
        verified: false,
        retainedCount: this.getHistory(tenantId).length,
        prunedCount: 0,
        error: err.message || String(err),
      };
    }
  }

  getHistory(tenantId: string): ScheduledBackupRecord[] {
    if (!this.backupHistory.has(tenantId)) {
      this.backupHistory.set(tenantId, []);
    }
    return this.backupHistory.get(tenantId)!;
  }

  clearHistory(tenantId?: string): void {
    if (tenantId) {
      this.backupHistory.delete(tenantId);
    } else {
      this.backupHistory.clear();
    }
  }
}
