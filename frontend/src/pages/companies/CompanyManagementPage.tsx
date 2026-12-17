import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Company, CompanyTier } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { companiesService, mediaService } from '@/services/api';
import { API_CONFIG } from '@/services/api/apiClient';
import {
  isValidEmail,
  isValidHttpUrl,
  isValidPhone,
  parseNumberInput,
  requireMinText,
  validateNumberBounds,
} from '@/utils/validation';
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader } from '@/components/ui';

function compressLogoFallback(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png', 0.9));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function CompanyManagementPage() {
  const { can } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [tier, setTier] = useState<CompanyTier | 'ALL'>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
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
    logoUrl: '',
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
      logoUrl: c.logoUrl || '',
      notes: c.notes || '',
    });
    setCreateOpen(true);
  };

  const handleUploadLogo = async (file: File) => {
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Please select a PNG, JPEG, WEBP, or GIF company logo image.');
      return;
    }
    setUploadingLogo(true);
    try {
      if (API_CONFIG.useMockApi) {
        const dataUrl = await compressLogoFallback(file);
        setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
      } else {
        const uploaded = await mediaService.uploadImage(file, 'companies');
        setForm((prev) => ({ ...prev, logoUrl: uploaded.publicUrl }));
      }
    } catch {
      try {
        const fallback = await compressLogoFallback(file);
        setForm((prev) => ({ ...prev, logoUrl: fallback }));
      } catch {
        setError('Could not upload selected company logo image.');
      }
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || uploadingLogo) return;
    setError(null);
    setModalError(null);

    const normalizedWebsite =
      form.website.trim() && !/^https?:\/\//i.test(form.website.trim())
        ? `https://${form.website.trim()}`
        : form.website.trim();

    const validationErr =
      requireMinText(form.name, 'Company Name', 2) ||
      requireMinText(form.industry, 'Industry', 2) ||
      validateNumberBounds(form.avgCtcLpa, 'Avg CTC (LPA)', 0, 500) ||
      requireMinText(form.hqLocation, 'HQ Location', 2) ||
      (!isValidHttpUrl(normalizedWebsite) ? 'Website must be a valid URL (e.g., https://company.com).' : null) ||
      requireMinText(form.hrContactName, 'HR Contact Name', 2) ||
      (!isValidEmail(form.hrContactEmail) ? 'HR Email must be a valid email address.' : null) ||
      (!isValidPhone(form.hrContactPhone) ? 'HR Phone must contain 7 to 15 digits.' : null);

    if (validationErr) {
      setModalError(validationErr);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        industry: form.industry.trim(),
        hqLocation: form.hqLocation.trim(),
        website: normalizedWebsite,
        hrContactName: form.hrContactName.trim(),
        hrContactEmail: form.hrContactEmail.trim(),
        hrContactPhone: form.hrContactPhone.trim(),
        notes: form.notes.trim(),
        logoUrl: form.logoUrl.trim() || undefined,
        status: (form.mouSigned ? 'active' : 'onboarding') as 'active' | 'onboarding',
      };
      if (editingCompanyId) {
        const updated = await companiesService.update(editingCompanyId, payload);
        setCompanies((prev) => prev.map((c) => (c.id === editingCompanyId ? updated : c)));
      } else {
        const created = await companiesService.create(payload);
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
        logoUrl: '',
        notes: '',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save company';
      setModalError(msg);
      setError(msg);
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
          description="Use the Add Partner Company button in the top-right to onboard corporate recruiters, HR contacts, logos, and MOUs."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {companies.map((company) => (
          <Card key={company.id} className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-uai-royal-tint text-uai-navy">
                    {company.logoUrl ? (
                      <img
                        src={company.logoUrl}
                        alt={`${company.name} logo`}
                        className="h-full w-full bg-white object-contain p-1"
                      />
                    ) : (
                      <Building2 className="h-5 w-5" />
                    )}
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
          setModalError(null);
          setCreateOpen(false);
          setEditingCompanyId(null);
        }}
        title={editingCompanyId ? 'Edit Corporate Recruiter' : 'Add Corporate Recruiter'}
        subtitle="Creates or updates a shared record in the `companies` table."
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-sm">
          {modalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {modalError}
            </div>
          )}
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
                min={0}
                max={500}
                step="0.5"
                value={form.avgCtcLpa}
                onChange={(e) => setForm({ ...form, avgCtcLpa: parseNumberInput(e.target.value, 0) })}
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

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Company Logo (Displayed in Student Portal)
            </label>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white text-uai-navy">
                {form.logoUrl ? (
                  <img
                    src={form.logoUrl}
                    alt="Company logo preview"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <Building2 className="h-5 w-5 text-slate-400" />
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-uai-navy hover:bg-slate-50">
                    <ImageIcon className="h-3.5 w-3.5" />
                    {uploadingLogo ? 'Uploading...' : 'Upload Logo (PNG/JPG/WEBP)'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={uploadingLogo}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void handleUploadLogo(file);
                      }}
                    />
                  </label>
                  {form.logoUrl && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, logoUrl: '' })}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <X className="h-3 w-3" /> Remove
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={form.logoUrl.startsWith('data:') ? '' : form.logoUrl}
                  onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                  placeholder="Or paste https://... company logo URL"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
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
            <Button type="button" variant="outline" disabled={saving || uploadingLogo} onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={uploadingLogo}>Save Company</Button>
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
