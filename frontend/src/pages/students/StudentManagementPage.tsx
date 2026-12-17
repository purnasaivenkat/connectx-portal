import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { PlacementStatus, StudentRecord, VerificationStatus } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import { studentsService, type BulkImportSummary } from '@/services/api';
import { exportToCsv, formatDate } from '@/utils/formatters';
import {
  isValidEmail,
  isValidHttpUrl,
  isValidPhone,
  parseNumberInput,
  requireMinText,
  validateNumberBounds,
} from '@/utils/validation';
import {
  Badge,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  Modal,
  PageHeader,
  PdfPreviewModal,
  isSafeHttpPdfUrl,
} from '@/components/ui';

export function StudentManagementPage() {
  const { can } = useAuth();
  const { batches, departments, studentProfileFields, lastRealtimeTick } = useSystemConfig();

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;
  const [deleteTarget, setDeleteTarget] = useState<StudentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [search]);
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [verificationFilter, setVerificationFilter] = useState<VerificationStatus | 'ALL'>('ALL');
  const [placementFilter, setPlacementFilter] = useState<PlacementStatus | 'ALL'>('ALL');

  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; fileName: string; url: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StudentRecord | null>(null);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [resetPwTarget, setResetPwTarget] = useState<StudentRecord | null>(null);

  const [createForm, setCreateForm] = useState({
    rollNumber: '',
    fullName: '',
    email: '',
    phone: '',
    batch: batches[0] || '1st Year',
    department: departments[0] || 'Computer Science & AI',
    section: 'A',
    cgpa: 8.0,
    activeBacklogs: 0,
    tenthPercent: 85,
    twelfthPercent: 85,
    skillsText: '',
    password: '',
    verificationStatus: 'verified' as VerificationStatus,
    customValues: {} as Record<string, string>,
  });

  const [editForm, setEditForm] = useState({
    fullName: '',
    phone: '',
    batch: '',
    department: '',
    section: '',
    cgpa: 0,
    activeBacklogs: 0,
    tenthPercent: 0,
    twelfthPercent: 0,
    skillsText: '',
    verificationStatus: 'pending' as VerificationStatus,
    placementStatus: 'unplaced' as PlacementStatus,
    placedCompanyName: '',
    placedPackageLpa: '',
    customValues: {} as Record<string, string>,
  });

  // Excel & Paste Import States
  const [importTargetBatch, setImportTargetBatch] = useState<string>(batches[0] || '1st Year');
  const [importDept, setImportDept] = useState<string>(departments[0] || 'Computer Science & AI');
  const [overrideBatch, setOverrideBatch] = useState(true);
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [importResult, setImportResult] = useState<BulkImportSummary | null>(null);

  // Reset Password State
  const [newStudentPw, setNewStudentPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);

  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const flashNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4000);
  };

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await studentsService.list({
        search: debouncedSearch,
        batch: batchFilter,
        department: departmentFilter,
        verificationStatus: verificationFilter,
        placementStatus: placementFilter,
      });
      setStudents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch student directory');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, batchFilter, departmentFilter, verificationFilter, placementFilter]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents, lastRealtimeTick]);

  // Keep default modal selectors synced to Settings batches & departments
  useEffect(() => {
    setImportTargetBatch((prev) => (batches.includes(prev) ? prev : batches[0] || '1st Year'));
    setImportDept((prev) => (departments.includes(prev) ? prev : departments[0] || 'Computer Science & AI'));
  }, [batches, departments]);

  const batchPillList = useMemo(() => {
    const legacyExtras = Array.from(
      new Set(students.map((s) => s.batch).filter((b) => b && !batches.includes(b)))
    );
    return [...batches, ...legacyExtras, 'ALL'];
  }, [batches, students]);

  const openCreateModal = () => {
    const preselectedBatch = batchFilter !== 'ALL' ? batchFilter : batches[0] || '1st Year';
    const preselectedDept = departmentFilter !== 'ALL' ? departmentFilter : departments[0] || 'Computer Science & AI';
    setCreateForm({
      rollNumber: '',
      fullName: '',
      email: '',
      phone: '',
      batch: preselectedBatch,
      department: preselectedDept,
      section: 'A',
      cgpa: 8.0,
      activeBacklogs: 0,
      tenthPercent: 85,
      twelfthPercent: 85,
      skillsText: '',
      password: '',
      verificationStatus: 'verified',
      customValues: {},
    });
    setCreateOpen(true);
  };

  const openEditModal = (stu: StudentRecord) => {
    const customValues: Record<string, string> = {};
    for (const f of studentProfileFields) {
      if (f.key === 'githubUrl') customValues[f.key] = stu.githubUrl || '';
      else if (f.key === 'linkedinUrl') customValues[f.key] = stu.linkedinUrl || '';
      else customValues[f.key] = String(stu.customFields?.[f.key] ?? '');
    }
    setEditForm({
      fullName: stu.fullName,
      phone: stu.phone || '',
      batch: stu.batch,
      department: stu.department || stu.branch || departments[0] || 'Computer Science & AI',
      section: stu.section || '',
      cgpa: stu.cgpa,
      activeBacklogs: stu.activeBacklogs,
      tenthPercent: stu.tenthPercent,
      twelfthPercent: stu.twelfthPercent,
      skillsText: stu.skills.join(', '),
      verificationStatus: stu.verificationStatus,
      placementStatus: stu.placementStatus,
      placedCompanyName: stu.placedCompanyName || '',
      placedPackageLpa: stu.placedPackageLpa ? String(stu.placedPackageLpa) : '',
      customValues,
    });
    setEditTarget(stu);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setModalError(null);

    const { githubUrl, linkedinUrl, ...restCustom } = createForm.customValues;
    const validationErr =
      requireMinText(createForm.rollNumber, 'Roll Number', 3) ||
      requireMinText(createForm.fullName, 'Full Name', 2) ||
      (!isValidEmail(createForm.email) ? 'University Email must be a valid email address.' : null) ||
      (createForm.phone.trim() && !isValidPhone(createForm.phone)
        ? 'Phone number must contain 7 to 15 digits.'
        : null) ||
      validateNumberBounds(Number(createForm.cgpa), 'CGPA', 0, 10) ||
      validateNumberBounds(Number(createForm.activeBacklogs), 'Active Backlogs', 0, 20, { integer: true }) ||
      validateNumberBounds(Number(createForm.tenthPercent), '10th %', 0, 100) ||
      validateNumberBounds(Number(createForm.twelfthPercent), '12th %', 0, 100) ||
      (createForm.password && createForm.password.length < 8
        ? 'Password must be at least 8 characters if specified.'
        : null) ||
      (githubUrl?.trim() && !isValidHttpUrl(githubUrl) ? 'GitHub URL must start with http:// or https://.' : null) ||
      (linkedinUrl?.trim() && !isValidHttpUrl(linkedinUrl)
        ? 'LinkedIn URL must start with http:// or https://.'
        : null);
    if (validationErr) {
      setModalError(validationErr);
      return;
    }

    setSaving(true);
    try {
      const created = await studentsService.create({
        rollNumber: createForm.rollNumber.trim().toUpperCase(),
        fullName: createForm.fullName.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim(),
        batch: createForm.batch,
        department: createForm.department,
        branch: createForm.department,
        section: createForm.section.trim(),
        cgpa: Number(createForm.cgpa),
        activeBacklogs: Number(createForm.activeBacklogs),
        tenthPercent: Number(createForm.tenthPercent),
        twelfthPercent: Number(createForm.twelfthPercent),
        skills: createForm.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        githubUrl: githubUrl?.trim() || undefined,
        linkedinUrl: linkedinUrl?.trim() || undefined,
        customFields: restCustom,
        verificationStatus: createForm.verificationStatus,
        placementStatus: 'unplaced',
        ...(createForm.password ? { password: createForm.password } : {}),
      } as any);
      setCreateOpen(false);
      if (batchFilter !== 'ALL' && batchFilter !== created.batch) {
        setBatchFilter(created.batch);
      } else {
        setStudents((prev) => [created, ...prev]);
      }
      flashNotice(`Added student ${created.rollNumber} to ${created.batch}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create student record';
      setModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget || saving) return;
    setError(null);
    setModalError(null);

    const { githubUrl, linkedinUrl, ...restCustom } = editForm.customValues;
    const validationErr =
      requireMinText(editForm.fullName, 'Full Name', 2) ||
      (editForm.phone.trim() && !isValidPhone(editForm.phone)
        ? 'Phone number must contain 7 to 15 digits.'
        : null) ||
      validateNumberBounds(Number(editForm.cgpa), 'CGPA', 0, 10) ||
      validateNumberBounds(Number(editForm.activeBacklogs), 'Active Backlogs', 0, 20, { integer: true }) ||
      validateNumberBounds(Number(editForm.tenthPercent), '10th %', 0, 100) ||
      validateNumberBounds(Number(editForm.twelfthPercent), '12th %', 0, 100) ||
      (editForm.placedPackageLpa.trim()
        ? validateNumberBounds(Number(editForm.placedPackageLpa), 'Placed Package (LPA)', 0, 500)
        : null) ||
      (githubUrl?.trim() && !isValidHttpUrl(githubUrl) ? 'GitHub URL must start with http:// or https://.' : null) ||
      (linkedinUrl?.trim() && !isValidHttpUrl(linkedinUrl)
        ? 'LinkedIn URL must start with http:// or https://.'
        : null);
    if (validationErr) {
      setModalError(validationErr);
      return;
    }

    setSaving(true);
    try {
      const updated = await studentsService.updateRecord(editTarget.id, {
        fullName: editForm.fullName.trim(),
        phone: editForm.phone.trim(),
        batch: editForm.batch,
        department: editForm.department,
        branch: editForm.department,
        section: editForm.section.trim(),
        cgpa: Number(editForm.cgpa),
        activeBacklogs: Number(editForm.activeBacklogs),
        tenthPercent: Number(editForm.tenthPercent),
        twelfthPercent: Number(editForm.twelfthPercent),
        skills: editForm.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        verificationStatus: editForm.verificationStatus,
        placementStatus: editForm.placementStatus,
        placedCompanyName: editForm.placedCompanyName.trim() || undefined,
        placedPackageLpa: editForm.placedPackageLpa.trim() ? Number(editForm.placedPackageLpa) : undefined,
        githubUrl: githubUrl?.trim() || undefined,
        linkedinUrl: linkedinUrl?.trim() || undefined,
        customFields: restCustom,
      });
      setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      if (selectedStudent?.id === updated.id) setSelectedStudent(updated);
      setEditTarget(null);
      flashNotice(`Updated ${updated.rollNumber} (${updated.fullName}).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update student record';
      setModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async (student: StudentRecord, nextStatus: VerificationStatus) => {
    setError(null);
    try {
      const updated = await studentsService.updateVerification(student.id, nextStatus);
      setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      if (selectedStudent?.id === updated.id) setSelectedStudent(updated);
      flashNotice(`Marked ${student.rollNumber} as ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update verification status');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || deleting) return;
    setError(null);
    setDeleting(true);
    try {
      await studentsService.remove(deleteTarget.id);
      setStudents((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      if (selectedStudent?.id === deleteTarget.id) setSelectedStudent(null);
      flashNotice(`Removed ${deleteTarget.rollNumber}.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete student');
    } finally {
      setDeleting(false);
    }
  };

  const handleExcelUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!excelFile) return;
    setSaving(true);
    setError(null);
    setImportResult(null);
    try {
      const res = await studentsService.uploadSpreadsheet(
        excelFile,
        importTargetBatch,
        overrideBatch,
        importDept
      );
      setImportResult(res);
      setBatchFilter(res.targetBatch);
      await loadStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spreadsheet upload failed');
    } finally {
      setSaving(false);
    }
  };

  const handlePasteBulkImport = async (e: FormEvent) => {
    e.preventDefault();
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const rows: Array<Record<string, unknown>> = [];
    for (let i = 0; i < lines.length; i += 1) {
      const parts = lines[i].split(/\t|,/).map((c) => c.trim());
      if (i === 0 && /roll/i.test(parts[0])) continue; // skip header row cleanly
      if (!parts[0] || !parts[1]) continue;
      rows.push({
        rollNumber: parts[0],
        fullName: parts[1],
        email: parts[2] || undefined,
        section: parts[3] || undefined,
        cgpa: parts[4] ? Number(parts[4]) : undefined,
        activeBacklogs: parts[5] !== undefined && parts[5] !== '' ? Number(parts[5]) : undefined,
        tenthPercent: parts[6] !== undefined && parts[6] !== '' ? Number(parts[6]) : undefined,
        twelfthPercent: parts[7] !== undefined && parts[7] !== '' ? Number(parts[7]) : undefined,
        password: parts[8] || undefined,
      });
    }

    if (rows.length === 0) {
      setError('No valid rows found. Format: roll_number, full_name, email, section, cgpa, active_backlogs, tenth_percent, twelfth_percent');
      return;
    }

    setSaving(true);
    setError(null);
    setImportResult(null);
    try {
      const res = await studentsService.bulkImport(rows, importTargetBatch, true, importDept);
      setImportResult(res);
      setBatchFilter(res.targetBatch);
      await loadStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk paste import failed');
    } finally {
      setSaving(false);
    }
  };

  const handleResetStudentPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetPwTarget || newStudentPw.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await studentsService.resetPassword(resetPwTarget.id, newStudentPw);
      setResetPwTarget(null);
      setNewStudentPw('');
      flashNotice(`Password reset for ${resetPwTarget.rollNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setSaving(false);
    }
  };

  const verifiedCount = students.filter((s) => s.verificationStatus === 'verified').length;
  const pendingCount = students.filter((s) => s.verificationStatus === 'pending').length;
  const placedCount = students.filter(
    (s) => s.placementStatus === 'placed_dream' || s.placementStatus === 'placed_core'
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batch-Wise Student Directory"
        description="Manage student profiles across admin-configured batches/cohorts, download Excel starter templates, bulk-enroll cohorts, and inspect coding links & PDF resumes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {can('students:write') && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void studentsService
                      .downloadTemplate()
                      .catch((err) => setError(err instanceof Error ? err.message : 'Template download failed'))
                  }
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Excel Template
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setImportResult(null);
                    setExcelFile(null);
                    setExcelModalOpen(true);
                  }}
                >
                  <Upload className="h-4 w-4" />
                  Import Excel / CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setImportResult(null);
                    setPasteModalOpen(true);
                  }}
                >
                  <ClipboardPaste className="h-4 w-4" />
                  Paste List
                </Button>
              </>
            )}
            {can('students:export') && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  exportToCsv(
                    `connectx-students-${batchFilter.replace(/[^a-z0-9]/gi, '_')}.csv`,
                    students.map((s) => ({
                      RollNumber: s.rollNumber,
                      Name: s.fullName,
                      Email: s.email,
                      Batch: s.batch,
                      Department: s.department || s.branch || '',
                      Section: s.section || '',
                      CGPA: s.cgpa,
                      Backlogs: s.activeBacklogs,
                      TenthPercent: s.tenthPercent,
                      TwelfthPercent: s.twelfthPercent,
                      Verification: s.verificationStatus,
                      Placement: s.placementStatus,
                      PlacedCompany: s.placedCompanyName ?? '',
                      PackageLPA: s.placedPackageLpa ?? '',
                    }))
                  )
                }
              >
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            )}
            {can('students:write') && (
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Add Student
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-uai-navy">
          <CheckCircle2 className="h-4 w-4 text-uai-royal" />
          {notice}
        </div>
      )}

      {pendingCount > 0 && verificationFilter !== 'pending' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-uai-navy">
          <span>
            <strong>{pendingCount}</strong> pending student registration / verification request
            {pendingCount === 1 ? '' : 's'} awaiting Admin review.
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setVerificationFilter('pending');
              setBatchFilter('ALL');
            }}
          >
            Review Pending Requests
          </Button>
        </div>
      )}

      {/* Segmented Cohort / Batch Pills Bar (Dynamic from Admin Settings) */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {batchPillList.map((b) => {
              const active = batchFilter === b;
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBatchFilter(b)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'border-uai-navy bg-uai-navy text-white shadow-xs'
                      : 'border-uai-border bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {b === 'ALL' ? 'All Cohorts' : b}
                </button>
              );
            })}
          </div>
          <span className="text-xs font-semibold text-uai-royal">
            {students.length} student{students.length === 1 ? '' : 's'} shown • Verified: {verifiedCount} • Pending:{' '}
            {pendingCount} • Placed: {placedCount}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search roll, name, section, skill..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-uai-royal focus:outline-none"
            />
          </div>

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-sm focus:border-uai-royal focus:outline-none"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value as VerificationStatus | 'ALL')}
            className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-sm focus:border-uai-royal focus:outline-none"
          >
            <option value="ALL">All Verification States</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending Review</option>
            <option value="flagged">Flagged</option>
          </select>

          <select
            value={placementFilter}
            onChange={(e) => setPlacementFilter(e.target.value as PlacementStatus | 'ALL')}
            className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-sm focus:border-uai-royal focus:outline-none"
          >
            <option value="ALL">All Placement States</option>
            <option value="unplaced">Unplaced</option>
            <option value="placed_core">Placed (Core)</option>
            <option value="placed_dream">Placed (Dream / Super Dream)</option>
            <option value="opted_out">Opted Out</option>
          </select>
        </div>
      </Card>

      {/* Directory Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading student records...</div>
        ) : students.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No students match this cohort / filter"
              description="Use the top-right Add Student or Import Excel buttons to enroll students directly into this cohort."
            />
          </div>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-uai-border bg-uai-canvas text-xs font-semibold uppercase tracking-wider text-uai-navy">
                <tr>
                  <th className="px-4 py-3.5">Roll No</th>
                  <th className="px-4 py-3.5">Student</th>
                  <th className="px-4 py-3.5">Cohort / Dept</th>
                  <th className="px-4 py-3.5">Academics (CGPA · 10th · 12th)</th>
                  <th className="px-4 py-3.5">Resume</th>
                  <th className="px-4 py-3.5">Verification</th>
                  <th className="px-4 py-3.5">Placement</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((student) => (
                  <tr key={student.id} className="hover:bg-uai-canvas/60">
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold text-uai-navy">
                      {student.rollNumber}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-uai-navy">{student.fullName}</p>
                      <p className="text-xs text-slate-500">{student.email}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="font-semibold text-uai-navy">{student.batch}</span>
                      <p className="text-[11px] text-slate-500">
                        {student.department || student.branch}
                        {student.section ? ` · Sec ${student.section}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <div>
                        <span className="font-semibold text-uai-navy">{student.cgpa.toFixed(2)} CGPA</span>
                        <span className="ml-1.5 text-slate-500">({student.activeBacklogs} BL)</span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        10th: <b className="text-slate-700">{student.tenthPercent}%</b> · 12th:{' '}
                        <b className="text-slate-700">{student.twelfthPercent}%</b>
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      {isSafeHttpPdfUrl(student.resumeUrl) ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: `${student.fullName} (${student.rollNumber}) — Default Resume`,
                              fileName: `${student.rollNumber}_${student.fullName.replace(/[^a-zA-Z0-9._-]+/g, '_')}.pdf`,
                              url: student.resumeUrl!,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5" /> View PDF
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">No PDF</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {student.verificationStatus === 'verified' ? (
                        <Badge variant="success">Verified</Badge>
                      ) : student.verificationStatus === 'pending' ? (
                        <Badge variant="warning">Pending</Badge>
                      ) : (
                        <Badge variant="danger">Flagged</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      {student.placementStatus === 'unplaced' ? (
                        <Badge variant="neutral">Unplaced</Badge>
                      ) : (
                        <div>
                          <Badge variant="info">
                            {student.placedCompanyName || student.placementStatus.replace('_', ' ')}
                          </Badge>
                          {student.placedPackageLpa && (
                            <span className="ml-1 font-semibold text-uai-green-dark">
                              {student.placedPackageLpa} LPA
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {student.verificationStatus === 'pending' && can('students:verify') && (
                          <Button
                            size="sm"
                            onClick={() => void handleVerify(student, 'verified')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => setSelectedStudent(student)}>
                          <Eye className="h-3.5 w-3.5" /> Inspect
                        </Button>
                        {can('students:write') && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(student)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetPwTarget(student);
                                setNewStudentPw('');
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              title="Reset Student Password"
                              aria-label={`Reset password for ${student.rollNumber}`}
                            >
                              <KeyRound className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(student)}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Delete Student"
                              aria-label={`Delete ${student.rollNumber}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {students.length > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-uai-border bg-uai-canvas/60 px-4 py-2.5 text-xs text-slate-600">
              <span>
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, students.length)} of{' '}
                {students.length} students
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="font-semibold text-uai-navy">
                  Page {page} / {Math.max(1, Math.ceil(students.length / PAGE_SIZE))}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= Math.ceil(students.length / PAGE_SIZE)}
                  onClick={() =>
                    setPage((p) => Math.min(Math.ceil(students.length / PAGE_SIZE), p + 1))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
        )}
      </Card>

      {/* INSPECT STUDENT MODAL */}
      <Modal
        open={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent ? `${selectedStudent.fullName} — ${selectedStudent.rollNumber}` : ''}
        subtitle={
          selectedStudent
            ? `${selectedStudent.batch} · ${selectedStudent.department || selectedStudent.branch}${selectedStudent.section ? ` · Sec ${selectedStudent.section}` : ''}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {selectedStudent && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-uai-border bg-uai-canvas p-4 sm:grid-cols-4">
              <div>
                <p className="text-xs text-slate-500">CGPA</p>
                <p className="font-bold text-uai-navy">{selectedStudent.cgpa.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">10th / 12th</p>
                <p className="font-semibold text-uai-navy">
                  {selectedStudent.tenthPercent}% / {selectedStudent.twelfthPercent}%
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Backlogs</p>
                <p className="font-semibold text-uai-navy">{selectedStudent.activeBacklogs}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Applications</p>
                <p className="font-semibold text-uai-navy">{selectedStudent.applicationsCount}</p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Skills</p>
              <div className="flex flex-wrap gap-1.5">
                {selectedStudent.skills.length > 0 ? (
                  selectedStudent.skills.map((skill) => (
                    <Badge key={skill} variant="info">
                      {skill}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-slate-400">No skills entered</span>
                )}
              </div>
            </div>

            {/* Dynamic Configured Profile Fields */}
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Developer & Profile Links
              </p>
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 text-xs">
                {studentProfileFields
                  .filter((f) => f.enabled)
                  .map((field) => {
                    const val =
                      field.key === 'githubUrl'
                        ? selectedStudent.githubUrl
                        : field.key === 'linkedinUrl'
                          ? selectedStudent.linkedinUrl
                          : String(selectedStudent.customFields?.[field.key] ?? '');
                    return (
                      <div key={field.key} className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-600">{field.label}:</span>
                        {val ? (
                          <a
                            href={val.startsWith('http') ? val : `https://${val}`}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate font-semibold text-uai-royal hover:underline"
                          >
                            {val}
                          </a>
                        ) : (
                          <span className="text-slate-400">Not added</span>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-uai-navy">Default PDF Resume</p>
                  <p className="text-xs text-slate-500">Updated {formatDate(selectedStudent.updatedAt)}</p>
                </div>
                {isSafeHttpPdfUrl(selectedStudent.resumeUrl) ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({
                        title: `${selectedStudent.fullName} — Default Profile Resume`,
                        fileName: `${selectedStudent.rollNumber}_${selectedStudent.fullName.replace(/[^a-zA-Z0-9._-]+/g, '_')}.pdf`,
                        url: selectedStudent.resumeUrl!,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-uai-royal hover:bg-blue-100 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" /> View Default PDF Resume
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">No PDF uploaded yet</span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-2 sm:grid-cols-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-600">10th Certificate PDF:</span>
                  {isSafeHttpPdfUrl(selectedStudent.tenthCertificateUrl) ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          title: `${selectedStudent.fullName} — 10th Certificate`,
                          fileName: `${selectedStudent.rollNumber}_10th_certificate.pdf`,
                          url: selectedStudent.tenthCertificateUrl!,
                        })
                      }
                      className="inline-flex items-center gap-1 font-semibold text-uai-royal hover:underline cursor-pointer"
                    >
                      View PDF <ExternalLink className="h-3 w-3" />
                    </button>
                  ) : (
                    <span className="text-slate-400">Not uploaded</span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-600">12th Certificate PDF:</span>
                  {isSafeHttpPdfUrl(selectedStudent.twelfthCertificateUrl) ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          title: `${selectedStudent.fullName} — 12th Certificate`,
                          fileName: `${selectedStudent.rollNumber}_12th_certificate.pdf`,
                          url: selectedStudent.twelfthCertificateUrl!,
                        })
                      }
                      className="inline-flex items-center gap-1 font-semibold text-uai-royal hover:underline cursor-pointer"
                    >
                      View PDF <ExternalLink className="h-3 w-3" />
                    </button>
                  ) : (
                    <span className="text-slate-400">Not uploaded</span>
                  )}
                </div>
              </div>
            </div>

            {(can('students:write') || can('students:verify')) && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                {can('students:write') && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const target = selectedStudent;
                      setSelectedStudent(null);
                      openEditModal(target);
                    }}
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit Academics &amp; Profile
                  </Button>
                )}
                {can('students:verify') && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleVerify(selectedStudent, 'flagged')}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-600" /> Flag Issue
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => void handleVerify(selectedStudent, 'verified')}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Approve &amp; Verify
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ADD STUDENT MODAL */}
      <Modal
        open={createOpen}
        onClose={() => {
          setModalError(null);
          setCreateOpen(false);
        }}
        title="Add Student Record"
        subtitle="Creates Supabase account + directory profile inside the chosen cohort."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-sm">
          {modalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {modalError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Roll Number *</label>
              <input
                required
                value={createForm.rollNumber}
                onChange={(e) => setCreateForm({ ...createForm, rollNumber: e.target.value })}
                placeholder="UAI2027CS099"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
              <input
                required
                value={createForm.fullName}
                onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">University Email *</label>
              <input
                type="email"
                required
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Cohort / Batch *</label>
              <select
                value={createForm.batch}
                onChange={(e) => setCreateForm({ ...createForm, batch: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                {batches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Department *</label>
              <select
                value={createForm.department}
                onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Section</label>
              <input
                value={createForm.section}
                onChange={(e) => setCreateForm({ ...createForm, section: e.target.value })}
                placeholder="A"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">CGPA *</label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={10}
                required
                value={createForm.cgpa}
                onChange={(e) => setCreateForm({ ...createForm, cgpa: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Active Backlogs</label>
              <input
                type="number"
                min={0}
                value={createForm.activeBacklogs}
                onChange={(e) => setCreateForm({ ...createForm, activeBacklogs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">10th %</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={createForm.tenthPercent}
                onChange={(e) => setCreateForm({ ...createForm, tenthPercent: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">12th %</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={createForm.twelfthPercent}
                onChange={(e) => setCreateForm({ ...createForm, twelfthPercent: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Temp Password (optional)</label>
              <input
                type="text"
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                placeholder="Auto-generated if blank"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Verification</label>
              <select
                value={createForm.verificationStatus}
                onChange={(e) =>
                  setCreateForm({ ...createForm, verificationStatus: e.target.value as VerificationStatus })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="verified">Verified</option>
                <option value="pending">Pending</option>
                <option value="flagged">Flagged</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              Save Student
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT STUDENT MODAL (Preserves Historical Cohort / Department Options) */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => {
          setModalError(null);
          setEditTarget(null);
        }}
        title={`Edit Student — ${editTarget?.rollNumber || ''}`}
        maxWidth="max-w-2xl"
      >
        {editTarget && (
          <form onSubmit={handleSaveEdit} className="space-y-4 text-sm">
            {modalError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {modalError}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
                <input
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Cohort / Batch</label>
                <select
                  value={editForm.batch}
                  onChange={(e) => setEditForm({ ...editForm, batch: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  {editForm.batch && !batches.includes(editForm.batch) && (
                    <option value={editForm.batch}>{editForm.batch} (Legacy)</option>
                  )}
                  {batches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Department</label>
                <select
                  value={editForm.department}
                  onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  {editForm.department && !departments.includes(editForm.department) && (
                    <option value={editForm.department}>{editForm.department} (Legacy)</option>
                  )}
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Section</label>
                <input
                  value={editForm.section}
                  onChange={(e) => setEditForm({ ...editForm, section: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">CGPA</label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  step="0.01"
                  value={editForm.cgpa}
                  onChange={(e) => setEditForm({ ...editForm, cgpa: parseNumberInput(e.target.value, 0) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Active Backlogs</label>
                <input
                  type="number"
                  min={0}
                  value={editForm.activeBacklogs}
                  onChange={(e) => setEditForm({ ...editForm, activeBacklogs: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">10th %</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={100}
                  value={editForm.tenthPercent}
                  onChange={(e) => setEditForm({ ...editForm, tenthPercent: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">12th %</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={100}
                  value={editForm.twelfthPercent}
                  onChange={(e) => setEditForm({ ...editForm, twelfthPercent: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Placement Status</label>
                <select
                  value={editForm.placementStatus}
                  onChange={(e) =>
                    setEditForm({ ...editForm, placementStatus: e.target.value as PlacementStatus })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="unplaced">Unplaced</option>
                  <option value="placed_core">Placed (Core)</option>
                  <option value="placed_dream">Placed (Dream)</option>
                  <option value="opted_out">Opted Out</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {studentProfileFields
                .filter((f) => f.enabled)
                .map((field) => (
                  <div key={field.key}>
                    <label className="mb-1 block text-xs font-medium text-slate-700">{field.label}</label>
                    <input
                      value={editForm.customValues[field.key] ?? ''}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          customValues: { ...editForm.customValues, [field.key]: e.target.value },
                        })
                      }
                      placeholder={field.placeholder || ''}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* IMPORT EXCEL / CSV MODAL */}
      <Modal
        open={excelModalOpen}
        onClose={() => setExcelModalOpen(false)}
        title="Import Student Roster (.xlsx / .csv)"
        subtitle="Enroll students directly into any Settings-configured cohort."
      >
        <form onSubmit={handleExcelUpload} className="space-y-4 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Target Cohort / Batch *</label>
            <select
              value={importTargetBatch}
              onChange={(e) => setImportTargetBatch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              {batches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Default Department</label>
            <select
              value={importDept}
              onChange={(e) => setImportDept(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={overrideBatch}
              onChange={(e) => setOverrideBatch(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <b>Assign all uploaded students to {importTargetBatch}</b> — cleanly imports division sheets even if the spreadsheet&apos;s batch column is blank or uses another label.
            </span>
          </label>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Spreadsheet File (.xlsx, .csv) *</label>
            <input
              type="file"
              accept=".xlsx,.csv"
              required
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                if (file && file.size > 10 * 1024 * 1024) {
                  e.target.value = '';
                  setExcelFile(null);
                  setError('Spreadsheet file exceeds the 10 MB size limit.');
                  return;
                }
                setExcelFile(file);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>

          {importResult && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-uai-navy">
              <p className="font-bold">
                Imported into {importResult.targetBatch}: {importResult.createdCount} created,{' '}
                {importResult.updatedCount} updated, {importResult.failedCount} failed.
              </p>
              {importResult.errors.slice(0, 5).map((er, i) => (
                <p key={i} className="mt-1 text-rose-700">
                  Row {er.row} ({er.rollNumber || '—'}): {er.message}
                </p>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setExcelModalOpen(false)}>
              Close
            </Button>
            <Button type="submit" disabled={saving || !excelFile}>
              <Upload className="h-4 w-4" /> Upload &amp; Import
            </Button>
          </div>
        </form>
      </Modal>

      {/* PASTE LIST BULK IMPORT MODAL */}
      <Modal
        open={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        title="Paste Student List (CSV / TSV)"
        subtitle="Paste rows as: roll_number, full_name, email, section, cgpa, active_backlogs, tenth_percent, twelfth_percent, password"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handlePasteBulkImport} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Target Cohort / Batch *</label>
              <select
                value={importTargetBatch}
                onChange={(e) => setImportTargetBatch(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                {batches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Default Department</label>
              <select
                value={importDept}
                onChange={(e) => setImportDept(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            rows={7}
            required
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={`UAI2027CS101, Aarav Sharma, aarav@universalai.in, A, 8.75, 0, 91.5, 89.0\nUAI2027CS102, Diya Mehta, diya@universalai.in, A, 9.10, 0, 94.0, 92.5`}
            className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
          />

          {importResult && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-uai-navy">
              Processed: {importResult.createdCount} created, {importResult.updatedCount} updated,{' '}
              {importResult.failedCount} failed.
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPasteModalOpen(false)}>
              Close
            </Button>
            <Button type="submit" disabled={saving}>
              Import Rows
            </Button>
          </div>
        </form>
      </Modal>

      {/* RESET STUDENT PASSWORD MODAL */}
      <Modal
        open={Boolean(resetPwTarget)}
        onClose={() => setResetPwTarget(null)}
        title={`Reset Student Password — ${resetPwTarget?.rollNumber || ''}`}
      >
        {resetPwTarget && (
          <form onSubmit={handleResetStudentPassword} className="space-y-4 text-sm">
            <p className="text-xs text-slate-600">
              Set a new login password for <b>{resetPwTarget.fullName}</b> ({resetPwTarget.email}).
            </p>
            <div className="relative">
              <input
                type={showResetPw ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={newStudentPw}
                onChange={(e) => setNewStudentPw(e.target.value)}
                placeholder="New password (min 6 characters)"
                className="w-full rounded-lg border border-slate-300 py-2 pr-9 pl-3"
              />
              <button
                type="button"
                onClick={() => setShowResetPw((v) => !v)}
                className="absolute inset-y-0 right-2 flex items-center text-slate-400 cursor-pointer"
              >
                {showResetPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setResetPwTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                Reset Password
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        loading={deleting}
        title="Remove Student"
        message={`Remove student ${deleteTarget?.rollNumber ?? ''} (${deleteTarget?.fullName ?? ''}) from the placement directory?`}
        confirmLabel="Remove Student"
      />

      <PdfPreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || 'Student Document PDF'}
        fileName={previewDoc?.fileName || 'student_document.pdf'}
        url={previewDoc?.url}
      />
    </div>
  );
}
