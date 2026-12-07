/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * DNS & Custom Domain Provider Factory
 */

import { DnsProvider, DnsProviderType } from '../dns-provider.interface';
import { CloudflareDnsProvider, MockDnsProvider } from '../adapters/dns-providers';

export class DnsProviderFactory {
  private static mockOverride: DnsProvider | null = null;
  private static instance: DnsProvider | null = null;

  static setMockProvider(provider: DnsProvider | null): void {
    this.mockOverride = provider;
  }

  static create(type?: DnsProviderType): DnsProvider {
    return this.getDnsProvider(type);
  }

  static getDnsProvider(type?: DnsProviderType): DnsProvider {
    if (this.mockOverride) {
      return this.mockOverride;
    }

    const providerType = type || (process.env.DNS_PROVIDER_TYPE as DnsProviderType) || (process.env.CLOUDFLARE_API_TOKEN ? 'CLOUDFLARE' : 'MOCK');

    if (process.env.NODE_ENV === 'test' || providerType === 'MOCK') {
      return new MockDnsProvider();
    }

    if (!this.instance) {
      if (providerType === 'CLOUDFLARE') {
        this.instance = new CloudflareDnsProvider();
      } else {
        this.instance = new MockDnsProvider();
      }
    }

    return this.instance;
  }
}

