/**
 * Multi-Tenant Architecture Phase 6: AWS SES Email Dispatch, Queue & Bounce Suppression Engine
 */

import { supabaseAdmin } from '@/lib/supabase-admin';
import { EmailProvider, EmailMessage, EmailSendResult, AcademicEmailCategory } from '../email-provider.interface';
import { EmailProviderFactory } from '../factories/email-provider-factory';

export interface DispatchEmailRequest {
  tenantId: string;
  recipientEmail: string;
  subject: string;
  heading?: string;
  bodyHtml: string;
  bodyText?: string;
  category: AcademicEmailCategory;
  correlationId?: string;
  replyTo?: string;
  institutionName?: string;
}

export interface DispatchEmailResult {
  dispatched: boolean;
  status: 'DISPATCHED' | 'SUPPRESSED' | 'RETRY_QUEUED' | 'PERMANENTLY_FAILED';
  messageId?: string;
  provider: string;
  errorCode?: string;
  errorMessage?: string;
}

export class EmailDispatchService {
  private static provider: EmailProvider = EmailProviderFactory.create();

  static setProvider(provider: EmailProvider): void {
    this.provider = provider;
  }

  /**
   * Checks if an email is on the suppression list
   */
  static async isSuppressed(email: string): Promise<boolean> {
    const clean = email.toLowerCase().trim();
    const { data } = await supabaseAdmin
      .from('email_suppression_list')
      .select('id, reason')
      .eq('email', clean)
      .maybeSingle();

    return Boolean(data);
  }

  /**
   * Adds an email address to the suppression list
   */
  static async suppressEmail(
    email: string,
    reason: 'HARD_BOUNCE' | 'COMPLAINT' | 'UNSUBSCRIBE' | 'MANUAL_BLOCK',
    sourceProvider = 'AWS_SES',
    details?: any
  ): Promise<void> {
    const clean = email.toLowerCase().trim();
    await supabaseAdmin
      .from('email_suppression_list')
      .upsert({
        email: clean,
        reason,
        source_provider: sourceProvider,
        details,
        suppressed_at: new Date().toISOString(),
      }, { onConflict: 'email' });
  }

  /**
   * Main dispatch entry point for all academic transactional emails
   */
  static async dispatchEmail(req: DispatchEmailRequest): Promise<DispatchEmailResult> {
    const cleanEmail = req.recipientEmail.toLowerCase().trim();

    // 1. Suppression Check (Hard bounces & complaints)
    const suppressed = await this.isSuppressed(cleanEmail);
    if (suppressed) {
      await supabaseAdmin
        .from('email_dispatch_queue')
        .insert({
          tenant_id: req.tenantId,
          event_category: req.category,
          recipient_email: cleanEmail,
          subject: req.subject,
          body_html: req.bodyHtml,
          body_text: req.bodyText,
          provider: this.provider.providerType,
          status: 'SUPPRESSED',
          failure_code: 'EMAIL_SUPPRESSED_BOUNCE_OR_COMPLAINT',
        });

      return {
        dispatched: false,
        status: 'SUPPRESSED',
        provider: this.provider.providerType,
        errorCode: 'EMAIL_SUPPRESSED',
        errorMessage: 'Recipient is suppressed due to previous hard bounce or spam complaint.',
      };
    }

    // 2. Prepare canonical message
    const msg: EmailMessage = {
      to: cleanEmail,
      subject: req.subject,
      heading: req.heading,
      bodyHtml: req.bodyHtml,
      bodyText: req.bodyText,
      category: req.category,
      correlationId: req.correlationId,
      replyTo: req.replyTo,
      institutionName: req.institutionName,
    };

    // 3. Dispatch via active provider
    const sendResult = await this.provider.sendEmail(msg);

    // 4. Success path
    if (sendResult.success) {
      // Record telemetry
      await supabaseAdmin
        .from('email_event_log')
        .insert({
          tenant_id: req.tenantId,
          event_category: req.category,
          provider: sendResult.provider,
          message_id: sendResult.messageId,
          recipient_count: 1,
          sent_at: new Date().toISOString(),
        });

      return {
        dispatched: true,
        status: 'DISPATCHED',
        messageId: sendResult.messageId,
        provider: sendResult.provider,
      };
    }

    // 5. Failure path
    const isRetryable = sendResult.retryable ?? true;
    const errorCode = sendResult.errorCode || 'DELIVERY_FAILURE';

    if (isRetryable) {
      // Schedule exponential backoff retry in queue
      const nextAttempt = new Date(Date.now() + 60 * 1000).toISOString(); // 1 minute
      await supabaseAdmin
        .from('email_dispatch_queue')
        .insert({
          tenant_id: req.tenantId,
          event_category: req.category,
          recipient_email: cleanEmail,
          subject: req.subject,
          body_html: req.bodyHtml,
          body_text: req.bodyText,
          provider: sendResult.provider,
          status: 'RETRYING',
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_attempt_at: nextAttempt,
          failure_code: errorCode,
          last_error: sendResult.error,
        });

      return {
        dispatched: false,
        status: 'RETRY_QUEUED',
        provider: sendResult.provider,
        errorCode,
        errorMessage: sendResult.error,
      };
    }

    // Permanent rejection
    await supabaseAdmin
      .from('email_dispatch_queue')
      .insert({
        tenant_id: req.tenantId,
        event_category: req.category,
        recipient_email: cleanEmail,
        subject: req.subject,
        body_html: req.bodyHtml,
        body_text: req.bodyText,
        provider: sendResult.provider,
        status: 'FAILED',
        attempt_count: 1,
        last_attempt_at: new Date().toISOString(),
        failure_code: errorCode,
        last_error: sendResult.error,
      });

    if (errorCode === 'PERMANENT_BOUNCE' || errorCode === 'MAILBOX_NOT_FOUND') {
      await this.suppressEmail(cleanEmail, 'HARD_BOUNCE', sendResult.provider, { error: sendResult.error });
    }

    return {
      dispatched: false,
      status: 'PERMANENTLY_FAILED',
      provider: sendResult.provider,
      errorCode,
      errorMessage: sendResult.error,
    };
  }

  /**
   * Inbound Webhook / Event notification processor (SES SNS / Brevo Webhooks)
   */
  static async handleProviderNotification(event: {
    eventType: 'BOUNCE' | 'COMPLAINT' | 'DELIVERY';
    email: string;
    provider: string;
    details?: any;
  }): Promise<void> {
    const clean = event.email.toLowerCase().trim();
    if (event.eventType === 'BOUNCE') {
      await this.suppressEmail(clean, 'HARD_BOUNCE', event.provider, event.details);
    } else if (event.eventType === 'COMPLAINT') {
      await this.suppressEmail(clean, 'COMPLAINT', event.provider, event.details);
    }
  }
}

