import { Router } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../config/supabase.js';
import { recordAuditLog, requireAuth, requirePermission } from '../middleware/auth.middleware.js';
import { validateUuidParam } from '../middleware/validateUuid.js';
import {
  getActiveEmailProvider,
  getEmailTransportStatus,
  sendEmail,
  verifyEmailConnection,
} from '../services/emailTransport.js';
import {
  dispatchDailyDigestEmails,
  dispatchLifecycleEmail,
  executeCampaignBroadcast,
} from '../services/notificationService.js';
import {
  getSystemSetting,
  setSystemSetting,
  type EmailPreferencesConfig,
} from '../services/systemSettingsService.js';
import { badRequest, notFound } from '../utils/errors.js';
import { mapEmailCampaign, mapEmailLog, mapEmailRule, mapEmailTemplate } from '../utils/mappers.js';
import { asyncHandler, sendCreated, sendSuccess } from '../utils/response.js';

export const emailsRouter = Router();

emailsRouter.get(
  '/status',
  requireAuth,
  requirePermission('emails:read'),
  asyncHandler(async (_req, res) => {
    return sendSuccess(res, getEmailTransportStatus());
  })
);

emailsRouter.post(
  '/verify',
  requireAuth,
  requirePermission('emails:send'),
  asyncHandler(async (_req, res) => {
    const result = await verifyEmailConnection();
    return sendSuccess(res, result, result.message);
  })
);

emailsRouter.post(
  '/test',
  requireAuth,
  requirePermission('emails:send'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      to: z.string().email().optional(),
    });
    const parsed = Schema.safeParse(req.body ?? {});
    if (!parsed.success) throw badRequest('Valid recipient email address is required');
    const target = parsed.data.to || req.user!.email;
    const result = await sendEmail({
      to: target,
      subject: 'ConnectX Email Automation Test',
      text: `Hello,\n\nThis is a live test email from ConnectX Placement Portal using ${getActiveEmailProvider().toUpperCase()} transport.\n\nConnectX Placement Cell`,
    });
    return sendSuccess(
      res,
      result,
      result.success
        ? `Test email dispatched via ${result.provider} (${result.messageId ?? 'ok'})`
        : result.error || 'Test email delivery failed'
    );
  })
);

emailsRouter.get(
  '/preferences',
  requireAuth,
  requirePermission('emails:read'),
  asyncHandler(async (_req, res) => {
    const prefs = await getSystemSetting<EmailPreferencesConfig>('email_preferences');
    return sendSuccess(res, prefs);
  })
);

emailsRouter.put(
  '/preferences',
  requireAuth,
  requirePermission('emails:send'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      deliveryMode: z.enum(['immediate', 'hybrid', 'daily_digest']),
      digestHour: z.coerce.number().int().min(0).max(23).default(18),
      digestEnabled: z.boolean().default(true),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid email delivery preferences');

    const saved = await setSystemSetting('email_preferences', parsed.data, req.user!.userId);
    await recordAuditLog(req.user, 'EMAIL_PREFERENCES_UPDATED', 'system_settings:email_preferences', parsed.data);
    return sendSuccess(res, saved, 'Email delivery preferences updated');
  })
);

emailsRouter.post(
  '/dispatch-digest',
  requireAuth,
  requirePermission('emails:send'),
  asyncHandler(async (req, res) => {
    const summary = await dispatchDailyDigestEmails();
    await recordAuditLog(req.user, 'EMAIL_DAILY_DIGEST_DISPATCHED', 'email_logs:digest', summary);
    return sendSuccess(
      res,
      summary,
      `Dispatched ${summary.studentsEmailed} digest email(s) bundling ${summary.itemsBundled} update(s)`
    );
  })
);

emailsRouter.get(
  '/templates',
  requireAuth,
  requirePermission('emails:read'),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('email_templates')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error) throw badRequest(error.message);
    return sendSuccess(res, (data ?? []).map(mapEmailTemplate));
  })
);

emailsRouter.post(
  '/templates',
  requireAuth,
  requirePermission('emails:send'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      name: z.string().min(2),
      subject: z.string().min(2),
      category: z.string().min(2),
      triggerEvent: z.string().optional(),
      bodyTemplate: z.string().min(2),
      bodyPreview: z.string().optional(),
      variables: z.array(z.string()).default([]),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid email template payload');

    const t = parsed.data;
    const normalizedTrigger = t.triggerEvent?.trim() ? t.triggerEvent.trim() : null;
    const { data, error } = await supabaseAdmin
      .from('email_templates')
      .insert({
        name: t.name.trim(),
        subject: t.subject.trim(),
        category: t.category,
        trigger_event: normalizedTrigger,
        body_template: t.bodyTemplate,
        body_preview: t.bodyPreview ?? t.bodyTemplate.slice(0, 120),
        variables: t.variables,
      })
      .select('*')
      .single();

    if (error || !data) throw badRequest(error?.message || 'Failed to create template');
    await recordAuditLog(req.user, 'EMAIL_TEMPLATE_CREATED', `template:${data.name}`);
    return sendCreated(res, mapEmailTemplate(data));
  })
);

emailsRouter.patch(
  '/templates/:id',
  requireAuth,
  requirePermission('emails:send'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      name: z.string().min(2).optional(),
      subject: z.string().min(2).optional(),
      category: z.string().min(2).optional(),
      bodyTemplate: z.string().min(2).optional(),
      bodyPreview: z.string().optional(),
      variables: z.array(z.string()).optional(),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid template update payload');

    const p = parsed.data;
    const patch: Record<string, unknown> = {};
    if (p.name !== undefined) patch.name = p.name.trim();
    if (p.subject !== undefined) patch.subject = p.subject.trim();
    if (p.category !== undefined) patch.category = p.category;
    if (p.bodyTemplate !== undefined) patch.body_template = p.bodyTemplate;
    if (p.bodyPreview !== undefined) patch.body_preview = p.bodyPreview;
    if (p.variables !== undefined) patch.variables = p.variables;

    if (Object.keys(patch).length === 0) {
      throw badRequest('At least one template field must be provided');
    }

    const { data, error } = await supabaseAdmin
      .from('email_templates')
      .update(patch)
      .eq('id', String(req.params.id))
      .select('*')
      .maybeSingle();

    if (error || !data) throw notFound('Email template not found');
    return sendSuccess(res, mapEmailTemplate(data));
  })
);

emailsRouter.delete(
  '/templates/:id',
  requireAuth,
  requirePermission('emails:send'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { error } = await supabaseAdmin.from('email_templates').delete().eq('id', String(req.params.id));
    if (error) throw badRequest(error.message);
    return res.status(204).send();
  })
);

emailsRouter.get(
  '/rules',
  requireAuth,
  requirePermission('emails:read'),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('email_automation_rules')
      .select('*')
      .order('trigger_event');

    if (error) throw badRequest(error.message);
    return sendSuccess(res, (data ?? []).map(mapEmailRule));
  })
);

emailsRouter.patch(
  '/rules/:id',
  requireAuth,
  requirePermission('emails:send'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      enabled: z.boolean().optional(),
      requireApproval: z.boolean().optional(),
      templateId: z.string().uuid().nullable().optional(),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid rule update payload');

    const patch: Record<string, unknown> = {};
    if (parsed.data.enabled !== undefined) patch.enabled = parsed.data.enabled;
    if (parsed.data.requireApproval !== undefined) patch.require_approval = parsed.data.requireApproval;
    if (parsed.data.templateId !== undefined) patch.template_id = parsed.data.templateId;

    if (Object.keys(patch).length === 0) {
      throw badRequest('At least one rule update field is required');
    }

    const { data, error } = await supabaseAdmin
      .from('email_automation_rules')
      .update(patch)
      .eq('id', String(req.params.id))
      .select('*')
      .maybeSingle();

    if (error || !data) throw notFound('Email automation rule not found');
    await recordAuditLog(req.user, 'EMAIL_RULE_UPDATED', `rule:${data.trigger_event}`);
    return sendSuccess(res, mapEmailRule(data));
  })
);

emailsRouter.get(
  '/logs',
  requireAuth,
  requirePermission('emails:read'),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('email_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) throw badRequest(error.message);
    return sendSuccess(res, (data ?? []).map(mapEmailLog));
  })
);

async function deliverLoggedEmailAndPersist(
  log: Record<string, any>,
  actorId: string,
  setApprovedMeta: boolean
) {
  const result = await sendEmail({
    to: log.recipient_email,
    subject: log.subject,
    text: log.body_rendered,
  });

  const patch: Record<string, unknown> = {
    status: result.success ? 'sent' : 'failed',
    provider_message_id: result.messageId ?? null,
    error_message: result.error ?? null,
    sent_at: result.success ? new Date().toISOString() : null,
  };
  if (setApprovedMeta) {
    patch.approved_by = actorId;
    patch.approved_at = new Date().toISOString();
  }

  const { data: updated, error } = await supabaseAdmin
    .from('email_logs')
    .update(patch)
    .eq('id', log.id)
    .select('*')
    .single();

  if (error || !updated) throw badRequest(error?.message || 'Email delivery update failed');
  return updated;
}

emailsRouter.patch(
  '/logs/:id/approve',
  requireAuth,
  requirePermission('emails:send'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: log } = await supabaseAdmin
      .from('email_logs')
      .select('*')
      .eq('id', String(req.params.id))
      .maybeSingle();

    if (!log) throw notFound('Email log entry not found');
    if (log.status !== 'queued') {
      throw badRequest(`Only queued emails can be approved (current status: ${log.status})`, 'INVALID_LOG_STATUS');
    }

    const updated = await deliverLoggedEmailAndPersist(log, req.user!.userId, true);
    await recordAuditLog(req.user, 'EMAIL_QUEUED_LOG_APPROVED', `email_log:${log.id}`);
    return sendSuccess(res, mapEmailLog(updated));
  })
);

emailsRouter.patch(
  '/logs/:id/retry',
  requireAuth,
  requirePermission('emails:send'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: log } = await supabaseAdmin
      .from('email_logs')
      .select('*')
      .eq('id', String(req.params.id))
      .maybeSingle();

    if (!log) throw notFound('Email log entry not found');
    if (log.status !== 'failed') {
      throw badRequest(`Only failed emails can be retried (current status: ${log.status})`, 'INVALID_LOG_STATUS');
    }

    const updated = await deliverLoggedEmailAndPersist(log, req.user!.userId, false);
    await recordAuditLog(req.user, 'EMAIL_FAILED_LOG_RETRIED', `email_log:${log.id}`);
    return sendSuccess(res, mapEmailLog(updated));
  })
);

emailsRouter.patch(
  '/logs/:id/reject',
  requireAuth,
  requirePermission('emails:send'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: log } = await supabaseAdmin
      .from('email_logs')
      .select('*')
      .eq('id', String(req.params.id))
      .maybeSingle();

    if (!log) throw notFound('Email log entry not found');
    if (log.status !== 'queued' && log.status !== 'digest_pending') {
      throw badRequest(`Only queued/pending emails can be dismissed (current status: ${log.status})`);
    }

    const { data: updated, error } = await supabaseAdmin
      .from('email_logs')
      .update({
        status: 'skipped_rule_disabled',
        error_message: 'Dismissed by placement cell administrator',
      })
      .eq('id', log.id)
      .select('*')
      .single();

    if (error || !updated) throw badRequest(error?.message || 'Dismiss update failed');
    await recordAuditLog(req.user, 'EMAIL_QUEUED_LOG_REJECTED', `email_log:${log.id}`);
    return sendSuccess(res, mapEmailLog(updated));
  })
);

emailsRouter.post(
  '/trigger',
  requireAuth,
  requirePermission('emails:send'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      triggerEvent: z.string().min(2),
      recipientEmail: z.string().email(),
      recipientName: z.string().min(1),
      companyName: z.string().min(1),
      driveTitle: z.string().min(1),
      roundName: z.string().optional(),
      variables: z.record(z.union([z.string(), z.number(), z.undefined()])).default({}),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid trigger payload');

    const logEntry = await dispatchLifecycleEmail(parsed.data);
    return sendCreated(res, logEntry, `Processed via ${getActiveEmailProvider()}`);
  })
);

emailsRouter.get(
  '/campaigns',
  requireAuth,
  requirePermission('emails:read'),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('email_campaigns')
      .select('*, email_templates(name), user_profiles(full_name)')
      .order('created_at', { ascending: false });

    if (error) throw badRequest(error.message);

    return sendSuccess(
      res,
      (data ?? []).map((row) =>
        mapEmailCampaign(row, row.email_templates?.name, row.user_profiles?.full_name)
      )
    );
  })
);

emailsRouter.post(
  '/campaigns',
  requireAuth,
  requirePermission('emails:send'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      name: z.string().min(2),
      templateId: z.string().optional(),
      templateName: z.string().optional(),
      customSubject: z.string().optional(),
      customBody: z.string().optional(),
      audienceLabel: z.string().min(1),
      batchFilter: z.string().optional(),
      driveId: z.string().uuid().optional(),
      recipientCount: z.coerce.number().int().min(0).optional(),
      scheduledAt: z.string().optional(),
      createdBy: z.string().optional(),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid campaign payload');

    const c = parsed.data;
    const isUuidTemplate =
      c.templateId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.templateId);

    const { data: template } = isUuidTemplate
      ? await supabaseAdmin.from('email_templates').select('*').eq('id', c.templateId).maybeSingle()
      : { data: null };

    const isScheduled = Boolean(c.scheduledAt);
    const { data: campaign, error } = await supabaseAdmin
      .from('email_campaigns')
      .insert({
        name: c.name.trim(),
        template_id: template?.id ?? null,
        template_name: template?.name ?? c.templateName ?? 'Custom Broadcast',
        audience_label: c.audienceLabel,
        batch_filter: c.batchFilter ?? null,
        drive_id: c.driveId ?? null,
        custom_subject: c.customSubject ?? null,
        custom_body: c.customBody ?? null,
        recipient_count: 0,
        delivered_count: 0,
        open_rate_percent: 0,
        status: isScheduled ? 'scheduled' : 'sending',
        scheduled_at: c.scheduledAt ?? null,
        sent_at: null,
        created_by: req.user!.userId,
      })
      .select('*')
      .single();

    if (error || !campaign) throw badRequest(error?.message || 'Failed to create campaign');

    if (!isScheduled) {
      await executeCampaignBroadcast(campaign, template);
    }

    const { data: finalRow } = await supabaseAdmin
      .from('email_campaigns')
      .select('*, email_templates(name), user_profiles(full_name)')
      .eq('id', campaign.id)
      .single();

    await recordAuditLog(req.user, 'EMAIL_CAMPAIGN_CREATED', `campaign:${campaign.name}`);
    return sendCreated(
      res,
      mapEmailCampaign(
        finalRow ?? campaign,
        finalRow?.email_templates?.name,
        finalRow?.user_profiles?.full_name ?? req.user!.fullName
      )
    );
  })
);

emailsRouter.delete(
  '/campaigns/:id',
  requireAuth,
  requirePermission('emails:send'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { error } = await supabaseAdmin.from('email_campaigns').delete().eq('id', String(req.params.id));
    if (error) throw badRequest(error.message);
    return res.status(204).send();
  })
);
