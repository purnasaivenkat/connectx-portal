import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  EmailAutomationRule,
  EmailCampaign,
  EmailLogEntry,
  EmailLogStatus,
  EmailTemplate,
  EmailTransportStatus,
  EmailTriggerEvent,
  PlacementDrive,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useNotificationCenter } from '@/context/NotificationCenterContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import { drivesService, emailsService } from '@/services/api';
import { formatDateTime } from '@/utils/formatters';
import {
  EMAIL_TEMPLATE_VARIABLES,
  EMAIL_TRIGGER_META,
  getLogStatusMeta,
  getTriggerMeta,
  renderEmailTemplate,
  SAMPLE_EMAIL_VARIABLES,
} from '@/utils/emailAutomation';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmModal,
  EmptyState,
  Modal,
  PageHeader,
  PaginationBar,
  StatCard,
} from '@/components/ui';

type ActiveTab = 'rules' | 'logs' | 'templates' | 'campaigns';
const PAGE_SIZE = 25;

export function EmailAutomationPage() {
  const { user, can } = useAuth();
  const { batches } = useSystemConfig();
  const { notify: pushNotification } = useNotificationCenter();
  const [activeTab, setActiveTab] = useState<ActiveTab>('rules');
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [rules, setRules] = useState<EmailAutomationRule[]>([]);
  const [logs, setLogs] = useState<EmailLogEntry[]>([]);
  const [campaigns, setCampaigns] = useState<EmailCampaign[]>([]);
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [transportStatus, setTransportStatus] = useState<EmailTransportStatus | null>(null);
  const [checkingTransport, setCheckingTransport] = useState(false);

  const [logEventFilter, setLogEventFilter] = useState<EmailTriggerEvent | 'ALL'>('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<EmailLogStatus | 'ALL'>('ALL');
  const [logsPage, setLogsPage] = useState(1);
  const [campaignsPage, setCampaignsPage] = useState(1);

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTemplateTarget, setDeleteTemplateTarget] = useState<EmailTemplate | null>(null);
  const [deleteCampaignTarget, setDeleteCampaignTarget] = useState<EmailCampaign | null>(null);

  const [composeOpen, setComposeOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [previewPayload, setPreviewPayload] = useState<{
    title: string;
    subject: string;
    body: string;
    meta?: string;
  } | null>(null);

  const [form, setForm] = useState({
    name: '',
    templateId: '',
    customSubject: '',
    customBody:
      'Dear {{student_name}},\n\nPlease review the latest placement cell announcement in your ConnectX Student Portal.\n\nRegards,\nConnectX Placement Cell',
    audienceType: 'all' as 'all' | 'batch' | 'drive',
    batchFilter: '',
    driveId: '',
    scheduleMode: 'now' as 'now' | 'later',
    scheduledAt: new Date(Date.now() + 86400_000).toISOString().slice(0, 16),
  });

  const [tplForm, setTplForm] = useState({
    name: '',
    subject: '',
    category: 'round_update' as EmailTemplate['category'],
    triggerEvent: '' as EmailTriggerEvent | '',
    bodyTemplate:
      'Dear {{student_name}},\n\nUpdate for {{company_name}} ({{drive_title}}) — {{round_name}}.\n\nBest regards,\nConnectX Placement Cell',
    variablesText: 'student_name, company_name, drive_title, round_name',
  });

  const [preferences, setPreferences] = useState<{
    deliveryMode: 'immediate' | 'hybrid' | 'daily_digest';
    digestHour: number;
    digestEnabled: boolean;
  }>({ deliveryMode: 'hybrid', digestHour: 18, digestEnabled: true });
  const [digestBanner, setDigestBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!digestBanner) return;
    pushNotification({ title: 'Email Automation', message: digestBanner, module: 'Emails', variant: 'info' });
    const t = window.setTimeout(() => setDigestBanner(null), 3000);
    return () => window.clearTimeout(t);
  }, [digestBanner, pushNotification]);

  useEffect(() => {
    if (!error) return;
    pushNotification({ title: 'Email Automation Error', message: error, module: 'Emails', variant: 'error' });
    const t = window.setTimeout(() => setError(null), 3000);
    return () => window.clearTimeout(t);
  }, [error, pushNotification]);

  const loadAll = async () => {
    try {
      setError(null);
      const [tpls, rls, lgs, cmps, prefs, status, drvList] = await Promise.all([
        emailsService.listTemplates(),
        emailsService.listRules(),
        emailsService.listLogs(),
        emailsService.listCampaigns(),
        emailsService.getPreferences().catch(() => ({
          deliveryMode: 'hybrid' as const,
          digestHour: 18,
          digestEnabled: true,
        })),
        emailsService.getStatus().catch(() => null),
        drivesService.list().catch(() => []),
      ]);
      setTemplates(tpls);
      setRules(rls);
      setLogs(lgs);
      setCampaigns(cmps);
      setPreferences(prefs);
      if (status) setTransportStatus(status);
      setDrives(drvList);
      setForm((f) => ({
        ...f,
        templateId: f.templateId || tpls[0]?.id || '',
        batchFilter: f.batchFilter || batches[0] || '',
        driveId: f.driveId || drvList[0]?.id || '',
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load email automation state');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleToggleRule = async (rule: EmailAutomationRule) => {
    try {
      setError(null);
      const updated = await emailsService.updateRule(rule.id, { enabled: !rule.enabled });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle automation rule');
    }
  };

  const handleToggleApproval = async (rule: EmailAutomationRule) => {
    try {
      setError(null);
      const updated = await emailsService.updateRule(rule.id, {
        requireApproval: !rule.requireApproval,
      });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update approval guard');
    }
  };

  const handleRuleTemplateChange = async (rule: EmailAutomationRule, templateId: string) => {
    try {
      setError(null);
      const updated = await emailsService.updateRule(rule.id, { templateId });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to bind template');
    }
  };

  const handleApproveLog = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      setError(null);
      const updated = await emailsService.approveQueuedLog(id);
      setLogs((prev) => prev.map((l) => (l.id === id ? updated : l)));
      setDigestBanner(`Approved and processed email for ${updated.recipientEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve queued email');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectLog = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      setError(null);
      const updated = await emailsService.rejectQueuedLog(id);
      setLogs((prev) => prev.map((l) => (l.id === id ? updated : l)));
      setDigestBanner(`Dismissed queued email for ${updated.recipientEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to dismiss queued email');
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryLog = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      setError(null);
      const updated = await emailsService.retryLog(id);
      setLogs((prev) => prev.map((l) => (l.id === id ? updated : l)));
      setDigestBanner(
        updated.status === 'sent'
          ? `Retry succeeded for ${updated.recipientEmail}.`
          : `Retry failed for ${updated.recipientEmail}: ${updated.errorMessage ?? 'Check SMTP/Resend settings'}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry email delivery');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyConnection = async () => {
    setCheckingTransport(true);
    setError(null);
    try {
      const res = await emailsService.verifyConnection();
      if (res.ok) {
        setDigestBanner(res.message);
      } else {
        setError(res.message);
      }
      const status = await emailsService.getStatus().catch(() => null);
      if (status) setTransportStatus(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection verification failed');
    } finally {
      setCheckingTransport(false);
    }
  };

  const handleSendTestEmail = async () => {
    setCheckingTransport(true);
    setError(null);
    try {
      const res = await emailsService.sendTestEmail(user?.email);
      if (res.success) {
        setDigestBanner(
          `Test email dispatched to ${user?.email ?? 'admin'} via ${res.provider.toUpperCase()} (${res.messageId ?? 'ok'}).`
        );
      } else {
        setError(res.error || 'Test email delivery failed');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send test email');
    } finally {
      setCheckingTransport(false);
    }
  };

  const handleLaunch = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const selectedDrive = drives.find((d) => d.id === form.driveId);
      const audienceLabel =
        form.audienceType === 'batch'
          ? `Batch: ${form.batchFilter || batches[0] || 'Selected Cohort'}`
          : form.audienceType === 'drive'
          ? `Drive Applicants: ${selectedDrive?.title ?? 'Selected Drive'}`
          : 'All Registered Students';

      const created = await emailsService.sendCampaign({
        name: form.name.trim(),
        templateId: form.templateId || undefined,
        templateName: !form.templateId && form.customSubject ? form.customSubject.trim() : undefined,
        customSubject: !form.templateId ? form.customSubject.trim() || form.name.trim() : undefined,
        customBody: !form.templateId ? form.customBody.trim() : undefined,
        audienceLabel,
        batchFilter: form.audienceType === 'batch' ? form.batchFilter || batches[0] : undefined,
        driveId: form.audienceType === 'drive' ? form.driveId || undefined : undefined,
        scheduledAt: form.scheduleMode === 'later' ? new Date(form.scheduledAt).toISOString() : undefined,
        createdBy: user?.fullName ?? 'Admin',
      });
      setCampaigns((prev) => [created, ...prev]);
      setComposeOpen(false);
      setForm((prev) => ({ ...prev, name: '', customSubject: '' }));
      await loadAll();
      setDigestBanner(`Campaign "${created.name}" recorded (${created.recipientCount} recipient(s)).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to launch campaign');
    } finally {
      setSaving(false);
    }
  };

  const openCreateTemplateModal = () => {
    setEditingTemplateId(null);
    setTplForm({
      name: '',
      subject: '',
      category: 'round_update',
      triggerEvent: '',
      bodyTemplate:
        'Dear {{student_name}},\n\nUpdate for {{company_name}} ({{drive_title}}) — {{round_name}}.\n\nBest regards,\nConnectX Placement Cell',
      variablesText: 'student_name, company_name, drive_title, round_name',
    });
    setTemplateOpen(true);
  };

  const openEditTemplateModal = (tpl: EmailTemplate) => {
    setEditingTemplateId(tpl.id);
    setTplForm({
      name: tpl.name,
      subject: tpl.subject,
      category: tpl.category,
      triggerEvent: tpl.triggerEvent ?? '',
      bodyTemplate: tpl.bodyTemplate,
      variablesText: tpl.variables.join(', '),
    });
    setTemplateOpen(true);
  };

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: tplForm.name.trim(),
        subject: tplForm.subject.trim(),
        category: tplForm.category,
        triggerEvent: tplForm.triggerEvent || undefined,
        bodyTemplate: tplForm.bodyTemplate.trim(),
        bodyPreview: tplForm.bodyTemplate.trim().split('\n')[0] || tplForm.subject.trim(),
        variables: tplForm.variablesText
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean),
      };

      if (editingTemplateId) {
        const updated = await emailsService.updateTemplate(editingTemplateId, payload);
        setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        setDigestBanner(`Updated template "${updated.name}".`);
      } else {
        const created = await emailsService.createTemplate(payload);
        setTemplates((prev) => [created, ...prev]);
        setForm((prev) => ({ ...prev, templateId: created.id }));
        setDigestBanner(`Created template "${created.name}".`);
      }

      setTemplateOpen(false);
      setEditingTemplateId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save email template');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async (tpl: EmailTemplate) => {
    if (saving) return;
    setSaving(true);
    try {
      setError(null);
      await emailsService.deleteTemplate(tpl.id);
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      setDigestBanner(`Deleted template "${tpl.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete email template');
    } finally {
      setSaving(false);
      setDeleteTemplateTarget(null);
    }
  };

  const handleDeleteCampaign = async (cmp: EmailCampaign) => {
    if (saving) return;
    setSaving(true);
    try {
      setError(null);
      await emailsService.deleteCampaign(cmp.id);
      setCampaigns((prev) => prev.filter((c) => c.id !== cmp.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete campaign');
    } finally {
      setSaving(false);
      setDeleteCampaignTarget(null);
    }
  };

  const filteredLogs = useMemo(
    () =>
      logs.filter((l) => {
        const matchEvent = logEventFilter === 'ALL' || l.triggerEvent === logEventFilter;
        const matchStatus = logStatusFilter === 'ALL' || l.status === logStatusFilter;
        return matchEvent && matchStatus;
      }),
    [logs, logEventFilter, logStatusFilter]
  );

  useEffect(() => {
    setLogsPage(1);
  }, [logEventFilter, logStatusFilter]);

  const paginatedLogs = filteredLogs.slice((logsPage - 1) * PAGE_SIZE, logsPage * PAGE_SIZE);
  const paginatedCampaigns = campaigns.slice((campaignsPage - 1) * PAGE_SIZE, campaignsPage * PAGE_SIZE);

  const enabledRulesCount = rules.filter((r) => r.enabled).length;
  const sentLogsCount = logs.filter((l) => l.status === 'sent').length;
  const queuedLogsCount = logs.filter((l) => l.status === 'queued').length;

  const insertVariableIntoTemplate = (variableName: string) => {
    const token = `{{${variableName}}}`;
    setTplForm((prev) => ({
      ...prev,
      bodyTemplate: `${prev.bodyTemplate}${prev.bodyTemplate.endsWith(' ') ? '' : ' '}${token}`,
      variablesText: prev.variablesText.includes(variableName)
        ? prev.variablesText
        : prev.variablesText
        ? `${prev.variablesText}, ${variableName}`
        : variableName,
    }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Automation & Daily Digest"
        description="Automated student emails for new opportunities, shortlists, rejections, interviews, and offers — immediate or consolidated daily digest."
        actions={
          can('emails:send') && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    const summary = await emailsService.dispatchDigest();
                    setDigestBanner(
                      `Dispatched ${summary.studentsEmailed} Daily Digest email(s) bundling ${summary.itemsBundled} update(s).`
                    );
                    await loadAll();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Daily digest dispatch failed');
                  }
                }}
              >
                <Send className="h-4 w-4" />
                Dispatch Daily Digest Now
              </Button>
              <Button variant="outline" size="sm" onClick={openCreateTemplateModal}>
                <Plus className="h-4 w-4" />
                Create Template
              </Button>
              <Button size="sm" onClick={() => setComposeOpen(true)}>
                <Plus className="h-4 w-4" />
                New Email Campaign
              </Button>
            </>
          )
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {digestBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-uai-navy">
          <CheckCircle2 className="h-4 w-4 text-uai-royal" />
          {digestBanner}
        </div>
      )}

      {/* Live Transport Status & Connection Check */}
      {transportStatus && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-uai-royal-tint text-uai-royal">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-uai-navy">
                    Active Transport:{' '}
                    {transportStatus.provider === 'smtp'
                      ? 'Microsoft 365 / Institutional SMTP'
                      : transportStatus.provider === 'resend'
                      ? 'Resend Email API'
                      : 'Console Log Mode (No Outbound Dispatch)'}
                  </p>
                  <Badge variant={transportStatus.configured ? 'success' : 'warning'}>
                    {transportStatus.configured ? 'Configured' : 'Credentials Pending'}
                  </Badge>
                </div>
                <p className="mt-0.5 text-slate-500">
                  From: <span className="font-medium text-slate-700">{transportStatus.fromAddress}</span>
                  {transportStatus.provider === 'smtp' &&
                    ` • Host: ${transportStatus.smtpHost}:${transportStatus.smtpPort}`}
                </p>
              </div>
            </div>
            {can('emails:send') && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={checkingTransport}
                  onClick={() => void handleVerifyConnection()}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingTransport ? 'animate-spin' : ''}`} />
                  Verify Connection
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={checkingTransport}
                  onClick={() => void handleSendTestEmail()}
                >
                  <Send className="h-3.5 w-3.5" />
                  Send Test Email
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Daily Digest vs Immediate Mode Selector */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 text-xs lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="font-bold text-uai-navy">Email Delivery Strategy &amp; Daily Digest Schedule</p>
            <p className="text-slate-500">
              Combine routine student notifications into one Daily Digest email per day, or dispatch every lifecycle event immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['hybrid', 'Hybrid (Urgent Immediate + Daily Digest)'],
                ['daily_digest', 'Daily Digest Only (1 Mail / Day)'],
                ['immediate', 'Immediate (Every Event)'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                disabled={!can('emails:send')}
                onClick={async () => {
                  try {
                    const updated = await emailsService.updatePreferences({
                      ...preferences,
                      deliveryMode: mode,
                    });
                    setPreferences(updated);
                    setDigestBanner(`Switched delivery mode to: ${label}`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Failed to update delivery mode');
                  }
                }}
                className={`rounded-full border px-3 py-1.5 font-semibold transition cursor-pointer ${
                  preferences.deliveryMode === mode
                    ? 'border-uai-navy bg-uai-navy text-white'
                    : 'border-uai-border bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-700">
          <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
            <input
              type="checkbox"
              disabled={!can('emails:send')}
              checked={preferences.digestEnabled}
              onChange={async (e) => {
                try {
                  const updated = await emailsService.updatePreferences({
                    ...preferences,
                    digestEnabled: e.target.checked,
                  });
                  setPreferences(updated);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to update digest toggle');
                }
              }}
            />
            Automatic Daily Digest Enabled
          </label>
          <label className="inline-flex items-center gap-2">
            <span className="font-medium text-slate-600">Scheduled Hour (IST):</span>
            <select
              disabled={!can('emails:send')}
              value={preferences.digestHour}
              onChange={async (e) => {
                try {
                  const updated = await emailsService.updatePreferences({
                    ...preferences,
                    digestHour: Number(e.target.value),
                  });
                  setPreferences(updated);
                  setDigestBanner(`Daily digest scheduled for ${String(updated.digestHour).padStart(2, '0')}:00 IST.`);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to update digest hour');
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {`${String(h).padStart(2, '0')}:00`}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      {/* Automation KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Trigger Rules"
          value={`${enabledRulesCount} / ${rules.length}`}
          hint="Event-driven lifecycle emails"
          icon={<Zap className="h-5 w-5" />}
          accentClass="bg-uai-green-tint text-uai-green-dark"
        />
        <StatCard
          label="Automated Emails Sent"
          value={sentLogsCount}
          hint={`Dispatched via ${transportStatus?.provider?.toUpperCase() ?? 'Email Service'}`}
          icon={<Send className="h-5 w-5" />}
          accentClass="bg-uai-royal-tint text-uai-royal"
        />
        <StatCard
          label="Awaiting Approval"
          value={queuedLogsCount}
          hint="Queued by approval guard"
          icon={<Clock className="h-5 w-5" />}
          accentClass="bg-amber-50 text-amber-700"
        />
        <StatCard
          label="Manual Campaigns"
          value={campaigns.length}
          hint={`${templates.length} templates configured`}
          icon={<Mail className="h-5 w-5" />}
          accentClass="bg-uai-navy/10 text-uai-navy"
        />
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-uai-border pb-3">
        {(
          [
            ['rules', `Automation Rules (${rules.length})`, Sliders],
            ['logs', `Delivery Activity Log (${logs.length})`, Activity],
            ['templates', `Templates (${templates.length})`, Sparkles],
            ['campaigns', `Manual Campaigns (${campaigns.length})`, Users],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              activeTab === key
                ? 'border-uai-royal bg-uai-royal text-white shadow-xs'
                : 'border-uai-border bg-white text-uai-navy hover:bg-uai-royal-tint/50'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* ====================================================================
          TAB 1: EVENT-DRIVEN AUTOMATION RULES
         ==================================================================== */}
      {activeTab === 'rules' && (
        <Card className="overflow-hidden">
          <CardHeader
            title="Selection & Recruitment Lifecycle Triggers"
            subtitle="Configure which email template fires automatically at each application and round milestone."
          />
          <div className="divide-y divide-slate-100">
            {rules.map((rule) => {
              const meta = getTriggerMeta(rule.triggerEvent);
              const linkedTpl = templates.find((t) => t.id === rule.templateId);
              return (
                <div
                  key={rule.id}
                  className="flex flex-col justify-between gap-4 px-5 py-4 lg:flex-row lg:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
                      <span className="text-sm font-bold text-uai-navy">{rule.label}</span>
                      {!rule.enabled && <Badge variant="neutral">Paused</Badge>}
                      {rule.enabled && rule.requireApproval && (
                        <Badge variant="warning">Requires Approval</Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{rule.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      disabled={!can('emails:send')}
                      value={rule.templateId}
                      onChange={(e) => void handleRuleTemplateChange(rule, e.target.value)}
                      className="max-w-56 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-uai-navy disabled:bg-slate-50"
                      aria-label={`Template for ${rule.label}`}
                    >
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>

                    {linkedTpl && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setPreviewPayload({
                            title: `Sample Preview: ${linkedTpl.name}`,
                            subject: renderEmailTemplate(linkedTpl.subject, SAMPLE_EMAIL_VARIABLES),
                            body: renderEmailTemplate(linkedTpl.bodyTemplate, SAMPLE_EMAIL_VARIABLES),
                            meta: `Trigger: ${meta.label}`,
                          })
                        }
                      >
                        <Eye className="h-3.5 w-3.5" /> Preview
                      </Button>
                    )}

                    {can('emails:send') && (
                      <>
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-uai-border bg-white px-2.5 py-1.5 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.requireApproval}
                            onChange={() => void handleToggleApproval(rule)}
                          />
                          Hold for Approval
                        </label>
                        <Button
                          size="sm"
                          variant={rule.enabled ? 'outline' : 'primary'}
                          onClick={() => void handleToggleRule(rule)}
                        >
                          {rule.enabled ? 'Enabled' : 'Enable Rule'}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* ====================================================================
          TAB 2: AUTOMATED EMAIL DELIVERY LOG
         ==================================================================== */}
      {activeTab === 'logs' && (
        <Card className="overflow-hidden">
          <CardHeader
            title="Automated Email Delivery Log"
            subtitle="Live audit of every application, shortlist, round update, and offer email triggered across ConnectX."
            action={
              <div className="flex flex-wrap gap-2">
                <select
                  value={logEventFilter}
                  onChange={(e) => setLogEventFilter(e.target.value as EmailTriggerEvent | 'ALL')}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="ALL">All Trigger Events</option>
                  {Object.entries(EMAIL_TRIGGER_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
                <select
                  value={logStatusFilter}
                  onChange={(e) => setLogStatusFilter(e.target.value as EmailLogStatus | 'ALL')}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="sent">Sent</option>
                  <option value="digest_pending">Queued for Daily Digest</option>
                  <option value="queued">Awaiting Approval</option>
                  <option value="skipped_rule_disabled">Skipped (Rule Off)</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            }
          />
          {filteredLogs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Activity className="h-5 w-5" />}
                title="No automated emails triggered yet"
                description="Apply to a drive in the Student Portal, shortlist a candidate, update a recruitment round, or schedule an interview slot to see live automated dispatches here."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-auto text-left text-xs">
                <thead className="border-b border-uai-border bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-uai-navy">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-3">Trigger Event</th>
                    <th className="px-3 py-3">Recipient</th>
                    <th className="px-3 py-3">Company / Round</th>
                    <th className="px-3 py-3">Subject</th>
                    <th className="whitespace-nowrap px-3 py-3">Status</th>
                    <th className="whitespace-nowrap px-3 py-3">Time</th>
                    <th className="whitespace-nowrap px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedLogs.map((log) => {
                    const evMeta = getTriggerMeta(log.triggerEvent);
                    const stMeta = getLogStatusMeta(log.status);
                    return (
                      <tr key={log.id} className="hover:bg-uai-royal-tint/20">
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <Badge variant={evMeta.badgeVariant}>{evMeta.label}</Badge>
                        </td>
                        <td className="max-w-[175px] px-3 py-2.5">
                          <p className="truncate font-semibold text-uai-navy">{log.recipientName}</p>
                          <p className="truncate text-[11px] text-slate-500">{log.recipientEmail}</p>
                        </td>
                        <td className="max-w-[165px] px-3 py-2.5">
                          <p className="truncate font-medium text-uai-navy">{log.companyName}</p>
                          <p className="truncate text-[11px] text-slate-500">{log.roundName ?? log.driveTitle}</p>
                        </td>
                        <td className="max-w-[190px] 2xl:max-w-[280px] truncate px-3 py-2.5 text-slate-700" title={log.subject}>
                          {log.subject}
                          {log.errorMessage && (
                            <p className="truncate text-[10px] text-rose-600">{log.errorMessage}</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <Badge variant={stMeta.variant}>{stMeta.label}</Badge>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setPreviewPayload({
                                  title: 'Rendered Automated Email',
                                  subject: log.subject,
                                  body: log.bodyRendered,
                                  meta: `To: ${log.recipientName} <${log.recipientEmail}>${
                                    log.providerMessageId ? ` • Message ID: ${log.providerMessageId}` : ''
                                  }`,
                                })
                              }
                            >
                              <Eye className="h-3.5 w-3.5" /> View
                            </Button>
                            {log.status === 'queued' && can('emails:send') && (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busyId === log.id}
                                  loading={busyId === log.id}
                                  onClick={() => void handleApproveLog(log.id)}
                                >
                                  <Send className="h-3.5 w-3.5" /> Approve &amp; Send
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyId === log.id}
                                  onClick={() => void handleRejectLog(log.id)}
                                >
                                  <XCircle className="h-3.5 w-3.5" /> Dismiss
                                </Button>
                              </>
                            )}
                            {log.status === 'failed' && can('emails:send') && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId === log.id}
                                loading={busyId === log.id}
                                onClick={() => void handleRetryLog(log.id)}
                              >
                                <Send className="h-3.5 w-3.5" /> Retry
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <PaginationBar
                page={logsPage}
                pageSize={PAGE_SIZE}
                total={filteredLogs.length}
                onPageChange={setLogsPage}
                itemLabel="logs"
              />
            </div>
          )}
        </Card>
      )}

      {/* ====================================================================
          TAB 3: NOTIFICATION TEMPLATES
         ==================================================================== */}
      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((tpl) => (
            <Card key={tpl.id} className="flex flex-col justify-between p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 shrink-0 text-uai-royal" />
                    <h3 className="text-xs font-bold text-uai-navy">{tpl.name}</h3>
                  </div>
                  <Badge variant="neutral">{tpl.category.replace('_', ' ')}</Badge>
                </div>
                {tpl.triggerEvent && (
                  <div className="mt-2">
                    <Badge variant={getTriggerMeta(tpl.triggerEvent).badgeVariant}>
                      Trigger: {getTriggerMeta(tpl.triggerEvent).label}
                    </Badge>
                  </div>
                )}
                <p className="mt-2.5 text-xs font-semibold text-slate-700">{tpl.subject}</p>
                <p className="mt-1.5 whitespace-pre-line rounded-lg border border-uai-border/70 bg-slate-50/70 p-2.5 text-[11px] text-slate-600">
                  {tpl.bodyPreview}
                </p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {tpl.variables.map((v) => (
                    <code key={v} className="rounded bg-uai-royal-tint px-1.5 py-0.5 text-[10px] text-uai-royal">
                      {`{{${v}}}`}
                    </code>
                  ))}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-2.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setPreviewPayload({
                      title: `Live Sample Render: ${tpl.name}`,
                      subject: renderEmailTemplate(tpl.subject, SAMPLE_EMAIL_VARIABLES),
                      body: renderEmailTemplate(tpl.bodyTemplate, SAMPLE_EMAIL_VARIABLES),
                    })
                  }
                >
                  <Eye className="h-3.5 w-3.5" /> Preview
                </Button>
                {can('emails:send') && (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => openEditTemplateModal(tpl)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete template ${tpl.name}`}
                      onClick={() => setDeleteTemplateTarget(tpl)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                    </Button>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* ====================================================================
          TAB 4: MANUAL CAMPAIGNS
         ==================================================================== */}
      {activeTab === 'campaigns' && (
        <Card className="overflow-hidden">
          <CardHeader
            title="Manual & Scheduled Campaigns"
            subtitle="Bulk drive announcements and reminders dispatched via ConnectX Notification Service."
          />
          <div className="overflow-x-auto">
            {campaigns.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Mail className="h-5 w-5" />}
                  title="No manual campaigns yet"
                  description="Use the top-right New Email Campaign button to launch a targeted bulk announcement or reminder."
                />
              </div>
            ) : (
              <>
              <table className="w-full text-left text-sm">
                <thead className="border-b border-uai-border bg-uai-canvas text-xs font-semibold uppercase tracking-wider text-uai-navy">
                  <tr>
                    <th className="px-5 py-3.5">Campaign</th>
                    <th className="px-4 py-3.5">Target Audience</th>
                    <th className="px-4 py-3.5">Delivery / Open Rate</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Timestamp</th>
                    {can('emails:send') && <th className="px-5 py-3.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedCampaigns.map((cmp) => (
                    <tr key={cmp.id} className="hover:bg-uai-canvas/60">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-uai-navy">{cmp.name}</p>
                        <p className="text-xs text-slate-500">Template: {cmp.templateName}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700">
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-slate-400" />
                          {cmp.audienceLabel} ({cmp.recipientCount})
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {cmp.status === 'sent' ? (
                          <span className="font-medium text-slate-800">
                            {cmp.deliveredCount}/{cmp.recipientCount} delivered
                          </span>
                        ) : cmp.status === 'failed' ? (
                          <span className="font-medium text-rose-600">Delivery failed</span>
                        ) : (
                          <span className="text-slate-400">Queued for dispatch</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {cmp.status === 'sent' ? (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" /> Sent
                          </Badge>
                        ) : cmp.status === 'failed' ? (
                          <Badge variant="danger">Failed</Badge>
                        ) : (
                          <Badge variant="info">
                            <Clock className="h-3 w-3" /> {cmp.status}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {cmp.sentAt
                          ? formatDateTime(cmp.sentAt)
                          : cmp.scheduledAt
                          ? `Sched: ${formatDateTime(cmp.scheduledAt)}`
                          : '—'}
                      </td>
                      {can('emails:send') && (
                        <td className="px-5 py-3.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete campaign ${cmp.name}`}
                            onClick={() => setDeleteCampaignTarget(cmp)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <PaginationBar
                page={campaignsPage}
                pageSize={PAGE_SIZE}
                total={campaigns.length}
                onPageChange={setCampaignsPage}
                itemLabel="campaigns"
              />
              </>
            )}
          </div>
        </Card>
      )}

      {/* ====================================================================
          MODAL: EMAIL PREVIEW
         ==================================================================== */}
      <Modal
        open={Boolean(previewPayload)}
        onClose={() => setPreviewPayload(null)}
        title={previewPayload?.title ?? 'Email Preview'}
        subtitle={previewPayload?.meta}
        maxWidth="max-w-3xl"
      >
        {previewPayload && (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-uai-border bg-uai-royal-tint/40 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Subject</p>
              <p className="mt-0.5 font-semibold text-uai-navy">{previewPayload.subject}</p>
            </div>
            <div className="rounded-lg border border-uai-border bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Message Body</p>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                {previewPayload.body}
              </pre>
            </div>
          </div>
        )}
      </Modal>

      {/* ====================================================================
          MODAL: CREATE TEMPLATE WITH VARIABLE CHIPS & LIVE PREVIEW
         ==================================================================== */}
      <Modal
        open={templateOpen}
        onClose={() => {
          setTemplateOpen(false);
          setEditingTemplateId(null);
        }}
        title={editingTemplateId ? 'Edit Notification Template' : 'Create Notification Template'}
        subtitle="Use dynamic placeholders to personalize automated stage and campaign emails."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleCreateTemplate} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Template Name</label>
              <input
                required
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., Technical Round Shortlist"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
              <select
                value={tplForm.category}
                onChange={(e) =>
                  setTplForm({ ...tplForm, category: e.target.value as EmailTemplate['category'] })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="application_receipt">Application Receipt</option>
                <option value="shortlist_alert">Shortlist Alert</option>
                <option value="round_update">Round Update</option>
                <option value="interview_invite">Interview Invite</option>
                <option value="offer_congrats">Offer Congratulations</option>
                <option value="rejection_notice">Rejection Notice</option>
                <option value="drive_announcement">Drive Announcement</option>
                <option value="reminder">Reminder</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Optional Lifecycle Trigger Binding
            </label>
            <select
              value={tplForm.triggerEvent}
              onChange={(e) =>
                setTplForm({ ...tplForm, triggerEvent: e.target.value as EmailTriggerEvent | '' })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Manual Campaigns Only</option>
              {Object.entries(EMAIL_TRIGGER_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Subject Line</label>
            <input
              required
              value={tplForm.subject}
              onChange={(e) => setTplForm({ ...tplForm, subject: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="e.g., [{{company_name}}] {{round_name}} Status"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Body Template</label>
            <textarea
              required
              rows={4}
              value={tplForm.bodyTemplate}
              onChange={(e) => setTplForm({ ...tplForm, bodyTemplate: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {EMAIL_TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => insertVariableIntoTemplate(v)}
                  className="rounded border border-uai-border bg-uai-royal-tint/40 px-1.5 py-0.5 text-[10px] font-medium text-uai-royal hover:bg-uai-royal-tint cursor-pointer"
                >
                  +{`{{${v}}}`}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-uai-border bg-slate-50 p-3 text-xs">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Live Sample Preview
            </p>
            <p className="mt-1 font-semibold text-uai-navy">
              {renderEmailTemplate(tplForm.subject || '(Subject)', SAMPLE_EMAIL_VARIABLES)}
            </p>
            <p className="mt-1 whitespace-pre-line text-slate-600">
              {renderEmailTemplate(tplForm.bodyTemplate, SAMPLE_EMAIL_VARIABLES)}
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setTemplateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={saving}>
              Save Template
            </Button>
          </div>
        </form>
      </Modal>

      {/* ====================================================================
          MODAL: LAUNCH MANUAL CAMPAIGN
         ==================================================================== */}
      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title="Launch Automated Email Campaign"
        subtitle="Dispatches immediately or schedules for automatic batch execution."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleLaunch} className="space-y-4 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Campaign Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="e.g., Campus Drive Eligibility Notice"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Email Template</label>
            <select
              value={form.templateId}
              onChange={(e) => setForm({ ...form, templateId: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Custom Message (Write Subject &amp; Body below)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {!form.templateId && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Email Subject</label>
                <input
                  required
                  value={form.customSubject}
                  onChange={(e) => setForm({ ...form, customSubject: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  placeholder="Enter custom subject line..."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Message Body</label>
                <textarea
                  required
                  rows={4}
                  value={form.customBody}
                  onChange={(e) => setForm({ ...form, customBody: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Target Audience</label>
              <select
                value={form.audienceType}
                onChange={(e) =>
                  setForm({ ...form, audienceType: e.target.value as 'all' | 'batch' | 'drive' })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="all">All Registered Students</option>
                <option value="batch">Specific Batch / Cohort</option>
                <option value="drive">Applicants of a Placement Slot</option>
              </select>
            </div>
            {form.audienceType === 'batch' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Batch / Cohort</label>
                <select
                  value={form.batchFilter}
                  onChange={(e) => setForm({ ...form, batchFilter: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {batches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {form.audienceType === 'drive' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Company Slot</label>
                <select
                  value={form.driveId}
                  onChange={(e) => setForm({ ...form, driveId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {drives.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.companyName} — {d.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5 font-medium">
              <input
                type="radio"
                checked={form.scheduleMode === 'now'}
                onChange={() => setForm({ ...form, scheduleMode: 'now' })}
              />
              Send Immediately
            </label>
            <label className="flex items-center gap-1.5 font-medium">
              <input
                type="radio"
                checked={form.scheduleMode === 'later'}
                onChange={() => setForm({ ...form, scheduleMode: 'later' })}
              />
              Schedule Dispatch
            </label>
          </div>

          {form.scheduleMode === 'later' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Scheduled Date &amp; Time</label>
              <input
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={saving}>
              <Send className="h-3.5 w-3.5" />
              {form.scheduleMode === 'now' ? 'Dispatch Now' : 'Schedule Campaign'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTemplateTarget)}
        onClose={() => !saving && setDeleteTemplateTarget(null)}
        onConfirm={() => {
          if (deleteTemplateTarget) void handleDeleteTemplate(deleteTemplateTarget);
        }}
        title="Delete Email Template"
        message={
          deleteTemplateTarget
            ? `Delete template "${deleteTemplateTarget.name}"? Existing automation rules referencing it will lose their linked template.`
            : ''
        }
        confirmLabel="Delete Template"
        variant="danger"
        loading={saving}
      />

      <ConfirmModal
        open={Boolean(deleteCampaignTarget)}
        onClose={() => !saving && setDeleteCampaignTarget(null)}
        onConfirm={() => {
          if (deleteCampaignTarget) void handleDeleteCampaign(deleteCampaignTarget);
        }}
        title="Delete Email Campaign"
        message={
          deleteCampaignTarget
            ? `Delete campaign "${deleteCampaignTarget.name}" (${deleteCampaignTarget.audienceLabel}) from history?`
            : ''
        }
        confirmLabel="Delete Campaign"
        variant="danger"
        loading={saving}
      />
    </div>
  );
}
