/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * In-Memory Mock Email Provider for Local Testing & CI/CD
 */

import { EmailProvider, EmailMessage, EmailSendResult, EmailProviderType } from '../email-provider.interface';
import { HealthCheckResult } from '../types';

export class MockEmailProvider implements EmailProvider {
  readonly providerType: EmailProviderType = 'MOCK';
  private sentMessages: Array<EmailMessage & { id: string; sentAt: string }> = [];
  private simulatedFailure = false;

  setSimulatedFailure(failure: boolean): void {
    this.simulatedFailure = failure;
  }

  getSentMessages(): Array<EmailMessage & { id: string; sentAt: string }> {
    return [...this.sentMessages];
  }

  clear(): void {
    this.sentMessages = [];
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    if (this.simulatedFailure) {
      return {
        success: false,
        error: 'Simulated email provider network failure',
        provider: this.providerType,
        timestamp: new Date().toISOString(),
      };
    }

    const id = `mock-msg-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    this.sentMessages.push({
      ...message,
      id,
      sentAt: new Date().toISOString(),
    });

    return {
      success: true,
      messageId: id,
      provider: this.providerType,
      timestamp: new Date().toISOString(),
    };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    if (this.simulatedFailure) {
      return {
        status: 'UNAVAILABLE',
        providerType: this.providerType,
        latencyMs: 1,
        error: 'Mock email provider failure triggered',
      };
    }

    return {
      status: 'HEALTHY',
      providerType: this.providerType,
      latencyMs: 1,
      details: { sentCount: this.sentMessages.length },
    };
  }
}

