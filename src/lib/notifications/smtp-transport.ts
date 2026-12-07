// Provider-Neutral SMTP Transport & Reusable Branded Email Template
// Supports Local Mailpit testing and seamless Amazon SES production cutover via configuration only.

import nodemailer from 'nodemailer';

export type EmailPayload = {
  to: string;
  recipientName?: string;
  subject: string;
  heading: string;
  bodyText: string;
  actionText?: string;
  actionUrl?: string;
  institutionName?: string;
  category?: 'ACADEMIC_TRANSACTIONAL' | 'ACADEMIC_ANNOUNCEMENT' | 'PLATFORM_ENGAGEMENT';
};

export type EmailSendResult = {
  success: boolean;
  messageId?: string;
  error?: string;
  provider: 'SMTP';
};

/**
 * Returns current SMTP / Email configuration readiness without exposing secrets.
 */
export function getEmailConfigReadiness() {
  const isEnabled = process.env.EMAIL_ENABLED !== 'false';
  const hasSmtpHost = Boolean(process.env.SMTP_HOST);
  const hasSmtpUser = Boolean(process.env.SMTP_USER);
  const hasSmtpPass = Boolean(process.env.SMTP_PASS);
  const fromAddress = process.env.EMAIL_FROM_ADDRESS || 'notifications@skilllinkr.com';
  const fromName = process.env.EMAIL_FROM_NAME || 'SkillLinkr Academic';

  return {
    emailEnabled: isEnabled,
    smtpConfigured: hasSmtpHost && hasSmtpUser && hasSmtpPass,
    activeProvider: hasSmtpHost ? 'AMAZON_SES_OR_CUSTOM_SMTP' : 'LOCAL_MAILPIT',
    fromAddress,
    fromName,
    host: process.env.SMTP_HOST ? 'CONFIGURED' : 'UNCONFIGURED (DEFAULTING TO MAILPIT 127.0.0.1:54335)',
    port: process.env.SMTP_PORT || (process.env.SMTP_HOST ? '587' : '54335'),
    secure: process.env.SMTP_SECURE === 'true'
  };
}

function escapeHtml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Renders the SkillLinkr Branded HTML email shell
 */
export function renderBrandedHtmlEmail(payload: EmailPayload): { html: string; text: string } {
  const {
    recipientName,
    subject,
    heading,
    bodyText,
    actionText,
    actionUrl,
    institutionName
  } = payload;

  const greeting = recipientName ? `Hi ${recipientName},` : 'Hello,';
  const cleanInst = institutionName || 'SkillLinkr Academic';

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 0; color: #1e293b; }
    .container { max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #4f46e5; padding: 24px 32px; color: #ffffff; }
    .header-tag { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #c7d2fe; margin-bottom: 4px; }
    .header-title { font-size: 20px; font-weight: 700; margin: 0; }
    .content { padding: 32px; }
    .greeting { font-size: 15px; font-weight: 600; color: #334155; margin-bottom: 16px; }
    .message { font-size: 14px; line-height: 1.6; color: #475569; margin-bottom: 24px; white-space: pre-line; }
    .button-container { margin: 28px 0; text-align: left; }
    .button { display: inline-block; background-color: #4f46e5; color: #ffffff !important; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 24px; border-radius: 8px; }
    .footer { background: #f8fafc; padding: 20px 32px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; line-height: 1.5; }
    .footer a { color: #4f46e5; text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="header-tag">${escapeHtml(cleanInst)}</div>
      <h1 class="header-title">${escapeHtml(heading || subject)}</h1>
    </div>
    <div class="content">
      <div class="greeting">${escapeHtml(greeting)}</div>
      <div class="message">${escapeHtml(bodyText)}</div>
      ${actionUrl && actionText ? `
      <div class="button-container">
        <a href="${escapeHtml(actionUrl)}" class="button" target="_blank">${escapeHtml(actionText)}</a>
      </div>
      ` : ''}
    </div>
    <div class="footer">
      <p style="margin: 0 0 8px 0;">This is an official academic notification from <strong>${escapeHtml(cleanInst)}</strong> on the SkillLinkr platform.</p>
      <p style="margin: 0;">For your privacy and security, sensitive assessment evaluations are kept confidential inside the portal.</p>
    </div>
  </div>
</body>
</html>
  `.trim();

  // Plain-text fallback
  const text = `
${cleanInst.toUpperCase()}
${heading || subject}
--------------------------------------------------

${greeting}

${bodyText}

${actionUrl && actionText ? `${actionText}: ${actionUrl}\n` : ''}
--------------------------------------------------
This is an official academic notification from ${cleanInst} on SkillLinkr.
  `.trim();

  return { html, text };
}

/**
 * Dispatches an email strictly via standard SMTP transport (Mailpit locally, Amazon SES in production).
 * Zero dependency on proprietary HTTP mail sending APIs.
 */
export async function sendEmail(payload: EmailPayload): Promise<EmailSendResult> {
  if (process.env.EMAIL_ENABLED === 'false') {
    return { success: true, messageId: 'EMAIL_DISABLED_SIMULATED', provider: 'SMTP' };
  }

  const { html, text } = renderBrandedHtmlEmail(payload);
  const fromAddress = process.env.EMAIL_FROM_ADDRESS || 'notifications@skilllinkr.com';
  const fromName = process.env.EMAIL_FROM_NAME || 'SkillLinkr Academic';
  const replyTo = process.env.EMAIL_REPLY_TO || 'no-reply@skilllinkr.com';

  // In local development: defaults to 127.0.0.1:54335 (Mailpit SMTP port)
  // In production: configured via standard SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (Amazon SES)
  const smtpHost = process.env.SMTP_HOST || '127.0.0.1';
  const port = parseInt(process.env.SMTP_PORT || (process.env.SMTP_HOST ? '587' : '54335'), 10);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  try {
    const transportConfig: any = {
      host: smtpHost,
      port,
      secure,
    };

    if (smtpUser && smtpPass) {
      transportConfig.auth = {
        user: smtpUser,
        pass: smtpPass
      };
    }

    const transporter = nodemailer.createTransport(transportConfig);

    const info = await transporter.sendMail({
      from: `"${fromName}" <${fromAddress}>`,
      to: payload.to,
      replyTo,
      subject: payload.subject,
      text,
      html
    });

    return {
      success: true,
      messageId: info.messageId,
      provider: 'SMTP'
    };
  } catch (smtpErr: any) {
    console.error('[SMTP Transport] Delivery error:', smtpErr.message);
    return {
      success: false,
      error: smtpErr.message,
      provider: 'SMTP'
    };
  }
}

/**
 * Sends a test email to verify SMTP / Mailpit connectivity
 */
export async function sendTestEmail(toEmail: string): Promise<EmailSendResult> {
  return sendEmail({
    to: toEmail,
    recipientName: 'Administrator',
    subject: 'SkillLinkr Notification System Readiness Test',
    heading: 'SMTP & Notification Engine Verified',
    bodyText: 'This test confirms that your SkillLinkr notification transport is configured and operational.\n\nIn local development, emails are delivered via standard SMTP to Mailpit. In production, this same transport connects to Amazon SES without code modifications.',
    actionText: 'Open SkillLinkr Portal',
    actionUrl: 'http://localhost:3000/main/academic',
    institutionName: 'SkillLinkr Platform Administration',
    category: 'ACADEMIC_TRANSACTIONAL'
  });
}
