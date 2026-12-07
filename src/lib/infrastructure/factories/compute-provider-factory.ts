/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Compute Provider Factory
 */

import { ComputeProvider, ComputeProviderType } from '../compute-provider.interface';
import { MockComputeProvider, OciComputeProvider } from '../adapters/compute-providers';

export class ComputeProviderFactory {
  private static mockOverride: ComputeProvider | null = null;
  private static instance: ComputeProvider | null = null;

  static setMockProvider(provider: ComputeProvider | null): void {
    this.mockOverride = provider;
  }

  static getComputeProvider(type?: ComputeProviderType): ComputeProvider {
    if (this.mockOverride) {
      return this.mockOverride;
    }

    const providerType = type || (process.env.COMPUTE_PROVIDER_TYPE as ComputeProviderType) || 'MOCK';

    if (process.env.NODE_ENV === 'test' || providerType === 'MOCK') {
      return new MockComputeProvider();
    }

    if (!this.instance) {
      if (providerType === 'OCI_CONTAINER') {
        this.instance = new OciComputeProvider();
      } else {
        this.instance = new MockComputeProvider();
      }
    }

    return this.instance;
  }
}

