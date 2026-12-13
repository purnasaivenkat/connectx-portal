import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  Mail,
  Plus,
  Send,
  Sliders,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import type {
  EmailAutomationRule,
  EmailCampaign,
  EmailLogEntry,
  EmailLogStatus,
  EmailTemplate,
  EmailTriggerEvent,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { emailsService } from '@/services/api';
import { formatDateTime } from '@/utils/formatters';
import {
  EMAIL_LOG_STATUS_META,
  EMAIL_TEMPLATE_VARIABLES,
  EMAIL_TRIGGER_META,
  renderEmailTemplate,
  SAMPLE_EMAIL_VARIABLES,
} from '@/utils/emailAutomation';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Modal,
  PageHeader,
  StatCard,
} from '@/components/ui';

type ActiveTab = 'rules' | 'logs' | 'templates' | 'campaigns';

export function EmailAutomationPage() {
  const { user, can } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('rules');
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [rules, setRules] = useState<EmailAutomationRule[]>([]);
  const [logs, setLogs] = useState<EmailLogEntry[]>([]);
  const [campaigns, setCampaigns] = useState<EmailCampaign[]>([]);

  const [logEventFilter, setLogEventFilter] = useState<EmailTriggerEvent | 'ALL'>('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<EmailLogStatus | 'ALL'>('ALL');

  const [composeOpen, setComposeOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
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
    audienceLabel: 'Batch 2023-2027 Eligible Students',
    recipientCount: 50,
    scheduleMode: 'now' as 'now' | 'later',
    scheduledAt: '2026-12-15T10:00',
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

  const loadAll = async () => {
    const [tpls, rls, lgs, cmps] = await Promise.all([
      emailsService.listTemplates(),
      emailsService.listRules(),
      emailsService.listLogs(),
      emailsService.listCampaigns(),
    ]);
    setTemplates(tpls);
    setRules(rls);
    setLogs(lgs);
    setCampaigns(cmps);
    if (tpls[0] && !form.templateId) {
      setForm((f) => ({ ...f, templateId: tpls[0].id }));
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleToggleRule = async (rule: EmailAutomationRule) => {
    const updated = await emailsService.updateRule(rule.id, { enabled: !rule.enabled });
    setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
  };

  const handleToggleApproval = async (rule: EmailAutomationRule) => {
    const updated = await emailsService.updateRule(rule.id, {
      requireApproval: !rule.requireApproval,
    });
    setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
  };

  const handleRuleTemplateChange = async (rule: EmailAutomationRule, templateId: string) => {
    const updated = await emailsService.updateRule(rule.id, { templateId });
    setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
  };

  const handleApproveLog = async (id: string) => {
    const updated = await emailsService.approveQueuedLog(id);
    setLogs((prev) => prev.map((l) => (l.id === id ? updated : l)));
  };

  const handleLaunch = async (e: FormEvent) => {
    e.preventDefault();
    const created = await emailsService.sendCampaign({
      name: form.name,
      templateId: form.templateId || undefined,
      templateName: form.customSubject ? `Subject: ${form.customSubject}` : undefined,
      audienceLabel: form.audienceLabel,
      recipientCount: form.recipientCount,
      scheduledAt: form.scheduleMode === 'later' ? new Date(form.scheduledAt).toISOString() : undefined,
      createdBy: user?.fullName ?? 'Admin',
    });
    setCampaigns((prev) => [created, ...prev]);
    setComposeOpen(false);
    setForm((prev) => ({ ...prev, name: '', customSubject: '' }));
  };

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault();
    const created = await emailsService.createTemplate({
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
    });
    setTemplates((prev) => [created, ...prev]);
    setForm((prev) => ({ ...prev, templateId: created.id }));
    setTemplateOpen(false);
    setTplForm({
      name: '',
      subject: '',
      category: 'round_update',
      triggerEvent: '',
      bodyTemplate:
        'Dear {{student_name}},\n\nUpdate for {{company_name}} ({{drive_title}}) — {{round_name}}.\n\nBest regards,\nConnectX Placement Cell',
      variablesText: 'student_name, company_name, drive_title, round_name',
    });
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
        title="Email Automation & Triggers"
        description="Automated student emails for applications, shortlists, every recruitment round, interviews, and offers via Resend."
        actions={
          can('emails:send') && (
            <>
              <Button variant="outline" size="sm" onClick={() => setTemplateOpen(true)}>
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
          hint="Dispatched via Resend service"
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
              const meta = EMAIL_TRIGGER_META[rule.triggerEvent];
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
                  <option value="sent">Sent via Resend</option>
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
              <table className="w-full text-left text-sm">
                <thead className="border-b border-uai-border bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-uai-navy">
                  <tr>
                    <th className="px-5 py-3">Trigger Event</th>
                    <th className="px-4 py-3">Recipient</th>
                    <th className="px-4 py-3">Company / Round</th>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((log) => {
                    const evMeta = EMAIL_TRIGGER_META[log.triggerEvent];
                    const stMeta = EMAIL_LOG_STATUS_META[log.status];
                    return (
                      <tr key={log.id} className="hover:bg-uai-royal-tint/20">
                        <td className="px-5 py-3">
                          <Badge variant={evMeta.badgeVariant}>{evMeta.label}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-uai-navy">{log.recipientName}</p>
                          <p className="text-xs text-slate-500">{log.recipientEmail}</p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-uai-navy">{log.companyName}</p>
                          <p className="text-slate-500">{log.roundName ?? log.driveTitle}</p>
                        </td>
                        <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-700" title={log.subject}>
                          {log.subject}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={stMeta.variant}>{stMeta.label}</Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="px-5 py-3 text-right">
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
                                    log.providerMessageId ? ` • Resend ID: ${log.providerMessageId}` : ''
                                  }`,
                                })
                              }
                            >
                              <Eye className="h-3.5 w-3.5" /> View
                            </Button>
                            {log.status === 'queued' && can('emails:send') && (
                              <Button size="sm" onClick={() => void handleApproveLog(log.id)}>
                                <Send className="h-3.5 w-3.5" /> Approve &amp; Send
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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
                    <Badge variant={EMAIL_TRIGGER_META[tpl.triggerEvent].badgeVariant}>
                      Trigger: {EMAIL_TRIGGER_META[tpl.triggerEvent].label}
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
              <div className="mt-3 border-t border-slate-100 pt-2.5 text-right">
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
                  <Eye className="h-3.5 w-3.5" /> Live Render Preview
                </Button>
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
            subtitle="Bulk drive announcements and reminders dispatched via Resend."
          />
          <div className="overflow-x-auto">
            {campaigns.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Mail className="h-5 w-5" />}
                  title="No manual campaigns yet"
                  description="Launch a targeted bulk announcement or reminder campaign to any student batch."
                  action={
                    can('emails:send') && (
                      <Button size="sm" onClick={() => setComposeOpen(true)}>
                        <Plus className="h-4 w-4" />
                        New Email Campaign
                      </Button>
                    )
                  }
                />
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-uai-border bg-uai-canvas text-xs font-semibold uppercase tracking-wider text-uai-navy">
                  <tr>
                    <th className="px-5 py-3.5">Campaign</th>
                    <th className="px-4 py-3.5">Target Audience</th>
                    <th className="px-4 py-3.5">Delivery / Open Rate</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {campaigns.map((cmp) => (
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
                            {cmp.deliveredCount}/{cmp.recipientCount} delivered •{' '}
                            <strong className="text-uai-green-dark">{cmp.openRatePercent}% opened</strong>
                          </span>
                        ) : (
                          <span className="text-slate-400">Queued for dispatch</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {cmp.status === 'sent' ? (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" /> Sent
                          </Badge>
                        ) : (
                          <Badge variant="info">
                            <Clock className="h-3 w-3" /> Scheduled
                          </Badge>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">
                        {cmp.sentAt
                          ? formatDateTime(cmp.sentAt)
                          : cmp.scheduledAt
                          ? `Sched: ${formatDateTime(cmp.scheduledAt)}`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
        maxWidth="max-w-xl"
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
        onClose={() => setTemplateOpen(false)}
        title="Create Notification Template"
        subtitle="Use dynamic placeholders to personalize automated stage and campaign emails."
        maxWidth="max-w-2xl"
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
            <Button type="button" variant="outline" onClick={() => setTemplateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Template</Button>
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
        subtitle="Dispatches via shared Notification Service (Resend)."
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

          {templates.length > 0 ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Email Template</label>
              <select
                value={form.templateId}
                onChange={(e) => setForm({ ...form, templateId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Email Subject</label>
              <input
                required
                value={form.customSubject}
                onChange={(e) => setForm({ ...form, customSubject: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="Enter custom subject line..."
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Audience Segment</label>
              <input
                required
                value={form.audienceLabel}
                onChange={(e) => setForm({ ...form, audienceLabel: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Recipients</label>
              <input
                type="number"
                min={1}
                value={form.recipientCount}
                onChange={(e) => setForm({ ...form, recipientCount: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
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
            <Button type="button" variant="outline" onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">
              <Send className="h-3.5 w-3.5" />
              {form.scheduleMode === 'now' ? 'Dispatch Now' : 'Schedule Campaign'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
