import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Building2, Edit3, ExternalLink, Mail, MapPin, Phone, Plus, Search, Trash2 } from 'lucide-react';
import type { Company, CompanyTier } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { companiesService } from '@/services/api';
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader } from '@/components/ui';

export function CompanyManagementPage() {
  const { can } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [tier, setTier] = useState<CompanyTier | 'ALL'>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    industry: '',
    tier: 'dream' as CompanyTier,
    website: '',
    hqLocation: '',
    hrContactName: '',
    hrContactEmail: '',
    hrContactPhone: '',
    avgCtcLpa: 14,
    mouSigned: false,
    notes: '',
  });

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadCompanies = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await companiesService.list(debouncedSearch, tier);
      setCompanies(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load companies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCompanies();
  }, [debouncedSearch, tier]);

  const openEditCompany = (c: Company) => {
    setEditingCompanyId(c.id);
    setForm({
      name: c.name,
      industry: c.industry,
      tier: c.tier,
      website: c.website || '',
      hqLocation: c.hqLocation || '',
      hrContactName: c.hrContactName || '',
      hrContactEmail: c.hrContactEmail || '',
      hrContactPhone: c.hrContactPhone || '',
      avgCtcLpa: c.avgCtcLpa,
      mouSigned: c.mouSigned,
      notes: c.notes || '',
    });
    setCreateOpen(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      if (editingCompanyId) {
        const updated = await companiesService.update(editingCompanyId, {
          ...form,
          status: form.mouSigned ? 'active' : 'onboarding',
        });
        setCompanies((prev) => prev.map((c) => (c.id === editingCompanyId ? updated : c)));
      } else {
        const created = await companiesService.create({
          ...form,
          status: form.mouSigned ? 'active' : 'onboarding',
        });
        setCompanies((prev) => [created, ...prev]);
      }
      setCreateOpen(false);
      setEditingCompanyId(null);
      setForm({
        name: '',
        industry: '',
        tier: 'dream',
        website: '',
        hqLocation: '',
        hrContactName: '',
        hrContactEmail: '',
        hrContactPhone: '',
        avgCtcLpa: 14,
        mouSigned: false,
        notes: '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save company');
    } finally {
      setSaving(false);
    }
  };

  const toggleMou = async (c: Company) => {
    setError(null);
    try {
      const nextMou = !c.mouSigned;
      const updated = await companiesService.updateStatus(c.id, nextMou ? 'active' : 'onboarding', nextMou);
      setCompanies((prev) => prev.map((item) => (item.id === c.id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update MOU status');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || deleting) return;
    setError(null);
    setDeleting(true);
    try {
      await companiesService.remove(deleteTarget.id);
      setCompanies((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete company');
    } finally {
      setDeleting(false);
    }
  };

  const tierBadge = (t: CompanyTier) => {
    switch (t) {
      case 'super_dream':
        return <Badge variant="violet">Super Dream</Badge>;
      case 'dream':
        return <Badge variant="info">Dream</Badge>;
      case 'core':
        return <Badge variant="success">Core</Badge>;
      default:
        return <Badge variant="warning">Startup</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Management"
        description="Manage corporate recruiters, HR points of contact, MOU status, and historical hiring performance."
        actions={
          can('companies:write') && (
            <Button
              size="sm"
              onClick={() => {
                setEditingCompanyId(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Add Partner Company
            </Button>
          )
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, industry, or HR contact..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-uai-royal focus:outline-none"
            />
          </div>
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as CompanyTier | 'ALL')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-uai-royal focus:outline-none"
          >
            <option value="ALL">All Tiers</option>
            <option value="super_dream">Super Dream</option>
            <option value="dream">Dream</option>
            <option value="core">Core</option>
            <option value="startup">Startup</option>
          </select>
        </div>
      </Card>

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Loading corporate partners...</div>
      ) : companies.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="No partner companies added yet"
          description="Add corporate recruiters to manage HR contacts, MOUs, and campus placement drives."
          action={
            can('companies:write') && (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Partner Company
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {companies.map((company) => (
          <Card key={company.id} className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-uai-royal-tint text-uai-navy">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-uai-navy">{company.name}</h3>
                    <p className="text-xs text-slate-500">{company.industry}</p>
                  </div>
                </div>
                {tierBadge(company.tier)}
              </div>

              <div className="mt-4 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  <span>{company.hqLocation}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  <span className="truncate">
                    {company.hrContactName || 'HR Contact'}
                    {company.hrContactEmail ? ` (${company.hrContactEmail})` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  <span>{company.hrContactPhone}</span>
                </div>
              </div>

              {company.notes && (
                <p className="mt-3 rounded-lg bg-uai-canvas p-2.5 text-[11px] text-slate-600">{company.notes}</p>
              )}
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  Avg CTC: <strong className="text-slate-900">{company.avgCtcLpa} LPA</strong>
                </span>
                <span className="text-slate-500">
                  Hires: <strong className="text-slate-900">{company.totalHiresCount}</strong> ({company.totalDrivesCount} drives)
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <Badge variant={company.mouSigned ? 'success' : 'warning'}>
                  {company.mouSigned ? 'MOU Signed' : 'MOU Pending'}
                </Badge>
                <div className="flex flex-nowrap items-center gap-1">
                  {can('drives:write') && (
                    <Link to={`/drives?companyId=${company.id}`}>
                      <Button variant="outline" size="sm">
                        <Briefcase className="h-3.5 w-3.5" /> Add Drive
                      </Button>
                    </Link>
                  )}
                  {can('companies:write') && (
                    <>
                      <Button variant="outline" size="sm" onClick={() => void toggleMou(company)}>
                        {company.mouSigned ? 'Revoke MOU' : 'Mark MOU'}
                      </Button>
                      <button
                        type="button"
                        onClick={() => openEditCompany(company)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-uai-navy cursor-pointer"
                        title="Edit company"
                        aria-label={`Edit ${company.name}`}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(company)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="Remove company"
                        aria-label={`Remove ${company.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {company.website && (
                    <a
                      href={company.website.startsWith('http') ? company.website : `https://${company.website}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="Visit website"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </Card>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setEditingCompanyId(null);
        }}
        title={editingCompanyId ? 'Edit Corporate Recruiter' : 'Add Corporate Recruiter'}
        subtitle="Creates or updates a shared record in the `companies` table."
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Company Name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., Stripe India"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Industry</label>
              <input
                required
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., FinTech"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Company Tier</label>
              <select
                value={form.tier}
                onChange={(e) => setForm({ ...form, tier: e.target.value as CompanyTier })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="super_dream">Super Dream</option>
                <option value="dream">Dream</option>
                <option value="core">Core</option>
                <option value="startup">Startup</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Avg CTC (LPA)</label>
              <input
                type="number"
                step="0.5"
                value={form.avgCtcLpa}
                onChange={(e) => setForm({ ...form, avgCtcLpa: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">HQ Location</label>
              <input
                required
                value={form.hqLocation}
                onChange={(e) => setForm({ ...form, hqLocation: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="Bengaluru, India"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Website</label>
              <input
                required
                type="url"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="https://company.com"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">HR Contact Name</label>
              <input
                required
                value={form.hrContactName}
                onChange={(e) => setForm({ ...form, hrContactName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">HR Email</label>
              <input
                required
                type="email"
                value={form.hrContactEmail}
                onChange={(e) => setForm({ ...form, hrContactEmail: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">HR Phone</label>
              <input
                required
                value={form.hrContactPhone}
                onChange={(e) => setForm({ ...form, hrContactPhone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.mouSigned}
              onChange={(e) => setForm({ ...form, mouSigned: e.target.checked })}
              className="rounded border-slate-300 text-uai-royal"
            />
            MOU already signed and verified
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>Save Company</Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        loading={deleting}
        title="Delete Company Partner"
        message={`Remove ${deleteTarget?.name ?? ''} and all linked placement slots? This cannot be undone.`}
        confirmLabel="Remove Company"
      />
    </div>
  );
}
