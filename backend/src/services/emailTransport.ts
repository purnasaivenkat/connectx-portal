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
      const replyAddress = input.replyTo || env.email.smtpUser;
      const info = await this.getTransporter().sendMail({
        from: env.email.smtpFrom,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html ?? wrapTextAsHtml(input.text),
        ...(replyAddress ? { replyTo: replyAddress } : {}),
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

export function wrapTextAsHtml(text: string): string {
  const blocks = text.trim().split(/\n{2,}/);
  const renderedBlocks = blocks
    .map((block) => {
      const lines = block
        .split('\n')
        .map((line) => line.trimEnd())
        .filter((line) => line.trim().length > 0);
      if (lines.length === 0) return '';

      const isKeyValueList =
        lines.length >= 2 &&
        lines.every((line) => /^[A-Za-z0-9 /&()-]{2,28}:\s+.+$/.test(line.trim()));

      if (isKeyValueList) {
        const rows = lines
          .map((line) => {
            const idx = line.indexOf(':');
            const label = escapeHtml(line.slice(0, idx).trim());
            const val = escapeHtml(line.slice(idx + 1).trim());
            return `<tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#475569;width:36%;vertical-align:top;">${label}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;vertical-align:top;">${val}</td></tr>`;
          })
          .join('');
        return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:14px 0;border:1px solid #e2e8f0;border-radius:8px;border-collapse:collapse;background:#f8fafc;">${rows}</table>`;
      }

      const htmlLines = lines.map((line) => escapeHtml(line)).join('<br />');
      return `<p style="margin:0 0 12px;font-size:14px;line-height:1.65;color:#1e293b;">${htmlLines}</p>`;
    })
    .filter(Boolean)
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px 12px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #dbe4f0;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background-color:#0b1f3a;background-image:linear-gradient(135deg,#0b1f3a 0%,#1d4ed8 100%);padding:20px 24px;color:#ffffff;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#bfdbfe;">Universal AI University</div>
        <div style="margin-top:4px;font-size:18px;font-weight:700;color:#ffffff;">ConnectX Placement Cell</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        ${renderedBlocks}
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:11px;line-height:1.5;color:#64748b;">
        This is an automated placement communication from ConnectX Placement Portal &bull; Universal AI University (Contact: AICONNECTX@universalai.in). Please check your Student Portal for live schedule and round status updates.
      </td>
    </tr>
  </table>
</body>
</html>`;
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
