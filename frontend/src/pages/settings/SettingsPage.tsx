import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Save, ShieldCheck } from 'lucide-react';
import type { AuditLogEntry, PlatformSettings } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { ROLE_DEFINITIONS } from '@/rbac/permissions';
import { settingsService } from '@/services/api';
import { formatDateTime } from '@/utils/formatters';
import { Badge, Button, Card, CardHeader, PageHeader } from '@/components/ui';

export function SettingsPage() {
  const { can } = useAuth();
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    Promise.all([settingsService.getSettings(), settingsService.getAuditLogs()]).then(
      ([st, logs]) => {
        setSettings(st);
        setAuditLogs(logs);
      }
    );
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const updated = await settingsService.updateSettings(settings);
    setSettings(updated);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  if (!settings) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading platform settings...</div>;
  }

  const canEdit = can('settings:write');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Settings & RBAC Matrix"
        description="Configure shared placement rules, Resend/RAG integrations, and review role permissions & audit logs."
        actions={
          savedNotice && (
            <Badge variant="success">
              <CheckCircle2 className="h-3.5 w-3.5" /> Settings Saved
            </Badge>
          )
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Shared Placement Rules & Integrations"
            subtitle={canEdit ? 'Changes apply to both Admin and Student Portals via shared backend.' : 'Read-only view for your current RBAC role.'}
          />
          <form onSubmit={handleSave} className="space-y-4 p-5 text-sm">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Institution Name</label>
                <input
                  disabled={!canEdit}
                  value={settings.institutionName}
                  onChange={(e) => setSettings({ ...settings, institutionName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Active Academic Cycle</label>
                <input
                  disabled={!canEdit}
                  value={settings.academicCycle}
                  onChange={(e) => setSettings({ ...settings, academicCycle: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Max Offers / Student</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={settings.maxOffersPerStudent}
                  onChange={(e) => setSettings({ ...settings, maxOffersPerStudent: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Dream Threshold (LPA)</label>
                <input
                  type="number"
                  step="0.5"
                  disabled={!canEdit}
                  value={settings.dreamTierThresholdLpa}
                  onChange={(e) => setSettings({ ...settings, dreamTierThresholdLpa: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Super Dream (LPA)</label>
                <input
                  type="number"
                  step="0.5"
                  disabled={!canEdit}
                  value={settings.superDreamThresholdLpa}
                  onChange={(e) => setSettings({ ...settings, superDreamThresholdLpa: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Resend Sender Domain</label>
                <input
                  disabled={!canEdit}
                  value={settings.resendSenderDomain}
                  onChange={(e) => setSettings({ ...settings, resendSenderDomain: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">RAG Retrieval Model</label>
                <input
                  disabled={!canEdit}
                  value={settings.ragModelName}
                  onChange={(e) => setSettings({ ...settings, ragModelName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <label className="flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={settings.autoVerifyCgpaFromErp}
                  onChange={(e) => setSettings({ ...settings, autoVerifyCgpaFromErp: e.target.checked })}
                />
                Auto-sync & verify student CGPA from university ERP
              </label>
              <label className="flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={settings.allowStudentSelfWithdrawBeforeShortlist}
                  onChange={(e) =>
                    setSettings({ ...settings, allowStudentSelfWithdrawBeforeShortlist: e.target.checked })
                  }
                />
                Allow students to withdraw applications prior to shortlist lock
              </label>
            </div>

            {canEdit && (
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button type="submit">
                  <Save className="h-4 w-4" />
                  Save Platform Settings
                </Button>
              </div>
            )}
          </form>
        </Card>

        {/* Audit Logs */}
        <Card>
          <CardHeader title="Security & Audit Log" subtitle="Recent administrative mutations" />
          <div className="divide-y divide-slate-100">
            {auditLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No audit events recorded yet.
              </div>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="p-4 text-xs">
                  <p className="font-semibold text-uai-navy">{log.action}</p>
                  <p className="mt-0.5 text-uai-royal">{log.targetResource}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {log.actorName} ({log.actorRole}) • {formatDateTime(log.timestamp)}
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* RBAC Matrix */}
      <Card>
        <CardHeader
          title="Role-Based Access Control (RBAC) Matrix"
          subtitle="Shared authorization model enforced across Express API & Admin Portal"
          action={<Badge variant="info"><ShieldCheck className="h-3.5 w-3.5" /> Unified Auth</Badge>}
        />
        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
          {Object.values(ROLE_DEFINITIONS).map((def) => (
            <div key={def.role} className="rounded-xl border border-uai-border p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-uai-navy">{def.label}</h3>
                <Badge variant="neutral">{def.permissions.length} permissions</Badge>
              </div>
              <p className="mt-1 text-xs text-slate-500">{def.description}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                {def.permissions.slice(0, 10).map((p) => (
                  <code key={p} className="rounded bg-uai-canvas px-1.5 py-0.5 text-[10px] text-uai-navy">
                    {p}
                  </code>
                ))}
                {def.permissions.length > 10 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                    +{def.permissions.length - 10} more
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
