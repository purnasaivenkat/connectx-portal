import { env } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import { mapEmailLog } from '../utils/mappers.js';
import { sendEmail } from './emailTransport.js';
import { evaluateStudentEligibility } from './eligibilityService.js';
import { getSystemSetting, type EmailPreferencesConfig } from './systemSettingsService.js';

export interface LifecycleEmailPayload {
  triggerEvent: string;
  recipientEmail: string;
  recipientName: string;
  companyName: string;
  driveTitle: string;
  roundName?: string;
  driveId?: string;
  applicationId?: string;
  studentId?: string;
  campaignId?: string;
  forceImmediate?: boolean;
  variables: Record<string, string | number | undefined>;
}

const URGENT_IMMEDIATE_TRIGGERS = new Set([
  'new_opportunity',
  'selected',
  'offer_released',
  'interview_scheduled',
  'round_scheduled',
  'round_failed',
  'offer_accepted',
  'offer_declined',
]);

export function renderEmailTemplate(
  template: string,
  variables: Record<string, string | number | undefined>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== '' ? String(val) : '—';
  });
}

export function mapStageStatusToTrigger(stageStatus: string): string | null {
  switch (stageStatus) {
    case 'scheduled':
    case 'in_progress':
      return 'round_scheduled';
    case 'passed':
      return 'round_passed';
    case 'on_hold':
      return 'round_on_hold';
    case 'failed':
    case 'rejected':
      return 'round_failed';
    case 'selected':
      return 'selected';
    case 'offer_released':
      return 'offer_released';
    case 'offer_accepted':
      return 'offer_accepted';
    case 'offer_declined':
      return 'offer_declined';
    default:
      return null;
  }
}

async function insertEmailLogResilient(row: Record<string, unknown>) {
  const { data, error } = await supabaseAdmin.from('email_logs').insert(row).select('*').single();
  if (!error && data) return data;

  // Fallback if old email_logs_status_check doesn't allow 'digest_pending' yet
  if (row.status === 'digest_pending' && error) {
    const { data: fallback } = await supabaseAdmin
      .from('email_logs')
      .insert({
        ...row,
        status: 'queued',
        provider_message_id: 'digest_pending',
        error_message: 'Queued for combined Daily Digest email',
      })
      .select('*')
      .single();
    return fallback ?? null;
  }
  return null;
}

export async function dispatchLifecycleEmail(payload: LifecycleEmailPayload) {
  const [{ data: rule }, emailPrefs] = await Promise.all([
    supabaseAdmin
      .from('email_automation_rules')
      .select('*')
      .eq('trigger_event', payload.triggerEvent)
      .maybeSingle(),
    getSystemSetting<EmailPreferencesConfig>('email_preferences'),
  ]);

  let template: Record<string, any> | null = null;
  if (rule?.template_id) {
    const { data: tplById } = await supabaseAdmin
      .from('email_templates')
      .select('*')
      .eq('id', rule.template_id)
      .maybeSingle();
    template = tplById;
  }

  if (!template) {
    const { data: tplByTrigger } = await supabaseAdmin
      .from('email_templates')
      .select('*')
      .eq('trigger_event', payload.triggerEvent)
      .maybeSingle();
    template = tplByTrigger;
  }

  const subjectRaw =
    template?.subject ?? `${payload.companyName} — ${payload.driveTitle} (${payload.roundName ?? payload.triggerEvent})`;
  const bodyRaw =
    template?.body_template ??
    `Dear ${payload.recipientName},\n\nUpdate regarding ${payload.driveTitle} at ${payload.companyName}.\nStage: ${payload.roundName ?? 'Update'}\n\nRegards,\nConnectX Placement Cell`;

  const subject = renderEmailTemplate(subjectRaw, payload.variables);
  const bodyRendered = renderEmailTemplate(bodyRaw, payload.variables);

  // Create in-app student notification when studentId is known
  if (payload.studentId && (!rule || rule.enabled)) {
    await supabaseAdmin
      .from('student_notifications')
      .insert({
        student_id: payload.studentId,
        title: subject,
        message: bodyRendered.split('\n').slice(0, 3).join(' ').slice(0, 220),
        category:
          payload.triggerEvent.includes('offer') || payload.triggerEvent === 'selected'
            ? 'Offer'
            : 'Opportunity',
        drive_id: payload.driveId ?? null,
      })
      .then(() => undefined, () => undefined);
  }

  if (rule && !rule.enabled) {
    const inserted = await insertEmailLogResilient({
      trigger_event: payload.triggerEvent,
      template_id: template?.id ?? null,
      drive_id: payload.driveId ?? null,
      application_id: payload.applicationId ?? null,
      student_id: payload.studentId ?? null,
      campaign_id: payload.campaignId ?? null,
      recipient_email: payload.recipientEmail,
      recipient_name: payload.recipientName,
      company_name: payload.companyName,
      drive_title: payload.driveTitle,
      round_name: payload.roundName ?? null,
      subject,
      body_rendered: bodyRendered,
      status: 'skipped_rule_disabled',
    });
    return inserted ? mapEmailLog(inserted) : null;
  }

  if (rule && rule.require_approval) {
    const inserted = await insertEmailLogResilient({
      trigger_event: payload.triggerEvent,
      template_id: template?.id ?? null,
      drive_id: payload.driveId ?? null,
      application_id: payload.applicationId ?? null,
      student_id: payload.studentId ?? null,
      campaign_id: payload.campaignId ?? null,
      recipient_email: payload.recipientEmail,
      recipient_name: payload.recipientName,
      company_name: payload.companyName,
      drive_title: payload.driveTitle,
      round_name: payload.roundName ?? null,
      subject,
      body_rendered: bodyRendered,
      status: 'queued',
    });
    return inserted ? mapEmailLog(inserted) : null;
  }

  const mode = emailPrefs?.deliveryMode ?? 'hybrid';
  const shouldBatchToDigest =
    !payload.forceImmediate &&
    (mode === 'daily_digest' ||
      (mode === 'hybrid' && !URGENT_IMMEDIATE_TRIGGERS.has(payload.triggerEvent)));

  if (shouldBatchToDigest) {
    const inserted = await insertEmailLogResilient({
      trigger_event: payload.triggerEvent,
      template_id: template?.id ?? null,
      drive_id: payload.driveId ?? null,
      application_id: payload.applicationId ?? null,
      student_id: payload.studentId ?? null,
      campaign_id: payload.campaignId ?? null,
      recipient_email: payload.recipientEmail,
      recipient_name: payload.recipientName,
      company_name: payload.companyName,
      drive_title: payload.driveTitle,
      round_name: payload.roundName ?? null,
      subject,
      body_rendered: bodyRendered,
      status: 'digest_pending',
    });
    return inserted ? mapEmailLog(inserted) : null;
  }

  const sendResult = await sendEmail({
    to: payload.recipientEmail,
    subject,
    text: bodyRendered,
  });

  const inserted = await insertEmailLogResilient({
    trigger_event: payload.triggerEvent,
    template_id: template?.id ?? null,
    drive_id: payload.driveId ?? null,
    application_id: payload.applicationId ?? null,
    student_id: payload.studentId ?? null,
    campaign_id: payload.campaignId ?? null,
    recipient_email: payload.recipientEmail,
    recipient_name: payload.recipientName,
    company_name: payload.companyName,
    drive_title: payload.driveTitle,
    round_name: payload.roundName ?? null,
    subject,
    body_rendered: bodyRendered,
    status: sendResult.success ? 'sent' : 'failed',
    provider_message_id: sendResult.messageId ?? null,
    error_message: sendResult.error ?? null,
    sent_at: sendResult.success ? new Date().toISOString() : null,
  });

  return inserted ? mapEmailLog(inserted) : null;
}

let isDigestDispatchRunning = false;

/**
 * Bundles all pending Daily Digest email items per recipient into ONE combined email per day.
 */
export async function dispatchDailyDigestEmails(): Promise<{
  studentsEmailed: number;
  itemsBundled: number;
  failedCount: number;
}> {
  if (isDigestDispatchRunning) {
    return { studentsEmailed: 0, itemsBundled: 0, failedCount: 0 };
  }
  isDigestDispatchRunning = true;
  try {
    const { data: rows, error } = await supabaseAdmin
      .from('email_logs')
      .select('*')
      .or('status.eq.digest_pending,provider_message_id.eq.digest_pending')
      .order('created_at', { ascending: true });

    if (error || !rows || rows.length === 0) {
      return { studentsEmailed: 0, itemsBundled: 0, failedCount: 0 };
    }

    const grouped = new Map<string, Record<string, any>[]>();
    for (const r of rows) {
      const key = String(r.recipient_email).toLowerCase();
      const arr = grouped.get(key) ?? [];
      arr.push(r);
      grouped.set(key, arr);
    }

    let studentsEmailed = 0;
    let itemsBundled = 0;
    let failedCount = 0;

    for (const [recipientEmail, entries] of grouped.entries()) {
      const recipientName = entries[0]?.recipient_name || 'Student';
      const todayStr = new Date().toLocaleDateString('en-IN', {
        timeZone: env.appTimezone,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      const subject = `ConnectX Daily Placement Digest (${todayStr}) — ${entries.length} update${entries.length === 1 ? '' : 's'}`;
      const sections = entries.map(
        (item, idx) =>
          `${idx + 1}. ${item.subject}\n   Company: ${item.company_name} (${item.drive_title})\n   ${String(item.body_rendered).replace(/\n+/g, '\n   ')}`
      );

      const text = `Hello ${recipientName},\n\nHere is your consolidated ConnectX Placement Portal digest for ${todayStr}:\n\n${sections.join('\n\n----------------------------------------\n\n')}\n\nLog in to the ConnectX Student Portal for full action items.\nConnectX Placement Cell`;

      const result = await sendEmail({ to: recipientEmail, subject, text });
      const ids = entries.map((e) => e.id);

      if (result.success) {
        studentsEmailed += 1;
        itemsBundled += ids.length;
        await supabaseAdmin
          .from('email_logs')
          .update({
            status: 'sent',
            provider_message_id: result.messageId ?? `digest_${Date.now()}`,
            error_message: null,
            sent_at: new Date().toISOString(),
          })
          .in('id', ids);
      } else {
        failedCount += ids.length;
        await supabaseAdmin
          .from('email_logs')
          .update({
            status: 'failed',
            error_message: result.error ?? 'Digest dispatch failed',
          })
          .in('id', ids);
      }
    }

    return { studentsEmailed, itemsBundled, failedCount };
  } finally {
    isDigestDispatchRunning = false;
  }
}

export async function executeCampaignBroadcast(
  campaign: {
    id: string;
    name: string;
    drive_id?: string | null;
    batch_filter?: string | null;
    custom_subject?: string | null;
    custom_body?: string | null;
  },
  template: { id?: string; trigger_event?: string | null; subject?: string; body_template?: string } | null
): Promise<{ recipientCount: number; deliveredCount: number }> {
  const recipients: Array<{ email: string; name: string; rollNumber: string; studentId: string }> = [];
  if (campaign.drive_id) {
    const { data: apps } = await supabaseAdmin
      .from('applications')
      .select('student_id, students(roll_number, verification_status, user_profiles!students_user_id_fkey(email, full_name, is_active))')
      .eq('drive_id', campaign.drive_id);
    for (const a of apps ?? []) {
      const stu: any = a.students;
      if (stu?.user_profiles?.email && stu?.user_profiles?.is_active !== false) {
        recipients.push({
          email: stu.user_profiles.email,
          name: stu.user_profiles.full_name,
          rollNumber: stu.roll_number,
          studentId: a.student_id,
        });
      }
    }
  } else {
    let query = supabaseAdmin
      .from('students')
      .select('id, roll_number, batch, verification_status, user_profiles!students_user_id_fkey(email, full_name, is_active)')
      .eq('verification_status', 'verified');
    if (campaign.batch_filter && campaign.batch_filter !== 'ALL') {
      query = query.eq('batch', campaign.batch_filter);
    }
    const { data: stus } = await query;
    for (const s of stus ?? []) {
      const up: any = s.user_profiles;
      if (up?.email && up?.is_active !== false) {
        recipients.push({
          email: up.email,
          name: up.full_name,
          rollNumber: s.roll_number,
          studentId: s.id,
        });
      }
    }
  }

  const subjTemplate = template?.subject ?? campaign.custom_subject ?? campaign.name;
  const bodyTemplate =
    template?.body_template ?? campaign.custom_body ?? `Hello {{student_name}},\n\n${campaign.name}`;
  let delivered = 0;

  for (const r of recipients) {
    const vars = {
      student_name: r.name,
      roll_number: r.rollNumber,
      company_name: 'ConnectX Placement Cell',
      drive_title: campaign.name,
      role_name: 'Campus Placement Update',
      drive_type: 'Campus Announcement',
      ctc_display: 'See Portal',
      deadline: 'See Portal',
      round_name: 'General Broadcast',
    };
    const subject = renderEmailTemplate(subjTemplate, vars);
    const body = renderEmailTemplate(bodyTemplate, vars);
    const resSend = await sendEmail({ to: r.email, subject, text: body });
    if (resSend.success) delivered += 1;

    await insertEmailLogResilient({
      trigger_event: template?.trigger_event ?? 'campaign_broadcast',
      template_id: template?.id ?? null,
      drive_id: campaign.drive_id ?? null,
      student_id: r.studentId,
      campaign_id: campaign.id,
      recipient_email: r.email,
      recipient_name: r.name,
      company_name: 'Placement Cell Broadcast',
      drive_title: campaign.name,
      subject,
      body_rendered: body,
      status: resSend.success ? 'sent' : 'failed',
      provider_message_id: resSend.messageId ?? null,
      error_message: resSend.error ?? null,
      sent_at: resSend.success ? new Date().toISOString() : null,
    });
  }

  await supabaseAdmin
    .from('email_campaigns')
    .update({
      status: recipients.length > 0 && delivered === 0 ? 'failed' : 'sent',
      recipient_count: recipients.length,
      delivered_count: delivered,
      sent_at: new Date().toISOString(),
    })
    .eq('id', campaign.id);

  return { recipientCount: recipients.length, deliveredCount: delivered };
}

export async function dispatchDueScheduledCampaigns(): Promise<number> {
  const nowIso = new Date().toISOString();
  const { data: due } = await supabaseAdmin
    .from('email_campaigns')
    .select('*')
    .eq('status', 'scheduled')
    .lte('scheduled_at', nowIso);

  if (!due || due.length === 0) return 0;

  let dispatched = 0;
  for (const camp of due) {
    // Claim row atomically before sending
    const { data: claimed } = await supabaseAdmin
      .from('email_campaigns')
      .update({ status: 'sending' })
      .eq('id', camp.id)
      .eq('status', 'scheduled')
      .select('*')
      .maybeSingle();
    if (!claimed) continue;

    const { data: tpl } = claimed.template_id
      ? await supabaseAdmin.from('email_templates').select('*').eq('id', claimed.template_id).maybeSingle()
      : { data: null };

    await executeCampaignBroadcast(claimed, tpl);
    dispatched += 1;
  }
  return dispatched;
}

/**
 * Alerts all eligible students when a placement/internship slot becomes 'open'.
 */
export async function notifyEligibleStudentsOfNewDrive(driveId: string): Promise<number> {
  const { data: drive } = await supabaseAdmin
    .from('placement_drives')
    .select('*, companies(name)')
    .eq('id', driveId)
    .maybeSingle();

  if (!drive || drive.status !== 'open') return 0;

  const [{ data: students }, { data: existingLogs }] = await Promise.all([
    supabaseAdmin.from('students').select('*, user_profiles!students_user_id_fkey(*)'),
    supabaseAdmin
      .from('email_logs')
      .select('student_id')
      .eq('drive_id', drive.id)
      .eq('trigger_event', 'new_opportunity'),
  ]);

  const alreadyNotified = new Set((existingLogs ?? []).map((l) => l.student_id).filter(Boolean));
  let notifiedCount = 0;

  for (const stu of students ?? []) {
    if (alreadyNotified.has(stu.id)) continue;
    if (stu.verification_status !== 'verified' || stu.user_profiles?.is_active === false) continue;
    const check = evaluateStudentEligibility(stu, drive);
    if (!check.eligible) continue;

    const email = stu.user_profiles?.email;
    const fullName = stu.user_profiles?.full_name ?? 'Student';
    if (!email) continue;

    await dispatchLifecycleEmail({
      triggerEvent: 'new_opportunity',
      recipientEmail: email,
      recipientName: fullName,
      companyName: drive.companies?.name ?? 'Partner Recruiter',
      driveTitle: drive.title,
      driveId: drive.id,
      studentId: stu.id,
      variables: {
        student_name: fullName,
        company_name: drive.companies?.name ?? 'Partner Recruiter',
        drive_title: drive.title,
        role_name: drive.role_name,
        drive_type: drive.drive_type === 'internship' ? 'Internship' : drive.drive_type === 'ppo_internship' ? 'PPO + Internship' : 'Full-Time',
        ctc_display: drive.stipend_display || drive.ctc_display,
        deadline: drive.application_deadline,
      },
    });
    notifiedCount += 1;
  }

  return notifiedCount;
}
