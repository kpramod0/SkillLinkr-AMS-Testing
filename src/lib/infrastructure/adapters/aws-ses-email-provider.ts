/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * AWS SES Email Provider Adapter
 * Supports both direct SES SMTP endpoint and structured AWS credential dispatch.
 */

import { EmailProvider, EmailMessage, EmailSendResult, EmailProviderType } from '../email-provider.interface';
import { HealthCheckResult } from '../types';
import { SmtpEmailProvider } from './smtp-email-provider';

export interface AwsSesProviderOptions {
  region?: string;
  smtpHost?: string;
  smtpUser?: string;
  smtpPass?: string;
  fromAddress?: string;
  fromName?: string;
}

export class AwsSesEmailProvider implements EmailProvider {
  readonly providerType: EmailProviderType = 'AWS_SES';
  private smtpDelegate: SmtpEmailProvider;
  readonly region: string;

  constructor(options: AwsSesProviderOptions = {}) {
    this.region = options.region || process.env.AWS_REGION || process.env.AWS_SES_REGION || 'ap-south-1';
    const host = options.smtpHost || process.env.AWS_SES_SMTP_HOST || `email-smtp.${this.region}.amazonaws.com`;
    const user = options.smtpUser || process.env.AWS_SES_SMTP_USER || process.env.SMTP_USER;
    const pass = options.smtpPass || process.env.AWS_SES_SMTP_PASS || process.env.SMTP_PASS;

    this.smtpDelegate = new SmtpEmailProvider({
      host,
      port: 587,
      secure: false,
      user,
      pass,
      fromAddress: options.fromAddress || process.env.AWS_SES_FROM_ADDRESS || process.env.EMAIL_FROM_ADDRESS,
      fromName: options.fromName || process.env.EMAIL_FROM_NAME || 'SkillLinkr Academic',
    });
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    const result = await this.smtpDelegate.sendEmail(message);
    return {
      ...result,
      provider: this.providerType,
    };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const res = await this.smtpDelegate.healthCheck();
    return {
      ...res,
      providerType: this.providerType,
      details: { ...res.details, region: this.region },
    };
  }
}

