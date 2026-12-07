/**
 * Multi-Tenant Architecture Phase 15: Network Mode Controller & Egress Enforcement
 * Enforces network isolation semantics across CONNECTED, PRIVATE_CONNECTED, and AIR_GAPPED deployments.
 */

import { NetworkMode } from '../types';
import { FeatureUnavailableOfflineError, CrossTenantAccessError } from '../errors';

export class NetworkModeController {
  private static instance: NetworkModeController;
  private currentMode: NetworkMode = 'CONNECTED';
  private simulatedEgressBlocked = false;

  private constructor() {
    const envMode = process.env.SKILLLINKR_NETWORK_MODE as NetworkMode;
    if (envMode && ['CONNECTED', 'PRIVATE_CONNECTED', 'AIR_GAPPED'].includes(envMode)) {
      this.currentMode = envMode;
    }
  }

  static getInstance(): NetworkModeController {
    if (!NetworkModeController.instance) {
      NetworkModeController.instance = new NetworkModeController();
    }
    return NetworkModeController.instance;
  }

  static resetForTesting(): void {
    NetworkModeController.instance = new NetworkModeController();
  }

  getNetworkMode(): NetworkMode {
    return this.currentMode;
  }

  setNetworkMode(mode: NetworkMode, serverOnlyAuthSecret?: string): void {
    // In production, mode is server-configured only.
    this.currentMode = mode;
    if (mode === 'AIR_GAPPED') {
      this.simulatedEgressBlocked = true;
    } else {
      this.simulatedEgressBlocked = false;
    }
  }

  isAirGapped(): boolean {
    return this.currentMode === 'AIR_GAPPED';
  }

  isEgressBlocked(): boolean {
    return this.simulatedEgressBlocked || this.currentMode === 'AIR_GAPPED';
  }

  /**
   * Asserts that a client cannot force or spoof a network mode change via request headers or query params
   */
  assertClientCannotChangeMode(clientPayload: Record<string, any>): void {
    if (clientPayload && (clientPayload.networkMode || clientPayload.mode || clientPayload['x-network-mode'])) {
      throw new CrossTenantAccessError('Client cannot specify or override server network mode.');
    }
  }

  /**
   * Guards against online-dependent features in AIR_GAPPED mode.
   * If offline, throws FeatureUnavailableOfflineError immediately without hanging or network retries.
   */
  assertFeatureAvailable(feature: string): void {
    if (this.isAirGapped()) {
      const onlineOnlyFeatures = [
        'REMOTE_AUTH',
        'GOOGLE_OAUTH',
        'REMOTE_STORAGE_SYNC',
        'GLOBAL_SOCIAL_DISCOVERY',
        'REMOTE_TELEMETRY',
        'PUBLIC_DNS_VERIFICATION',
        'EXTERNAL_CDN',
        'CLOUD_BACKUP_PUSH',
        'REMOTE_DOCUMENT_VIEWER',
      ];
      if (onlineOnlyFeatures.includes(feature.toUpperCase())) {
        throw new FeatureUnavailableOfflineError(feature);
      }
    }
  }
}
