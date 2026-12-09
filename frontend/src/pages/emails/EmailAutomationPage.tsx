import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, Mail, Plus, Send, Users } from 'lucide-react';
import type { EmailCampaign, EmailTemplate } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { emailsService } from '@/services/api';
import { formatDateTime } from '@/utils/formatters';
import { Badge, Button, Card, CardHeader, EmptyState, Modal, PageHeader } from '@/components/ui';

export function EmailAutomationPage() {
  const { user, can } = useAuth();
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [campaigns, setCampaigns] = useState<EmailCampaign[]>([]);
  const [composeOpen, setComposeOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);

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
    category: 'drive_announcement' as EmailTemplate['category'],
    bodyPreview: '',
    variablesText: 'student_name, company_name, deadline',
  });

  useEffect(() => {
    Promise.all([emailsService.listTemplates(), emailsService.listCampaigns()]).then(
      ([tpls, cmps]) => {
        setTemplates(tpls);
        setCampaigns(cmps);
        if (tpls[0]) setForm((f) => ({ ...f, templateId: tpls[0].id }));
      }
    );
  }, []);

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
      bodyPreview: tplForm.bodyPreview.trim(),
      variables: tplForm.variablesText.split(',').map((v) => v.trim()).filter(Boolean),
    });
    setTemplates((prev) => [created, ...prev]);
    setForm((prev) => ({ ...prev, templateId: created.id }));
    setTemplateOpen(false);
    setTplForm({
      name: '',
      subject: '',
      category: 'drive_announcement',
      bodyPreview: '',
      variablesText: 'student_name, company_name, deadline',
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Automation"
        description="Automated drive announcements, interview slot invites, and reminders powered by Notification Service & Resend."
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

      {/* Campaigns Table */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Recent & Scheduled Campaigns"
          subtitle="Tracked via Resend webhook delivery & open events"
        />
        <div className="overflow-x-auto">
          {campaigns.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Mail className="h-5 w-5" />}
                title="No email campaigns yet"
                description="Create a reusable template or launch a direct campaign to notify eligible students."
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

      {/* Reusable Resend Templates */}
      <div>
        <h2 className="mb-3 text-sm font-bold text-uai-navy">Reusable Notification Templates</h2>
        {templates.length === 0 ? (
          <Card className="p-6 text-center text-xs text-slate-500">
            No notification templates configured yet. Click "Create Template" above to add one.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {templates.map((tpl) => (
              <Card key={tpl.id} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-uai-royal" />
                    <h3 className="text-xs font-bold text-uai-navy">{tpl.name}</h3>
                  </div>
                  <Badge variant="neutral">{tpl.category.replace('_', ' ')}</Badge>
                </div>
                <p className="mt-2 text-xs font-semibold text-slate-700">{tpl.subject}</p>
                <p className="mt-1.5 rounded-lg bg-uai-canvas p-2.5 text-[11px] text-slate-600">
                  {tpl.bodyPreview}
                </p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {tpl.variables.map((v) => (
                    <code key={v} className="rounded bg-uai-royal-tint px-1.5 py-0.5 text-[10px] text-uai-royal">
                      {`{{${v}}}`}
                    </code>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Create Template Modal */}
      <Modal
        open={templateOpen}
        onClose={() => setTemplateOpen(false)}
        title="Create Notification Template"
        subtitle="Reusable email template for drive alerts & interview invites."
      >
        <form onSubmit={handleCreateTemplate} className="space-y-3.5 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Template Name</label>
            <input
              required
              value={tplForm.name}
              onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="e.g., New Drive Announcement"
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
              <option value="drive_announcement">Drive Announcement</option>
              <option value="shortlist_alert">Shortlist Alert</option>
              <option value="interview_invite">Interview Invite</option>
              <option value="offer_congrats">Offer Congratulations</option>
              <option value="reminder">Reminder</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Subject Line</label>
            <input
              required
              value={tplForm.subject}
              onChange={(e) => setTplForm({ ...tplForm, subject: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Body Preview</label>
            <textarea
              required
              rows={3}
              value={tplForm.bodyPreview}
              onChange={(e) => setTplForm({ ...tplForm, bodyPreview: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Variables (comma-separated)</label>
            <input
              value={tplForm.variablesText}
              onChange={(e) => setTplForm({ ...tplForm, variablesText: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setTemplateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Template</Button>
          </div>
        </form>
      </Modal>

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
              <label className="mb-1 block text-xs font-medium text-slate-700">Scheduled Date & Time</label>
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
