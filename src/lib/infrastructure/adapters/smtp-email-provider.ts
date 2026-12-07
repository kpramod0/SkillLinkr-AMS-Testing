/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * SMTP Email Provider Adapter (Nodemailer-backed)
 */

import nodemailer from 'nodemailer';
import { EmailProvider, EmailMessage, EmailSendResult, EmailProviderType } from '../email-provider.interface';
import { HealthCheckResult } from '../types';

export interface SmtpProviderOptions {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  fromAddress?: string;
  fromName?: string;
}

export class SmtpEmailProvider implements EmailProvider {
  readonly providerType: EmailProviderType = 'SMTP';
  private transporter: nodemailer.Transporter | null = null;
  private readonly fromAddress: string;
  private readonly fromName: string;

  constructor(private readonly options: SmtpProviderOptions = {}) {
    this.fromAddress = options.fromAddress || process.env.EMAIL_FROM_ADDRESS || 'notifications@skilllinkr.com';
    this.fromName = options.fromName || process.env.EMAIL_FROM_NAME || 'SkillLinkr Academic';
  }

  private getTransporter(): nodemailer.Transporter {
    if (!this.transporter) {
      const host = this.options.host || process.env.SMTP_HOST || '127.0.0.1';
      const port = Number(this.options.port || process.env.SMTP_PORT || (process.env.SMTP_HOST ? 587 : 54335));
      const secure = this.options.secure ?? (process.env.SMTP_SECURE === 'true');
      const user = this.options.user || process.env.SMTP_USER;
      const pass = this.options.pass || process.env.SMTP_PASS;

      const auth = user && pass ? { user, pass } : undefined;

      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth,
        tls: {
          rejectUnauthorized: process.env.NODE_ENV === 'production',
        },
      });
    }
    return this.transporter;
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    try {
      const transporter = this.getTransporter();
      const recipients = Array.isArray(message.to) ? message.to.join(', ') : message.to;

      const info = await transporter.sendMail({
        from: `"${this.fromName}" <${this.fromAddress}>`,
        to: recipients,
        subject: message.subject,
        html: message.bodyHtml,
        text: message.bodyText,
        replyTo: message.replyTo,
        attachments: message.attachments?.map(a => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType,
        })),
      });

      return {
        success: true,
        messageId: info.messageId,
        provider: this.providerType,
        timestamp: new Date().toISOString(),
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'SMTP delivery failed',
        provider: this.providerType,
        timestamp: new Date().toISOString(),
      };
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      const transporter = this.getTransporter();
      await transporter.verify();
      return {
        status: 'HEALTHY',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        details: { fromAddress: this.fromAddress },
      };
    } catch (err: any) {
      return {
        status: 'DEGRADED',
        providerType: this.providerType,
        latencyMs: Date.now() - start,
        error: err.message || 'SMTP connection verification failed',
      };
    }
  }
}

