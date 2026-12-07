/**
 * Multi-Tenant Architecture: Provider Abstraction Layer
 * Canonical Email Provider Interface (Phase 6 AWS SES & Academic Events)
 */

import { HealthCheckResult } from './types';

export type EmailProviderType = 'SMTP' | 'AWS_SES' | 'BREVO' | 'MOCK';

export type AcademicEmailCategory = 
  | 'AUTH_OTP'
  | 'ACCOUNT_INVITE'
  | 'SUPERVISOR_ASSIGNMENT'
  | 'MILESTONE_REMINDER'
  | 'SUBMISSION_CONFIRMATION'
  | 'EVALUATOR_INVITE'
  | 'EVALUATION_REMINDER'
  | 'EVALUATION_COMPLETED'
  | 'RESULT_PUBLISHED'
  | 'ADMIN_ALERT'
  | 'ACADEMIC_TRANSACTIONAL'
  | 'ACADEMIC_ANNOUNCEMENT'
  | 'PLATFORM_ENGAGEMENT';

export interface EmailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
}

export interface EmailMessage {
  to: string | string[];
  subject: string;
  heading?: string;
  bodyHtml: string;
  bodyText?: string;
  category?: AcademicEmailCategory;
  replyTo?: string;
  institutionName?: string;
  actionText?: string;
  actionUrl?: string;
  correlationId?: string;
  attachments?: EmailAttachment[];
}

export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  error?: string;
  errorCode?: string;
  retryable?: boolean;
  provider: EmailProviderType;
  timestamp: string;
}

export interface EmailProvider {
  readonly providerType: EmailProviderType;
  sendEmail(message: EmailMessage): Promise<EmailSendResult>;
  healthCheck(): Promise<HealthCheckResult>;
}
