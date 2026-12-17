import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Download,
  Filter,
  Plus,
  Search,
  XCircle,
} from 'lucide-react';
import {
  type Application,
  type ApplicationStatus,
  type BatchCohort,
  type PlacementDrive,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import { applicationsService, drivesService } from '@/services/api';
import { exportToCsv, formatDate } from '@/utils/formatters';
import { parseNumberInput, requireMinText, validateNumberBounds } from '@/utils/validation';
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader, PaginationBar } from '@/components/ui';

export function ApplicationsPage() {
  const { can } = useAuth();
  const { batches } = useSystemConfig();
  const [applications, setApplications] = useState<Application[]>([]);
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<string | null>(null);
  const [driveFilter, setDriveFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);

  const [form, setForm] = useState({
    driveId: '',
    customCompanyName: '',
    customDriveTitle: '',
    studentName: '',
    studentRollNumber: '',
    studentBatch: (batches[0] || '1st Year') as BatchCohort,
    studentCgpa: 8.0,
    activeBacklogs: 0,
  });

  useEffect(() => {
    drivesService
      .list()
      .then((dr) => {
        setDrives(dr);
        if (dr[0]) setForm((f) => ({ ...f, driveId: dr[0].id }));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load drives'));
  }, []);

  const loadApps = async () => {
    try {
      setError(null);
      const data = await applicationsService.list(driveFilter, statusFilter);
      setApplications(data);
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load applications');
    }
  };

  useEffect(() => {
    void loadApps();
  }, [driveFilter, statusFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setModalError(null);
    const selectedDrive = drives.find((d) => d.id === form.driveId);
    if (!selectedDrive) {
      setModalError('Please select an existing placement drive slot before adding an application.');
      return;
    }
    const validationErr =
      requireMinText(form.studentName, 'Student Name', 2) ||
      requireMinText(form.studentRollNumber, 'Roll Number', 3) ||
      validateNumberBounds(form.studentCgpa, 'CGPA', 0, 10) ||
      validateNumberBounds(form.activeBacklogs, 'Backlogs', 0, 20, { integer: true });
    if (validationErr) {
      setModalError(validationErr);
      return;
    }
    setSaving(true);

    let eligibilityPassed = true;
    let eligibilityFailReason: string | undefined;
    const reasons: string[] = [];
    if (form.studentCgpa < selectedDrive.eligibility.minCgpa) {
      reasons.push(`CGPA ${form.studentCgpa} < ${selectedDrive.eligibility.minCgpa}`);
    }
    if (form.activeBacklogs > selectedDrive.eligibility.maxBacklogs) {
      reasons.push(`Backlogs ${form.activeBacklogs} > ${selectedDrive.eligibility.maxBacklogs}`);
    }
    if (
      selectedDrive.eligibility.allowedBatches.length > 0 &&
      !selectedDrive.eligibility.allowedBatches.includes(form.studentBatch)
    ) {
      reasons.push(`Batch ${form.studentBatch} not in allowed batches`);
    }
    if (reasons.length > 0) {
      eligibilityPassed = false;
      eligibilityFailReason = reasons.join('; ');
    }

    setError(null);
    try {
      const created = await applicationsService.create({
        driveId: selectedDrive.id,
        driveTitle: selectedDrive.title,
        companyName: selectedDrive.companyName,
        studentName: form.studentName.trim(),
        studentRollNumber: form.studentRollNumber.trim(),
        studentBatch: form.studentBatch,
        studentCgpa: form.studentCgpa,
        currentRound:
          selectedDrive.recruitmentStages.find((s) => s.isActive)?.stageName ?? 'Eligibility Screening',
        eligibilityPassed,
        eligibilityFailReason,
      });

      setApplications((prev) => [created, ...prev]);
      setCreateOpen(false);
      setForm((prev) => ({
        ...prev,
        customCompanyName: '',
        customDriveTitle: '',
        studentName: '',
        studentRollNumber: '',
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create application';
      setModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const companyGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        companyName: string;
        companyLogoUrl?: string;
        drives: PlacementDrive[];
        apps: Application[];
      }
    >();

    for (const d of drives) {
      const key = d.companyName.trim() || 'Other Company';
      const entry = map.get(key) ?? {
        companyName: key,
        companyLogoUrl: d.companyLogoUrl,
        drives: [],
        apps: [],
      };
      if (!entry.companyLogoUrl && d.companyLogoUrl) entry.companyLogoUrl = d.companyLogoUrl;
      entry.drives.push(d);
      map.set(key, entry);
    }

    for (const a of applications) {
      const key = a.companyName.trim() || 'Other Company';
      const entry = map.get(key) ?? {
        companyName: key,
        companyLogoUrl: undefined,
        drives: [],
        apps: [],
      };
      entry.apps.push(a);
      map.set(key, entry);
    }

    return Array.from(map.values()).sort((a, b) => a.companyName.localeCompare(b.companyName));
  }, [drives, applications]);

  const activeCompanyGroup = useMemo(
    () => (selectedCompany ? companyGroups.find((g) => g.companyName === selectedCompany) ?? null : null),
    [companyGroups, selectedCompany]
  );

  const visibleCompanyDrives = useMemo(() => {
    if (!activeCompanyGroup) return [];
    return activeCompanyGroup.drives;
  }, [activeCompanyGroup]);

  const filteredCompanyGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companyGroups;
    return companyGroups.filter(
      (g) =>
        g.companyName.toLowerCase().includes(q) ||
        g.drives.some((d) => d.title.toLowerCase().includes(q) || d.roleName.toLowerCase().includes(q)) ||
        g.apps.some(
          (a) =>
            a.studentName.toLowerCase().includes(q) ||
            a.studentRollNumber.toLowerCase().includes(q)
        )
    );
  }, [companyGroups, search]);

  const filteredApplications = useMemo(() => {
    const base = selectedCompany
      ? applications.filter((a) => a.companyName.trim() === selectedCompany)
      : applications;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (a) =>
        a.studentName.toLowerCase().includes(q) ||
        a.studentRollNumber.toLowerCase().includes(q) ||
        a.companyName.toLowerCase().includes(q) ||
        a.driveTitle.toLowerCase().includes(q) ||
        a.currentRound.toLowerCase().includes(q)
    );
  }, [applications, search, selectedCompany]);

  const pagedApplications = useMemo(
    () => filteredApplications.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredApplications, page]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    if (selectedIds.length === filteredApplications.length && filteredApplications.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredApplications.map((a) => a.id));
    }
  };

  const handleBulkAction = async (status: ApplicationStatus) => {
    if (!selectedIds.length || saving) return;
    setError(null);
    setSaving(true);
    try {
      await applicationsService.bulkUpdateStatus(
        selectedIds,
        status,
        status === 'shortlisted' ? 'Shortlisted by Admin' : undefined
      );
      await loadApps();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk application update failed');
    } finally {
      setSaving(false);
      setConfirmRejectOpen(false);
    }
  };

  const statusBadge = (status: ApplicationStatus) => {
    switch (status) {
      case 'offered':
        return <Badge variant="success">Offered</Badge>;
      case 'shortlisted':
      case 'in_process':
        return <Badge variant="info">{status === 'shortlisted' ? 'Shortlisted' : 'In Process'}</Badge>;
      case 'eligible':
      case 'applied':
        return <Badge variant="neutral">{status === 'eligible' ? 'Eligible' : 'Applied'}</Badge>;
      case 'ineligible':
      case 'rejected':
        return <Badge variant="danger">{status === 'ineligible' ? 'Ineligible' : 'Rejected'}</Badge>;
      default:
        return <Badge variant="warning">Withdrawn</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Application Management"
        description="Applications segregated company-wise with automated Eligibility Engine screening and bulk shortlist controls."
        actions={
          <>
            {selectedCompany && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedCompany(null);
                  setDriveFilter('ALL');
                  setSelectedIds([]);
                  setPage(1);
                }}
              >
                <ArrowLeft className="h-4 w-4" />
                All Companies ({companyGroups.length})
              </Button>
            )}
            {selectedCompany &&
              (() => {
                const targetDrive =
                  driveFilter !== 'ALL'
                    ? visibleCompanyDrives.find((d) => d.id === driveFilter)
                    : visibleCompanyDrives.length === 1
                    ? visibleCompanyDrives[0]
                    : undefined;
                if (!targetDrive) return null;
                return (
                  <Button
                    variant="outline"
                    size="sm"
                    loading={downloadingZip}
                    disabled={downloadingZip}
                    onClick={() => {
                      setDownloadingZip(true);
                      setError(null);
                      void drivesService
                        .downloadResumesZip(
                          targetDrive.id,
                          `${targetDrive.companyName}_${targetDrive.title}_resumes.zip`.replace(
                            /[^a-zA-Z0-9._-]+/g,
                            '_'
                          )
                        )
                        .catch((err) =>
                          setError(err instanceof Error ? err.message : 'Failed to download resumes ZIP')
                        )
                        .finally(() => setDownloadingZip(false));
                    }}
                  >
                    <Download className="h-4 w-4" />
                    Download Resumes (.zip)
                  </Button>
                );
              })()}
            {filteredApplications.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  exportToCsv(
                    selectedCompany
                      ? `applications-${selectedCompany.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`
                      : 'connectx-applications.csv',
                    filteredApplications.map((a) => ({
                      RollNumber: a.studentRollNumber,
                      Student: a.studentName,
                      Batch: a.studentBatch,
                      CGPA: a.studentCgpa,
                      Company: a.companyName,
                      Drive: a.driveTitle,
                      Status: a.status,
                      CurrentRound: a.currentRound,
                      Eligible: a.eligibilityPassed,
                    }))
                  )
                }
              >
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            )}
            {can('applications:moderate') && (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Record Application
              </Button>
            )}
          </>
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {!selectedCompany ? (
        /* ================================================================
           COMPANY-WISE SEGREGATED FOLDERS VIEW
           ================================================================ */
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search company, slot role, or student name/roll..."
                  aria-label="Search company applications"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as ApplicationStatus | 'ALL');
                  setPage(1);
                }}
                aria-label="Filter by application status"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">All Statuses</option>
                <option value="applied">Applied</option>
                <option value="eligible">Eligible</option>
                <option value="shortlisted">Shortlisted</option>
                <option value="in_process">In Process</option>
                <option value="offered">Offered</option>
                <option value="ineligible">Ineligible</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </Card>

          {filteredCompanyGroups.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-5 w-5" />}
              title="No matching companies or applications"
              description="Once students apply to company placement slots, applications appear grouped neatly under each company."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredCompanyGroups.map((group) => {
                const pendingCount = group.apps.filter((a) =>
                  ['applied', 'eligible'].includes(a.status)
                ).length;
                const shortlistedCount = group.apps.filter((a) =>
                  ['shortlisted', 'in_process'].includes(a.status)
                ).length;
                const offeredCount = group.apps.filter((a) => a.status === 'offered').length;
                const rejectedCount = group.apps.filter((a) =>
                  ['ineligible', 'rejected'].includes(a.status)
                ).length;

                return (
                  <Card
                    key={group.companyName}
                    className="flex flex-col justify-between p-5 transition hover:border-uai-royal/40"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {group.companyLogoUrl ? (
                            <img
                              src={group.companyLogoUrl}
                              alt={`${group.companyName} logo`}
                              className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-uai-royal-tint text-uai-royal">
                              <Building2 className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-bold text-uai-navy">
                              {group.companyName}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {group.drives.length} placement slot{group.drives.length === 1 ? '' : 's'} •{' '}
                              {group.apps.length} total application{group.apps.length === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>
                        <Badge variant={group.apps.length > 0 ? 'info' : 'neutral'}>
                          {group.apps.length} Apps
                        </Badge>
                      </div>

                      {group.drives.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {group.drives.map((d) => (
                            <span
                              key={d.id}
                              className="rounded-md border border-uai-border bg-uai-canvas px-2 py-0.5 text-[11px] font-medium text-slate-700"
                            >
                              {d.title} ({group.apps.filter((a) => a.driveId === d.id).length})
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-4 gap-2 rounded-xl border border-uai-border/70 bg-slate-50/70 p-2.5 text-center text-xs">
                        <div>
                          <p className="font-bold text-uai-navy">{pendingCount}</p>
                          <p className="text-[10px] text-slate-500">New/Eligible</p>
                        </div>
                        <div>
                          <p className="font-bold text-uai-royal">{shortlistedCount}</p>
                          <p className="text-[10px] text-slate-500">Shortlisted</p>
                        </div>
                        <div>
                          <p className="font-bold text-uai-green-dark">{offeredCount}</p>
                          <p className="text-[10px] text-slate-500">Offered</p>
                        </div>
                        <div>
                          <p className="font-bold text-rose-600">{rejectedCount}</p>
                          <p className="text-[10px] text-slate-500">Rejected</p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
                      <Button
                        size="sm"
                        onClick={() => {
                          setSelectedCompany(group.companyName);
                          setDriveFilter('ALL');
                          setSelectedIds([]);
                          setPage(1);
                        }}
                      >
                        Open {group.companyName} Applications <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ================================================================
           COMPANY-SPECIFIC SEGREGATED APPLICATIONS TABLE
           ================================================================ */
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 mb-3">
              <div className="flex items-center gap-3">
                {activeCompanyGroup?.companyLogoUrl ? (
                  <img
                    src={activeCompanyGroup.companyLogoUrl}
                    alt={`${selectedCompany} logo`}
                    className="h-9 w-9 rounded-lg border border-slate-200 bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-uai-royal-tint text-uai-royal">
                    <Building2 className="h-4 w-4" />
                  </div>
                )}
                <div>
                  <h2 className="text-sm font-bold text-uai-navy">{selectedCompany} — Candidate Applications</h2>
                  <p className="text-xs text-slate-500">
                    Showing only applications submitted to {selectedCompany} slots
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {companyGroups.map((g) => (
                  <button
                    key={g.companyName}
                    type="button"
                    onClick={() => {
                      setSelectedCompany(g.companyName);
                      setDriveFilter('ALL');
                      setSelectedIds([]);
                      setPage(1);
                    }}
                    className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition ${
                      selectedCompany === g.companyName
                        ? 'border-uai-navy bg-uai-navy text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {g.companyName} ({g.apps.length})
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search student or roll no..."
                    aria-label="Search applications"
                    className="rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm"
                  />
                </div>

                {visibleCompanyDrives.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Filter className="h-4 w-4 text-slate-400" />
                    <select
                      value={driveFilter}
                      onChange={(e) => {
                        setDriveFilter(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Filter by placement drive"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="ALL">All {selectedCompany} Slots</option>
                      {visibleCompanyDrives.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title} — {d.roleName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as ApplicationStatus | 'ALL');
                    setPage(1);
                  }}
                  aria-label="Filter by application status"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="applied">Applied</option>
                  <option value="eligible">Eligible</option>
                  <option value="shortlisted">Shortlisted</option>
                  <option value="in_process">In Process</option>
                  <option value="offered">Offered</option>
                  <option value="ineligible">Ineligible</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              {can('applications:moderate') && selectedIds.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600">
                    {selectedIds.length} selected
                  </span>
                  <Button size="sm" loading={saving} onClick={() => void handleBulkAction('shortlisted')}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Shortlist Selected
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={saving}
                    onClick={() => setConfirmRejectOpen(true)}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </Button>
                </div>
              )}
            </div>
          </Card>

      <Card className="overflow-hidden">
        {filteredApplications.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Filter className="h-5 w-5" />}
              title="No matching applications found"
              description="Student applications from the Student Portal or manual entries added via the top-right button will appear here."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-uai-border bg-uai-canvas text-xs font-semibold uppercase tracking-wider text-uai-navy">
                  <tr>
                    <th className="w-10 px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={
                          selectedIds.length === filteredApplications.length &&
                          filteredApplications.length > 0
                        }
                        onChange={toggleAll}
                        aria-label="Select all applications"
                        className="rounded border-slate-300 text-uai-royal"
                      />
                    </th>
                    <th className="px-4 py-3.5">Candidate</th>
                    <th className="px-4 py-3.5">Drive & Company</th>
                    <th className="px-4 py-3.5">Eligibility Engine</th>
                    <th className="px-4 py-3.5">Current Round</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Applied</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedApplications.map((app) => (
                  <tr key={app.id} className="hover:bg-uai-canvas/60">
                    <td className="px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(app.id)}
                        onChange={() => toggleSelect(app.id)}
                        className="rounded border-slate-300 text-uai-royal"
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-uai-navy">{app.studentName}</p>
                      <p className="text-xs text-slate-500">
                        {app.studentRollNumber} • Batch {app.studentBatch} • CGPA {app.studentCgpa}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-uai-navy">{app.companyName}</p>
                      <p className="text-xs text-slate-500">{app.driveTitle}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      {app.eligibilityPassed ? (
                        <span className="font-medium text-uai-green-dark">Passed All Checks</span>
                      ) : (
                        <span className="text-rose-600">{app.eligibilityFailReason ?? 'Failed'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">{app.currentRound}</td>
                    <td className="px-4 py-3.5">{statusBadge(app.status)}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">{formatDate(app.appliedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            total={filteredApplications.length}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="applications"
          />
        </>
        )}
      </Card>
      </>
      )}

      <Modal
        open={createOpen}
        onClose={() => {
          setModalError(null);
          setCreateOpen(false);
        }}
        title="Record Student Application"
        subtitle="Automatically evaluates Eligibility Engine criteria when linked to a drive."
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-sm">
          {modalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {modalError}
            </div>
          )}
          {drives.length > 0 ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Placement Drive</label>
              <select
                required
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
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Company Name</label>
                <input
                  required
                  value={form.customCompanyName}
                  onChange={(e) => setForm({ ...form, customCompanyName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Drive Title</label>
                <input
                  required
                  value={form.customDriveTitle}
                  onChange={(e) => setForm({ ...form, customDriveTitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Student Name</label>
              <input
                required
                value={form.studentName}
                onChange={(e) => setForm({ ...form, studentName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Roll Number</label>
              <input
                required
                value={form.studentRollNumber}
                onChange={(e) => setForm({ ...form, studentRollNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Year Batch</label>
              <select
                value={form.studentBatch}
                onChange={(e) => setForm({ ...form, studentBatch: e.target.value as BatchCohort })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {batches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">CGPA</label>
              <input
                type="number"
                min={0}
                max={10}
                step="0.01"
                value={form.studentCgpa}
                onChange={(e) => setForm({ ...form, studentCgpa: parseNumberInput(e.target.value, 0) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Backlogs</label>
              <input
                type="number"
                min={0}
                max={20}
                step={1}
                value={form.activeBacklogs}
                onChange={(e) => setForm({ ...form, activeBacklogs: parseNumberInput(e.target.value, 0) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>Save Application</Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={confirmRejectOpen}
        onClose={() => setConfirmRejectOpen(false)}
        onConfirm={() => handleBulkAction('rejected')}
        loading={saving}
        title="Reject Selected Applications"
        message={`Mark ${selectedIds.length} selected candidate application(s) as rejected? Rejection notifications will trigger according to active email rules.`}
        confirmLabel="Reject Selected"
      />
    </div>
  );
}
