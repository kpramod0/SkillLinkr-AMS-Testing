/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Canonical Compute Provider Interface
 */

import { HealthCheckResult } from './types';

export type ComputeProviderType = 'DOCKER' | 'OCI_CONTAINER' | 'KUBERNETES' | 'MOCK';

export interface ComputeContainerSpec {
  serviceName: string;
  image: string;
  versionTag: string;
  architecture: 'linux/amd64' | 'linux/arm64';
  port: number;
  environmentVariables: Record<string, string>;
  resourceLimits: {
    cpuCores: number;
    memoryMb: number;
  };
  replicas?: number;
}

export interface ComputeStatus {
  serviceName: string;
  status: 'RUNNING' | 'STOPPED' | 'DEGRADED' | 'PROVISIONING' | 'UNKNOWN';
  activeReplicas: number;
  architecture: string;
  uptimeSeconds: number;
  memoryUsageMb: number;
  cpuPercentage: number;
  endpointUrl?: string;
}

export interface ComputeProvider {
  readonly providerType: ComputeProviderType;
  getDeploymentStatus(serviceName: string): Promise<ComputeStatus>;
  scaleService(serviceName: string, replicas: number): Promise<boolean>;
  restartService(serviceName: string): Promise<boolean>;
  healthCheck(): Promise<HealthCheckResult>;
}

