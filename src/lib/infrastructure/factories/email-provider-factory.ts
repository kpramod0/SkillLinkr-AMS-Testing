/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Email Provider Factory
 */

import { EmailProvider, EmailProviderType } from '../email-provider.interface';
import { SmtpEmailProvider } from '../adapters/smtp-email-provider';
import { AwsSesEmailProvider } from '../adapters/aws-ses-email-provider';
import { MockEmailProvider } from '../adapters/mock-email-provider';

export class EmailProviderFactory {
  private static mockOverride: EmailProvider | null = null;
  private static instanceCache: Map<string, EmailProvider> = new Map();

  static setMockProvider(provider: EmailProvider | null): void {
    this.mockOverride = provider;
  }

  static getEmailProvider(type?: EmailProviderType): EmailProvider {
    if (this.mockOverride) {
      return this.mockOverride;
    }

    const providerType = type || (process.env.EMAIL_PROVIDER_TYPE as EmailProviderType) || (process.env.AWS_SES_SMTP_USER ? 'AWS_SES' : 'SMTP');

    if (process.env.NODE_ENV === 'test' && !type) {
      if (!this.instanceCache.has('MOCK')) {
        this.instanceCache.set('MOCK', new MockEmailProvider());
      }
      return this.instanceCache.get('MOCK')!;
    }

    if (!this.instanceCache.has(providerType)) {
      switch (providerType) {
        case 'AWS_SES':
          this.instanceCache.set(providerType, new AwsSesEmailProvider());
          break;
        case 'BREVO':
          // Brevo rollback using Brevo SMTP relay or configured credentials
          this.instanceCache.set('BREVO', new SmtpEmailProvider({
            host: process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com',
            port: 587,
            secure: false,
            user: process.env.BREVO_SMTP_USER || process.env.SMTP_USER,
            pass: process.env.BREVO_SMTP_PASS || process.env.SMTP_PASS,
          }));
          break;
        case 'MOCK':
          this.instanceCache.set(providerType, new MockEmailProvider());
          break;
        case 'SMTP':
        default:
          this.instanceCache.set('SMTP', new SmtpEmailProvider());
          break;
      }
    }

    return this.instanceCache.get(providerType)!;
  }

  static create(type?: EmailProviderType): EmailProvider {
    return this.getEmailProvider(type);
  }
}

