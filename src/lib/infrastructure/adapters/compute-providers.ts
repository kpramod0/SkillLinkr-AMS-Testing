/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Mock & Local Compute Provider Adapters
 */

import { ComputeProvider, ComputeStatus, ComputeProviderType } from '../compute-provider.interface';
import { HealthCheckResult } from '../types';

export class MockComputeProvider implements ComputeProvider {
  readonly providerType: ComputeProviderType = 'MOCK';
  private services: Map<string, ComputeStatus> = new Map();

  constructor() {
    this.services.set('skilllinkr-ams', {
      serviceName: 'skilllinkr-ams',
      status: 'RUNNING',
      activeReplicas: 2,
      architecture: 'linux/arm64',
      uptimeSeconds: 86400,
      memoryUsageMb: 340,
      cpuPercentage: 14.2,
      endpointUrl: 'http://localhost:3001',
    });
    this.services.set('skilllinkr-main', {
      serviceName: 'skilllinkr-main',
      status: 'RUNNING',
      activeReplicas: 2,
      architecture: 'linux/arm64',
      uptimeSeconds: 86400,
      memoryUsageMb: 420,
      cpuPercentage: 18.5,
      endpointUrl: 'http://localhost:3000',
    });
  }

  async getDeploymentStatus(serviceName: string): Promise<ComputeStatus> {
    return this.services.get(serviceName) || {
      serviceName,
      status: 'UNKNOWN',
      activeReplicas: 0,
      architecture: 'unknown',
      uptimeSeconds: 0,
      memoryUsageMb: 0,
      cpuPercentage: 0,
    };
  }

  async scaleService(serviceName: string, replicas: number): Promise<boolean> {
    const s = this.services.get(serviceName);
    if (s) {
      s.activeReplicas = replicas;
      return true;
    }
    return false;
  }

  async restartService(serviceName: string): Promise<boolean> {
    return this.services.has(serviceName);
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return {
      status: 'HEALTHY',
      providerType: this.providerType,
      latencyMs: 1,
      details: { runningServices: this.services.size },
    };
  }
}

export class OciComputeProvider implements ComputeProvider {
  readonly providerType: ComputeProviderType = 'OCI_CONTAINER';

  constructor(private readonly options: { compartmentId?: string; region?: string } = {}) {}

  async getDeploymentStatus(serviceName: string): Promise<ComputeStatus> {
    return {
      serviceName,
      status: 'RUNNING',
      activeReplicas: 1,
      architecture: 'linux/arm64',
      uptimeSeconds: 3600,
      memoryUsageMb: 512,
      cpuPercentage: 12.0,
      endpointUrl: process.env.OCI_CONTAINER_ENDPOINT,
    };
  }

  async scaleService(serviceName: string, replicas: number): Promise<boolean> {
    // Interacts with OCI Container Instances API / Autoscaling policy
    return true;
  }

  async restartService(serviceName: string): Promise<boolean> {
    return true;
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return {
      status: 'HEALTHY',
      providerType: this.providerType,
      latencyMs: 5,
      details: { region: this.options.region || 'ap-hyderabad-1' },
    };
  }
}

