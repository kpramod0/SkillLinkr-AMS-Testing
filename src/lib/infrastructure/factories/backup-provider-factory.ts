/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Backup Provider Factory
 */

import { BackupProvider, BackupProviderType } from '../backup-provider.interface';
import { MockBackupProvider } from '../adapters/backup-providers';

export class BackupProviderFactory {
  private static mockOverride: BackupProvider | null = null;
  private static instance: BackupProvider | null = null;

  static setMockProvider(provider: BackupProvider | null): void {
    this.mockOverride = provider;
  }

  static getBackupProvider(type?: BackupProviderType): BackupProvider {
    if (this.mockOverride) {
      return this.mockOverride;
    }

    if (!this.instance) {
      this.instance = new MockBackupProvider();
    }

    return this.instance;
  }
}

