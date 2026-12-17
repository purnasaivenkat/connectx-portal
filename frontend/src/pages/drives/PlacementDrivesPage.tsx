import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Briefcase, Calendar, CheckCircle2, Download, Edit3, FolderOpen, Image as ImageIcon, MapPin, Plus, Shield, Trash2, X } from 'lucide-react';
import {
  type BatchCohort,
  type Company,
  type DriveStatus,
  type DriveType,
  type PlacementDrive,
  type RecruitmentStage,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import { companiesService, drivesService, mediaService } from '@/services/api';
import { API_CONFIG } from '@/services/api/apiClient';
import { formatDate } from '@/utils/formatters';
import { buildDefaultStages } from '@/utils/recruitmentStages';
import {
  isValidDateStr,
  parseNumberInput,
  parseOptionalNumberInput,
  requireMinText,
  validateNumberBounds,
} from '@/utils/validation';
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader } from '@/components/ui';
import { RecruitmentStagesEditor } from '@/components/recruitment/RecruitmentStagesEditor';

export function PlacementDrivesPage() {
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const { batches, departments } = useSystemConfig();
  const [searchParams] = useSearchParams();
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [statusFilter, setStatusFilter] = useState<DriveStatus | 'ALL'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDriveId, setEditingDriveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PlacementDrive | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloadingZipId, setDownloadingZipId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [companyMode, setCompanyMode] = useState<'existing' | 'new'>('new');
  const [uploadingCompanyLogo, setUploadingCompanyLogo] = useState(false);
  const [form, setForm] = useState({
    companyId: '',
    newCompanyName: '',
    newCompanyIndustry: 'Technology',
    newCompanyLogoUrl: '',
    title: '',
    roleName: '',
    driveType: 'full_time' as DriveType,
    ctcDisplay: '12.0 LPA',
    ctcNumericLpa: 12,
    stipendDisplay: '',
    location: '',
    workMode: 'hybrid' as 'onsite' | 'hybrid' | 'remote',
    applicationDeadline: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
    driveDate: new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10),
    minCgpa: 7.0,
    maxBacklogs: 0,
    minTenthPercent: undefined as number | undefined,
    minTwelfthPercent: undefined as number | undefined,
    allowedBatches: [] as BatchCohort[],
    targetDepartment: 'ALL',
    autoEnrollEligible: false,
    allowAlreadyPlaced: false,
    recruitmentStages: buildDefaultStages('draft'),
    description: '',
  });

  useEffect(() => {
    Promise.all([drivesService.list(), companiesService.list()])
      .then(([dr, co]) => {
        setDrives(dr);
        setCompanies(co);
        const paramCompanyId = searchParams.get('companyId');
        if (co.length > 0) {
          setCompanyMode('existing');
          const targetId =
            paramCompanyId && co.some((c) => c.id === paramCompanyId) ? paramCompanyId : co[0].id;
          setForm((f) => ({ ...f, companyId: targetId }));
          if (paramCompanyId) {
            setEditingDriveId(null);
            setModalOpen(true);
          }
        } else {
          setCompanyMode('new');
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load placement drives'));
  }, [searchParams]);

  const openCreateModal = () => {
    setModalError(null);
    setEditingDriveId(null);
    setCompanyMode(companies.length > 0 ? 'existing' : 'new');
    setForm({
      companyId: companies[0]?.id ?? '',
      newCompanyName: '',
      newCompanyIndustry: 'Technology',
      newCompanyLogoUrl: '',
      title: '',
      roleName: '',
      driveType: 'full_time',
      ctcDisplay: '12.0 LPA',
      ctcNumericLpa: 12,
      stipendDisplay: '',
      location: 'Mumbai / Bengaluru',
      workMode: 'hybrid',
      applicationDeadline: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      driveDate: new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10),
      minCgpa: 7.0,
      maxBacklogs: 0,
      minTenthPercent: undefined,
      minTwelfthPercent: undefined,
      allowedBatches: batches.length > 0 ? [batches[0]] : [],
      targetDepartment: 'ALL',
      autoEnrollEligible: false,
      allowAlreadyPlaced: false,
      recruitmentStages: buildDefaultStages('draft'),
      description: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (drive: PlacementDrive) => {
    setModalError(null);
    setEditingDriveId(drive.id);
    setCompanyMode('existing');
    setForm({
      companyId: drive.companyId,
      newCompanyName: '',
      newCompanyIndustry: 'Technology',
      newCompanyLogoUrl: '',
      title: drive.title,
      roleName: drive.roleName,
      driveType: drive.driveType,
      ctcDisplay: drive.ctcDisplay,
      ctcNumericLpa: drive.ctcNumericLpa,
      stipendDisplay: drive.stipendDisplay ?? '',
      location: drive.location,
      workMode: drive.workMode,
      applicationDeadline: drive.applicationDeadline,
      driveDate: drive.driveDate,
      minCgpa: drive.eligibility.minCgpa,
      maxBacklogs: drive.eligibility.maxBacklogs,
      minTenthPercent: drive.eligibility.minTenthPercent,
      minTwelfthPercent: drive.eligibility.minTwelfthPercent,
      allowedBatches: drive.eligibility.allowedBatches,
      targetDepartment: drive.eligibility.targetDepartment ?? 'ALL',
      autoEnrollEligible: Boolean(drive.eligibility.autoEnrollEligible),
      allowAlreadyPlaced: drive.eligibility.allowAlreadyPlaced,
      recruitmentStages: structuredClone(drive.recruitmentStages),
      description: drive.description,
    });
    setModalOpen(true);
  };

  const toggleBatch = (b: BatchCohort) => {
    setForm((prev) => ({
      ...prev,
      allowedBatches: prev.allowedBatches.includes(b)
        ? prev.allowedBatches.filter((item) => item !== b)
        : [...prev.allowedBatches, b],
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setModalError(null);

    if (!editingDriveId && (companyMode === 'new' || !form.companyId)) {
      const compErr =
        requireMinText(form.newCompanyName, 'Company Name', 2) ||
        requireMinText(form.newCompanyIndustry, 'Industry', 2);
      if (compErr) {
        setModalError(compErr);
        return;
      }
    }

    const validationErr =
      requireMinText(form.title, 'Drive Title', 2) ||
      requireMinText(form.roleName, 'Role Name', 2) ||
      requireMinText(form.ctcDisplay, 'CTC Display', 1) ||
      validateNumberBounds(form.ctcNumericLpa, 'Numeric CTC (LPA)', 0, 500) ||
      requireMinText(form.location, 'Location', 2) ||
      validateNumberBounds(form.minCgpa, 'Min CGPA', 0, 10) ||
      validateNumberBounds(form.maxBacklogs, 'Max Backlogs', 0, 20, { integer: true }) ||
      validateNumberBounds(form.minTenthPercent, 'Min 10th %', 0, 100, { required: false }) ||
      validateNumberBounds(form.minTwelfthPercent, 'Min 12th %', 0, 100, { required: false }) ||
      (!isValidDateStr(form.applicationDeadline) ? 'Application Deadline must be a valid date.' : null) ||
      (!isValidDateStr(form.driveDate) ? 'Drive Date must be a valid date.' : null) ||
      (form.driveDate < form.applicationDeadline
        ? 'Drive Date cannot be earlier than the Application Deadline.'
        : null) ||
      (form.allowedBatches.length === 0 ? 'Select at least one allowed cohort / batch.' : null) ||
      (form.recruitmentStages.filter((s) => s.isActive).length === 0
        ? 'Configure at least one active recruitment round.'
        : null) ||
      (form.recruitmentStages.some((s) => !s.stageName.trim())
        ? 'Every recruitment round must have a valid name.'
        : null) ||
      requireMinText(form.description, 'Job Description Summary', 5);

    if (validationErr) {
      setModalError(validationErr);
      return;
    }

    setSaving(true);

    try {
      const eligibilityPayload = {
        minCgpa: form.minCgpa,
        maxBacklogs: form.maxBacklogs,
        minTenthPercent: form.minTenthPercent,
        minTwelfthPercent: form.minTwelfthPercent,
        allowedBatches: form.allowedBatches,
        targetDepartment: form.targetDepartment || 'ALL',
        autoEnrollEligible: form.autoEnrollEligible,
        allowAlreadyPlaced: form.allowAlreadyPlaced,
      };

      if (editingDriveId) {
        const updated = await drivesService.update(editingDriveId, {
          title: form.title.trim(),
          roleName: form.roleName.trim(),
          driveType: form.driveType,
          ctcDisplay: form.ctcDisplay.trim(),
          ctcNumericLpa: form.ctcNumericLpa,
          stipendDisplay: form.stipendDisplay.trim() || undefined,
          location: form.location.trim(),
          workMode: form.workMode,
          applicationDeadline: form.applicationDeadline,
          driveDate: form.driveDate,
          eligibility: eligibilityPayload,
          recruitmentStages: form.recruitmentStages.map((s) => ({
            ...s,
            stageName: s.stageName.trim(),
          })),
          description: form.description.trim(),
        });
        setDrives((prev) => prev.map((d) => (d.id === editingDriveId ? updated : d)));
        setModalOpen(false);
        setEditingDriveId(null);
        return;
      }

      let targetCompanyId = form.companyId;
      let targetCompanyName = companies.find((c) => c.id === form.companyId)?.name ?? '';

      if (companyMode === 'new' || !targetCompanyId) {
        const createdCompany = await companiesService.create({
          name: form.newCompanyName.trim(),
          industry: form.newCompanyIndustry.trim() || 'Technology',
          tier: form.ctcNumericLpa >= 18 ? 'super_dream' : form.ctcNumericLpa >= 12 ? 'dream' : 'core',
          website: '',
          hqLocation: form.location.trim(),
          hrContactName: 'Placement HR Contact',
          hrContactEmail: '',
          hrContactPhone: '',
          mouSigned: true,
          status: 'active',
          avgCtcLpa: form.ctcNumericLpa,
          logoUrl: form.newCompanyLogoUrl.trim() || undefined,
        });
        setCompanies((prev) => [createdCompany, ...prev]);
        targetCompanyId = createdCompany.id;
        targetCompanyName = createdCompany.name;
      }

      const created = await drivesService.create({
        companyId: targetCompanyId,
        companyName: targetCompanyName,
        title: form.title.trim(),
        roleName: form.roleName.trim(),
        driveType: form.driveType,
        ctcDisplay: form.ctcDisplay.trim(),
        ctcNumericLpa: form.ctcNumericLpa,
        stipendDisplay: form.stipendDisplay.trim() || undefined,
        location: form.location.trim(),
        workMode: form.workMode,
        status: can('drives:publish') ? 'open' : 'draft',
        applicationDeadline: form.applicationDeadline,
        driveDate: form.driveDate,
        eligibility: eligibilityPayload,
        recruitmentStages: form.recruitmentStages.map((s) => ({
          ...s,
          stageName: s.stageName.trim(),
        })),
        description: form.description.trim(),
        createdBy: user?.fullName ?? 'Admin',
      });

      setDrives((prev) => [created, ...prev]);
      setModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save placement drive slot';
      setModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: DriveStatus) => {
    try {
      const updated = await drivesService.updateStatus(id, status);
      setDrives((prev) => prev.map((d) => (d.id === id ? updated : d)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await drivesService.remove(deleteTarget.id);
      setDrives((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete drive slot');
    } finally {
      setDeleting(false);
    }
  };

  const statusBadge = (status: DriveStatus) => {
    switch (status) {
      case 'open':
        return <Badge variant="success">Open for Students</Badge>;
      case 'ongoing':
        return <Badge variant="info">Ongoing Rounds</Badge>;
      case 'draft':
        return <Badge variant="warning">Draft</Badge>;
      case 'closed':
        return <Badge variant="neutral">Closed</Badge>;
      default:
        return <Badge variant="danger">Cancelled</Badge>;
    }
  };

  const filteredDrives =
    statusFilter === 'ALL' ? drives : drives.filter((d) => d.status === statusFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Placement Drive Management"
        description="Configure campus drives, Eligibility Engine rules, and selection rounds synced with the Student Portal."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {can('companies:write') && (
              <Button size="sm" variant="outline" onClick={() => navigate('/companies')}>
                <Plus className="h-4 w-4" />
                Add Partner Company
              </Button>
            )}
            {can('drives:write') && (
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Create Placement Drive
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(['ALL', 'open', 'ongoing', 'draft', 'closed'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              statusFilter === st
                ? 'border-uai-royal bg-uai-royal text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-uai-royal/40 hover:bg-uai-canvas'
            }`}
          >
            {st === 'ALL' ? `All (${drives.length})` : st.charAt(0).toUpperCase() + st.slice(1)}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filteredDrives.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="h-5 w-5" />}
            title="No placement drives yet"
            description="Use the top-right action buttons to add a partner company or create a campus placement drive with eligibility rules and selection rounds."
          />
        ) : (
          filteredDrives.map((drive) => (
            <Card key={drive.id} className="p-5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {drive.companyLogoUrl && (
                      <img
                        src={drive.companyLogoUrl}
                        alt={`${drive.companyName} logo`}
                        className="h-7 w-7 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                      />
                    )}
                    <span className="inline-flex items-center gap-1.5 text-base font-bold text-uai-navy">
                      {!drive.companyLogoUrl && <Briefcase className="h-4 w-4 text-uai-royal" />}
                      {drive.companyName}
                    </span>
                    <span className="text-sm font-medium text-slate-600">— {drive.title}</span>
                    {statusBadge(drive.status)}
                    <Badge variant="neutral">{drive.driveType.replace('_', ' ')}</Badge>
                  </div>

                  <p className="text-xs text-slate-600">{drive.description}</p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                    <span className="font-semibold text-slate-800">{drive.ctcDisplay}</span>
                    {drive.stipendDisplay && (
                      <span className="font-medium text-uai-royal">Stipend: {drive.stipendDisplay}</span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {drive.location} ({drive.workMode})
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> Deadline: {formatDate(drive.applicationDeadline)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 rounded-md bg-uai-royal-tint px-2 py-1 text-[11px] font-medium text-uai-navy">
                      <Shield className="h-3 w-3 text-uai-royal" />
                      Min CGPA: {drive.eligibility.minCgpa} • Max Backlogs: {drive.eligibility.maxBacklogs}
                      {drive.eligibility.minTenthPercent ? ` • 10th >= ${drive.eligibility.minTenthPercent}%` : ''}
                      {drive.eligibility.minTwelfthPercent ? ` • 12th >= ${drive.eligibility.minTwelfthPercent}%` : ''}
                    </span>
                    <span className="rounded-md bg-uai-green-tint px-2 py-1 text-[11px] font-medium text-uai-green-dark">
                      Batches: {drive.eligibility.allowedBatches.join(', ')}
                    </span>
                    {drive.eligibility.allowAlreadyPlaced && (
                      <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
                        Open to Placed Students
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-3 lg:items-end">
                  <div className="flex gap-5 rounded-xl border border-uai-border bg-white px-4 py-2.5 text-center">
                    <div>
                      <p className="text-base font-bold text-uai-navy">{drive.applicantsCount}</p>
                      <p className="text-[11px] text-slate-500">Applicants</p>
                    </div>
                    <div>
                      <p className="text-base font-bold text-uai-royal">{drive.shortlistedCount}</p>
                      <p className="text-[11px] text-slate-500">Shortlisted</p>
                    </div>
                    <div>
                      <p className="text-base font-bold text-uai-green-dark">{drive.selectedCount}</p>
                      <p className="text-[11px] text-slate-500">Selected</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => navigate(`/drives/${drive.id}`)}>
                      <FolderOpen className="h-3.5 w-3.5" /> Open Slot Workspace
                    </Button>
                    {can('applications:read') && drive.applicantsCount > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        loading={downloadingZipId === drive.id}
                        disabled={downloadingZipId !== null}
                        onClick={() => {
                          setDownloadingZipId(drive.id);
                          setError(null);
                          void drivesService
                            .downloadResumesZip(
                              drive.id,
                              `${drive.companyName}_${drive.title}_resumes.zip`.replace(
                                /[^a-zA-Z0-9._-]+/g,
                                '_'
                              )
                            )
                            .catch((err) =>
                              setError(
                                err instanceof Error ? err.message : 'Failed to download resumes ZIP'
                              )
                            )
                            .finally(() => setDownloadingZipId(null));
                        }}
                      >
                        <Download className="h-3.5 w-3.5" /> Resumes (.zip)
                      </Button>
                    )}
                    {can('drives:write') && (
                      <Button variant="outline" size="sm" onClick={() => openEditModal(drive)}>
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </Button>
                    )}
                    {can('drives:publish') && (
                      <>
                        {drive.status === 'draft' && (
                          <Button size="sm" onClick={() => void handleStatusChange(drive.id, 'open')}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Publish Drive
                          </Button>
                        )}
                        {drive.status === 'open' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleStatusChange(drive.id, 'ongoing')}
                          >
                            Mark Ongoing
                          </Button>
                        )}
                        {(drive.status === 'open' || drive.status === 'ongoing') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleStatusChange(drive.id, 'closed')}
                          >
                            Close Drive
                          </Button>
                        )}
                      </>
                    )}
                    {can('drives:write') && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(drive)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="Delete drive"
                        aria-label={`Delete ${drive.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                  Configured Recruitment Pipeline ({drive.recruitmentStages.filter((s) => s.isActive).length} active rounds):
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {drive.recruitmentStages
                    .slice()
                    .sort((a, b) => a.stageOrder - b.stageOrder)
                    .map((stg, idx) => (
                      <span
                        key={stg.stageId}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          stg.isActive
                            ? 'border-uai-border bg-uai-royal-tint/40 text-uai-navy'
                            : 'border-dashed border-slate-300 text-slate-400 line-through'
                        }`}
                      >
                        <span className="font-bold text-uai-royal">{idx + 1}.</span>
                        {stg.stageName}
                      </span>
                    ))}
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      {/* Create / Edit Drive Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalError(null);
          setModalOpen(false);
        }}
        title={editingDriveId ? 'Edit Placement Drive' : 'Create New Placement Drive'}
        subtitle="Configure company, role, package, work mode, and Eligibility Engine criteria."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {modalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {modalError}
            </div>
          )}
          {!editingDriveId && (
            <div className="rounded-xl border border-uai-border bg-uai-royal-tint/40 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-uai-navy">Recruiting Company</span>
                {companies.length > 0 && (
                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setCompanyMode('existing')}
                      className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                        companyMode === 'existing'
                          ? 'bg-uai-royal text-white'
                          : 'border border-uai-border bg-white text-uai-royal'
                      }`}
                    >
                      Select Existing ({companies.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompanyMode('new')}
                      className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                        companyMode === 'new'
                          ? 'bg-uai-royal text-white'
                          : 'border border-uai-border bg-white text-uai-royal'
                      }`}
                    >
                      + New Company
                    </button>
                  </div>
                )}
              </div>

              {companyMode === 'existing' && companies.length > 0 ? (
                <select
                  required
                  value={form.companyId}
                  onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.industry})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      required
                      value={form.newCompanyName}
                      onChange={(e) => setForm({ ...form, newCompanyName: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      placeholder="Enter Company Name"
                    />
                    <input
                      value={form.newCompanyIndustry}
                      onChange={(e) => setForm({ ...form, newCompanyIndustry: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      placeholder="Industry (e.g., AI / FinTech)"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {form.newCompanyLogoUrl && (
                      <img
                        src={form.newCompanyLogoUrl}
                        alt="New company logo"
                        className="h-8 w-8 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                      />
                    )}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-uai-navy hover:bg-slate-50">
                      <ImageIcon className="h-3.5 w-3.5" />
                      {uploadingCompanyLogo ? 'Uploading...' : 'Upload Company Logo (Optional)'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        disabled={uploadingCompanyLogo}
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setUploadingCompanyLogo(true);
                          try {
                            if (API_CONFIG.useMockApi) {
                              const reader = new FileReader();
                              reader.onload = () => setForm((prev) => ({ ...prev, newCompanyLogoUrl: String(reader.result || '') }));
                              reader.readAsDataURL(file);
                            } else {
                              const up = await mediaService.uploadImage(file, 'companies');
                              setForm((prev) => ({ ...prev, newCompanyLogoUrl: up.publicUrl }));
                            }
                          } catch {
                            setError('Could not upload company logo.');
                          } finally {
                            setUploadingCompanyLogo(false);
                          }
                        }}
                      />
                    </label>
                    {form.newCompanyLogoUrl && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, newCompanyLogoUrl: '' })}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline cursor-pointer"
                      >
                        <X className="h-3 w-3" /> Clear
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Drive Title</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., Campus Hiring 2027"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Role Name</label>
              <input
                required
                value={form.roleName}
                onChange={(e) => setForm({ ...form, roleName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., Software Engineer"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Drive Type</label>
              <select
                value={form.driveType}
                onChange={(e) => setForm({ ...form, driveType: e.target.value as DriveType })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="full_time">Full-Time</option>
                <option value="ppo_internship">Internship + PPO</option>
                <option value="internship">Internship Only</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">CTC Display</label>
              <input
                required
                value={form.ctcDisplay}
                onChange={(e) => setForm({ ...form, ctcDisplay: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Numeric CTC (LPA)</label>
              <input
                type="number"
                min={0}
                max={500}
                step="0.5"
                value={form.ctcNumericLpa}
                onChange={(e) => setForm({ ...form, ctcNumericLpa: parseNumberInput(e.target.value, 0) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Work Mode</label>
              <select
                value={form.workMode}
                onChange={(e) =>
                  setForm({ ...form, workMode: e.target.value as 'onsite' | 'hybrid' | 'remote' })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="onsite">Onsite</option>
                <option value="hybrid">Hybrid</option>
                <option value="remote">Remote</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Location</label>
              <input
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {(form.driveType === 'internship' || form.driveType === 'ppo_internship') && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Internship Stipend (optional)
              </label>
              <input
                value={form.stipendDisplay}
                onChange={(e) => setForm({ ...form, stipendDisplay: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., ₹50,000 / month"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Min CGPA</label>
              <input
                type="number"
                min={0}
                max={10}
                step="0.1"
                value={form.minCgpa}
                onChange={(e) => setForm({ ...form, minCgpa: parseNumberInput(e.target.value, 0) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Max Backlogs</label>
              <input
                type="number"
                min={0}
                max={20}
                step={1}
                value={form.maxBacklogs}
                onChange={(e) => setForm({ ...form, maxBacklogs: parseNumberInput(e.target.value, 0) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Min 10th %</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                placeholder="Optional"
                value={form.minTenthPercent ?? ''}
                onChange={(e) => setForm({ ...form, minTenthPercent: parseOptionalNumberInput(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Min 12th %</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                placeholder="Optional"
                value={form.minTwelfthPercent ?? ''}
                onChange={(e) => setForm({ ...form, minTwelfthPercent: parseOptionalNumberInput(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Application Deadline</label>
              <input
                type="date"
                value={form.applicationDeadline}
                onChange={(e) => setForm({ ...form, applicationDeadline: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Drive Date</label>
              <input
                type="date"
                value={form.driveDate}
                onChange={(e) => setForm({ ...form, driveDate: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Allowed Cohorts / Batches (from Admin Settings)
            </label>
            <div className="flex flex-wrap gap-2">
              {batches.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => toggleBatch(b)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    form.allowedBatches.includes(b)
                      ? 'border-uai-royal bg-uai-royal-tint text-uai-royal'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Target Department Filter</label>
            <select
              value={form.targetDepartment}
              onChange={(e) => setForm({ ...form, targetDepartment: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="ALL">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.autoEnrollEligible}
              onChange={(e) => setForm({ ...form, autoEnrollEligible: e.target.checked })}
            />
            Auto-enroll all eligible students from selected cohorts/department into Round 1
          </label>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.allowAlreadyPlaced}
              onChange={(e) => setForm({ ...form, allowAlreadyPlaced: e.target.checked })}
            />
            Allow already-placed students to apply (Dream / Upgrade policy)
          </label>

          <RecruitmentStagesEditor
            driveId={editingDriveId ?? 'draft'}
            stages={form.recruitmentStages}
            onChange={(nextStages: RecruitmentStage[]) =>
              setForm((prev) => ({ ...prev, recruitmentStages: nextStages }))
            }
          />

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Job Description Summary</label>
            <textarea
              rows={2}
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Role responsibilities, tech stack, and eligibility notes..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>{editingDriveId ? 'Save Changes' : 'Create Drive'}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        loading={deleting}
        title="Delete Placement Drive Slot"
        message={`Delete "${deleteTarget?.title ?? ''}" and all enrolled student applications? This cannot be undone.`}
        confirmLabel="Delete Drive"
      />
    </div>
  );
}
