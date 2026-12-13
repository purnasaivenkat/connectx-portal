import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export interface SendEmailResult {
  success: boolean;
  provider: 'smtp' | 'resend' | 'log';
  messageId?: string;
  error?: string;
}

export interface EmailTransport {
  readonly provider: 'smtp' | 'resend' | 'log';
  send(input: SendEmailInput): Promise<SendEmailResult>;
}

/**
 * Microsoft 365 / Standard SMTP transport using STARTTLS on port 587 (or SSL on 465).
 * Reads SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM from env.
 */
class SmtpEmailTransport implements EmailTransport {
  readonly provider = 'smtp' as const;
  private transporter: nodemailer.Transporter | null = null;

  private getTransporter(): nodemailer.Transporter {
    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: env.email.smtpHost,
        port: env.email.smtpPort,
        secure: env.email.smtpSecure,
        requireTLS: !env.email.smtpSecure && env.email.smtpPort === 587,
        auth: {
          user: env.email.smtpUser,
          pass: env.email.smtpPassword,
        },
        tls: {
          minVersion: 'TLSv1.2',
          rejectUnauthorized: true,
        },
      });
    }
    return this.transporter;
  }

  async verify(): Promise<{ ok: boolean; provider: 'smtp'; message: string }> {
    if (!env.email.smtpUser || !env.email.smtpPassword) {
      return {
        ok: false,
        provider: 'smtp',
        message: 'SMTP credentials (SMTP_USER / SMTP_PASSWORD) are not configured in .env',
      };
    }
    try {
      await this.getTransporter().verify();
      return {
        ok: true,
        provider: 'smtp',
        message: `Connected cleanly to ${env.email.smtpHost}:${env.email.smtpPort} as ${env.email.smtpUser}`,
      };
    } catch (err: any) {
      return {
        ok: false,
        provider: 'smtp',
        message: err?.message || 'SMTP verification failed',
      };
    }
  }

  async send(input: SendEmailInput): Promise<SendEmailResult> {
    if (!env.email.smtpUser || !env.email.smtpPassword) {
      return {
        success: false,
        provider: 'smtp',
        error: 'SMTP credentials (SMTP_USER / SMTP_PASSWORD) are not configured in .env',
      };
    }

    try {
      const info = await this.getTransporter().sendMail({
        from: env.email.smtpFrom,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html ?? wrapTextAsHtml(input.text),
        ...(input.replyTo ? { replyTo: input.replyTo } : {}),
      });
      return {
        success: true,
        provider: 'smtp',
        messageId: info.messageId,
      };
    } catch (err: any) {
      return {
        success: false,
        provider: 'smtp',
        error: err?.message || 'SMTP send failed',
      };
    }
  }
}

/**
 * Drop-in Resend HTTP API transport so swapping from M365 SMTP to Resend
 * only requires setting EMAIL_PROVIDER=resend + RESEND_API_KEY in .env.
 */
class ResendEmailTransport implements EmailTransport {
  readonly provider = 'resend' as const;

  async send(input: SendEmailInput): Promise<SendEmailResult> {
    if (!env.email.resendApiKey) {
      return {
        success: false,
        provider: 'resend',
        error: 'RESEND_API_KEY is not configured in .env',
      };
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.email.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.email.resendFrom,
          to: [input.to],
          subject: input.subject,
          text: input.text,
          html: input.html ?? wrapTextAsHtml(input.text),
          ...(input.replyTo ? { reply_to: input.replyTo } : {}),
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!response.ok) {
        return {
          success: false,
          provider: 'resend',
          error: payload.message || `Resend returned HTTP ${response.status}`,
        };
      }

      return {
        success: true,
        provider: 'resend',
        messageId: payload.id || `re_${Date.now()}`,
      };
    } catch (err: any) {
      return {
        success: false,
        provider: 'resend',
        error: err?.message || 'Resend send failed',
      };
    }
  }
}

class LogEmailTransport implements EmailTransport {
  readonly provider = 'log' as const;

  async send(input: SendEmailInput): Promise<SendEmailResult> {
    const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    console.info(`[Email:log] To=${input.to} Subject="${input.subject}" id=${id}`);
    return { success: true, provider: 'log', messageId: id };
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function wrapTextAsHtml(text: string): string {
  return `<pre style="font-family:Inter,Arial,sans-serif;white-space:pre-wrap;line-height:1.5">${escapeHtml(text)}</pre>`;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function createTransport(): EmailTransport {
  if (env.email.provider === 'resend') return new ResendEmailTransport();
  if (env.email.provider === 'log') return new LogEmailTransport();
  return new SmtpEmailTransport();
}

const activeTransport: EmailTransport = createTransport();

/**
 * Clean single email-sending helper used across the entire backend.
 * Swap between Microsoft 365 SMTP and Resend purely via EMAIL_PROVIDER env var.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  return activeTransport.send({
    ...input,
    to: sanitizeHeaderValue(input.to),
    subject: sanitizeHeaderValue(input.subject),
    ...(input.replyTo ? { replyTo: sanitizeHeaderValue(input.replyTo) } : {}),
  });
}

export function getActiveEmailProvider(): 'smtp' | 'resend' | 'log' {
  return activeTransport.provider;
}

export function getEmailTransportStatus() {
  const provider = activeTransport.provider;
  const smtpConfigured = Boolean(env.email.smtpUser && env.email.smtpPassword);
  const resendConfigured = Boolean(env.email.resendApiKey);
  return {
    provider,
    configured: provider === 'log' || (provider === 'smtp' ? smtpConfigured : resendConfigured),
    smtpHost: env.email.smtpHost,
    smtpPort: env.email.smtpPort,
    smtpUser: env.email.smtpUser ? env.email.smtpUser : null,
    fromAddress: provider === 'resend' ? env.email.resendFrom : env.email.smtpFrom,
  };
}

export async function verifyEmailConnection(): Promise<{
  ok: boolean;
  provider: 'smtp' | 'resend' | 'log';
  message: string;
}> {
  if (activeTransport instanceof SmtpEmailTransport) {
    return activeTransport.verify();
  }
  if (activeTransport.provider === 'resend') {
    if (!env.email.resendApiKey) {
      return { ok: false, provider: 'resend', message: 'RESEND_API_KEY is not configured in .env' };
    }
    return { ok: true, provider: 'resend', message: `Resend API key configured (${env.email.resendFrom})` };
  }
  return { ok: true, provider: 'log', message: 'Console log transport active (no outbound network delivery)' };
}
