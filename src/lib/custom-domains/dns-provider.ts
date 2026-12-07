/**
 * DNS Verification Provider Interface
 * Abstraction layer decoupling DNS query logic from business services.
 */
export interface DnsVerificationProvider {
  lookupTxt(hostname: string): Promise<string[]>;
  lookupCname(hostname: string): Promise<string | null>;
}

/**
 * Deterministic In-Memory Mock DNS Verification Provider for Local Development & Testing.
 * Eliminates reliance on live external DNS, prevents SSRF vulnerabilities,
 * and allows repeatable, deterministic ownership verification tests.
 */
export class MockDnsVerificationProvider implements DnsVerificationProvider {
  private txtStore = new Map<string, string[]>();
  private cnameStore = new Map<string, string>();

  async lookupTxt(hostname: string): Promise<string[]> {
    const key = hostname.toLowerCase().trim();
    return this.txtStore.get(key) || [];
  }

  async lookupCname(hostname: string): Promise<string | null> {
    const key = hostname.toLowerCase().trim();
    return this.cnameStore.get(key) || null;
  }

  /**
   * Test fixture helper: seeds mock TXT records for a challenge host.
   */
  setMockTxt(hostname: string, txtRecords: string[]): void {
    const key = hostname.toLowerCase().trim();
    this.txtStore.set(key, [...txtRecords]);
  }

  /**
   * Test fixture helper: seeds mock CNAME target for a hostname.
   */
  setMockCname(hostname: string, cname: string): void {
    const key = hostname.toLowerCase().trim();
    this.cnameStore.set(key, cname.toLowerCase().trim());
  }

  /**
   * Clears mock DNS records.
   */
  clearMock(hostname?: string): void {
    if (hostname) {
      const key = hostname.toLowerCase().trim();
      this.txtStore.delete(key);
      this.cnameStore.delete(key);
    } else {
      this.txtStore.clear();
      this.cnameStore.clear();
    }
  }

  /**
   * Returns snapshot of current mock records.
   */
  getAllMockRecords(): Record<string, { txt: string[]; cname: string | null }> {
    const result: Record<string, { txt: string[]; cname: string | null }> = {};
    for (const [host, txt] of this.txtStore.entries()) {
      result[host] = { txt, cname: this.cnameStore.get(host) || null };
    }
    return result;
  }
}

// Global active provider singleton (defaulting to Mock provider for local development)
let activeDnsProvider: DnsVerificationProvider = new MockDnsVerificationProvider();

export function getActiveDnsProvider(): DnsVerificationProvider {
  return activeDnsProvider;
}

export function setActiveDnsProvider(provider: DnsVerificationProvider): void {
  activeDnsProvider = provider;
}

export function resetActiveDnsProvider(): void {
  activeDnsProvider = new MockDnsVerificationProvider();
}
