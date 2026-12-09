import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Filter,
  Plus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  ACADEMIC_BATCHES,
  type BatchCohort,
  type PlacementStatus,
  type StudentRecord,
  type VerificationStatus,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { studentsService } from '@/services/api';
import { exportToCsv, formatDate } from '@/utils/formatters';
import { Badge, Button, Card, EmptyState, Modal, PageHeader } from '@/components/ui';

const BATCH_OPTIONS: (BatchCohort | 'ALL')[] = ['ALL', ...ACADEMIC_BATCHES];

export function StudentManagementPage() {
  const { can } = useAuth();
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [batch, setBatch] = useState<BatchCohort | 'ALL'>('ALL');
  const [verificationFilter, setVerificationFilter] = useState<VerificationStatus | 'ALL'>('ALL');
  const [placementFilter, setPlacementFilter] = useState<PlacementStatus | 'ALL'>('ALL');
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    rollNumber: '',
    fullName: '',
    email: '',
    phone: '',
    batch: '2023-2027' as BatchCohort,
    cgpa: 8.0,
    activeBacklogs: 0,
    tenthPercent: 85,
    twelfthPercent: 85,
    skillsText: '',
    resumeUrl: '',
    verificationStatus: 'pending' as VerificationStatus,
    placementStatus: 'unplaced' as PlacementStatus,
    placedCompanyName: '',
    placedPackageLpa: 0,
  });

  const [placementPatch, setPlacementPatch] = useState({
    placementStatus: 'unplaced' as PlacementStatus,
    placedCompanyName: '',
    placedPackageLpa: 0,
  });

  const loadStudents = async () => {
    setLoading(true);
    try {
      const data = await studentsService.list({
        search,
        batch,
        verificationStatus: verificationFilter,
        placementStatus: placementFilter,
      });
      setStudents(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStudents();
  }, [search, batch, verificationFilter, placementFilter]);

  const openInspect = (student: StudentRecord) => {
    setSelectedStudent(student);
    setPlacementPatch({
      placementStatus: student.placementStatus,
      placedCompanyName: student.placedCompanyName ?? '',
      placedPackageLpa: student.placedPackageLpa ?? 0,
    });
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const isPlaced =
      form.placementStatus === 'placed_core' || form.placementStatus === 'placed_dream';
    const created = await studentsService.create({
      rollNumber: form.rollNumber.trim(),
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      batch: form.batch,
      cgpa: form.cgpa,
      activeBacklogs: form.activeBacklogs,
      tenthPercent: form.tenthPercent,
      twelfthPercent: form.twelfthPercent,
      skills: form.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
      resumeUrl: form.resumeUrl.trim() || undefined,
      resumeUpdatedAt: form.resumeUrl.trim() ? new Date().toISOString() : undefined,
      verificationStatus: form.verificationStatus,
      placementStatus: form.placementStatus,
      placedCompanyName: isPlaced ? form.placedCompanyName.trim() : undefined,
      placedPackageLpa: isPlaced ? form.placedPackageLpa : undefined,
    });
    setStudents((prev) => [created, ...prev]);
    setCreateOpen(false);
    setForm({
      rollNumber: '',
      fullName: '',
      email: '',
      phone: '',
      batch: '2023-2027',
      cgpa: 8.0,
      activeBacklogs: 0,
      tenthPercent: 85,
      twelfthPercent: 85,
      skillsText: '',
      resumeUrl: '',
      verificationStatus: 'pending',
      placementStatus: 'unplaced',
      placedCompanyName: '',
      placedPackageLpa: 0,
    });
  };

  const handleVerifyChange = async (id: string, status: VerificationStatus) => {
    const updated = await studentsService.updateVerification(id, status);
    setStudents((prev) => prev.map((s) => (s.id === id ? updated : s)));
    if (selectedStudent?.id === id) setSelectedStudent(updated);
  };

  const handleUpdatePlacement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) return;
    const isPlaced =
      placementPatch.placementStatus === 'placed_core' ||
      placementPatch.placementStatus === 'placed_dream';
    const updated = await studentsService.updateRecord(selectedStudent.id, {
      placementStatus: placementPatch.placementStatus,
      placedCompanyName: isPlaced ? placementPatch.placedCompanyName : undefined,
      placedPackageLpa: isPlaced ? placementPatch.placedPackageLpa : undefined,
    });
    setStudents((prev) => prev.map((s) => (s.id === selectedStudent.id ? updated : s)));
    setSelectedStudent(updated);
  };

  const handleExport = () => {
    exportToCsv(
      'connectx-student-records.csv',
      students.map((s) => ({
        RollNumber: s.rollNumber,
        FullName: s.fullName,
        Email: s.email,
        Batch: s.batch,
        CGPA: s.cgpa,
        ActiveBacklogs: s.activeBacklogs,
        VerificationStatus: s.verificationStatus,
        PlacementStatus: s.placementStatus,
        PlacedCompany: s.placedCompanyName ?? '',
        PackageLPA: s.placedPackageLpa ?? '',
      }))
    );
  };

  const verificationBadge = (status: VerificationStatus) => {
    if (status === 'verified') return <Badge variant="success">Verified</Badge>;
    if (status === 'pending') return <Badge variant="warning">Pending Review</Badge>;
    return <Badge variant="danger">Flagged</Badge>;
  };

  const placementBadge = (s: StudentRecord) => {
    if (s.placementStatus === 'placed_dream') {
      return <Badge variant="violet">Placed ({s.placedCompanyName} • {s.placedPackageLpa} LPA)</Badge>;
    }
    if (s.placementStatus === 'placed_core') {
      return <Badge variant="info">Placed ({s.placedCompanyName} • {s.placedPackageLpa} LPA)</Badge>;
    }
    if (s.placementStatus === 'opted_out') return <Badge variant="neutral">Opted Out</Badge>;
    return <Badge variant="neutral">Unplaced</Badge>;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Records Management"
        description="Admin oversight of student eligibility records, ERP CGPA verification, resumes, and placement status."
        actions={
          <>
            {can('students:export') && students.length > 0 && (
              <Button variant="outline" size="sm" onClick={handleExport}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            )}
            {can('students:write') && (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Student Record
              </Button>
            )}
          </>
        }
      />

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, roll no, skill..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-uai-royal focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 shrink-0 text-slate-400" />
            <select
              value={batch}
              onChange={(e) => setBatch(e.target.value as BatchCohort | 'ALL')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-uai-royal focus:outline-none"
            >
              {BATCH_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b === 'ALL' ? 'All Year Batches' : `Batch ${b}`}
                </option>
              ))}
            </select>
          </div>

          <select
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value as VerificationStatus | 'ALL')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-uai-royal focus:outline-none"
          >
            <option value="ALL">All Verification States</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending Review</option>
            <option value="flagged">Flagged</option>
          </select>

          <select
            value={placementFilter}
            onChange={(e) => setPlacementFilter(e.target.value as PlacementStatus | 'ALL')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-uai-royal focus:outline-none"
          >
            <option value="ALL">All Placement States</option>
            <option value="unplaced">Unplaced</option>
            <option value="placed_core">Placed (Core)</option>
            <option value="placed_dream">Placed (Dream / Super Dream)</option>
          </select>
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading student records...</div>
        ) : students.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No student records available"
              description="Add a student record manually or sync students from the shared Student Portal backend."
              action={
                can('students:write') && (
                  <Button size="sm" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" />
                    Add Student Record
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-uai-border bg-uai-canvas text-xs font-semibold uppercase tracking-wider text-uai-navy">
                <tr>
                  <th className="px-5 py-3.5">Student</th>
                  <th className="px-4 py-3.5">Batch</th>
                  <th className="px-4 py-3.5">CGPA / Backlogs</th>
                  <th className="px-4 py-3.5">Verification</th>
                  <th className="px-4 py-3.5">Placement Status</th>
                  <th className="px-5 py-3.5 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((student) => (
                  <tr key={student.id} className="hover:bg-uai-canvas/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-uai-navy">{student.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {student.rollNumber} • {student.email}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      <span className="font-semibold">{student.batch}</span>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="font-semibold text-uai-navy">{student.cgpa.toFixed(2)}</span>
                      <span className="ml-2 text-slate-500">
                        ({student.activeBacklogs} {student.activeBacklogs === 1 ? 'backlog' : 'backlogs'})
                      </span>
                    </td>
                    <td className="px-4 py-3.5">{verificationBadge(student.verificationStatus)}</td>
                    <td className="px-4 py-3.5">{placementBadge(student)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button variant="ghost" size="sm" onClick={() => openInspect(student)}>
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </Button>
                        {can('students:verify') && student.verificationStatus !== 'verified' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleVerifyChange(student.id, 'verified')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-uai-green-dark" />
                            Verify
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add Student Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Student Record"
        subtitle="Creates a student record in the shared `students` table."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Roll Number</label>
              <input
                required
                value={form.rollNumber}
                onChange={(e) => setForm({ ...form, rollNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g., UAI23001"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">University Email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="student@universalai.in"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Year Batch</label>
              <select
                value={form.batch}
                onChange={(e) => setForm({ ...form, batch: e.target.value as BatchCohort })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ACADEMIC_BATCHES.map((b) => (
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
                step="0.01"
                min={0}
                max={10}
                value={form.cgpa}
                onChange={(e) => setForm({ ...form, cgpa: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Active Backlogs</label>
              <input
                type="number"
                min={0}
                value={form.activeBacklogs}
                onChange={(e) => setForm({ ...form, activeBacklogs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Verification</label>
              <select
                value={form.verificationStatus}
                onChange={(e) =>
                  setForm({ ...form, verificationStatus: e.target.value as VerificationStatus })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="verified">Verified</option>
                <option value="pending">Pending</option>
                <option value="flagged">Flagged</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">10th Percentage</label>
              <input
                type="number"
                step="0.1"
                value={form.tenthPercent}
                onChange={(e) => setForm({ ...form, tenthPercent: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">12th Percentage</label>
              <input
                type="number"
                step="0.1"
                value={form.twelfthPercent}
                onChange={(e) => setForm({ ...form, twelfthPercent: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Placement Status</label>
              <select
                value={form.placementStatus}
                onChange={(e) =>
                  setForm({ ...form, placementStatus: e.target.value as PlacementStatus })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="unplaced">Unplaced</option>
                <option value="placed_core">Placed (Core)</option>
                <option value="placed_dream">Placed (Dream)</option>
                <option value="opted_out">Opted Out</option>
              </select>
            </div>
            {(form.placementStatus === 'placed_core' || form.placementStatus === 'placed_dream') && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Company</label>
                  <input
                    required
                    value={form.placedCompanyName}
                    onChange={(e) => setForm({ ...form, placedCompanyName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Recruiter name"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Package (LPA)</label>
                  <input
                    required
                    type="number"
                    step="0.5"
                    value={form.placedPackageLpa}
                    onChange={(e) => setForm({ ...form, placedPackageLpa: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Skills (comma-separated)</label>
              <input
                value={form.skillsText}
                onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="Python, SQL, React"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Resume URL (optional)</label>
              <input
                type="url"
                value={form.resumeUrl}
                onChange={(e) => setForm({ ...form, resumeUrl: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="https://..."
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Student Record</Button>
          </div>
        </form>
      </Modal>

      {/* Admin Inspection Modal */}
      <Modal
        open={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent ? `${selectedStudent.fullName} (${selectedStudent.rollNumber})` : ''}
        subtitle="Admin Record Audit, Verification & Placement Status Controls"
        maxWidth="max-w-2xl"
      >
        {selectedStudent && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 rounded-xl bg-uai-canvas p-4 text-xs sm:grid-cols-4">
              <div>
                <p className="text-slate-500">Batch</p>
                <p className="mt-0.5 font-semibold text-uai-navy">{selectedStudent.batch}</p>
              </div>
              <div>
                <p className="text-slate-500">CGPA</p>
                <p className="mt-0.5 font-semibold text-uai-navy">{selectedStudent.cgpa.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-slate-500">10th / 12th</p>
                <p className="mt-0.5 font-semibold text-uai-navy">
                  {selectedStudent.tenthPercent}% / {selectedStudent.twelfthPercent}%
                </p>
              </div>
              <div>
                <p className="text-slate-500">Applications</p>
                <p className="mt-0.5 font-semibold text-uai-navy">{selectedStudent.applicationsCount} drives</p>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Verified Skills</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedStudent.skills.length === 0 ? (
                  <span className="text-xs text-slate-400">No skills listed</span>
                ) : (
                  selectedStudent.skills.map((skill) => (
                    <Badge key={skill} variant="info">
                      {skill}
                    </Badge>
                  ))
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-uai-border p-3.5 text-xs">
              <div>
                <p className="font-semibold text-slate-800">Supabase Resume Document</p>
                <p className="text-slate-500">
                  Updated {selectedStudent.resumeUpdatedAt ? formatDate(selectedStudent.resumeUpdatedAt) : '—'}
                </p>
              </div>
              {selectedStudent.resumeUrl && (
                <a
                  href={selectedStudent.resumeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-uai-royal hover:text-uai-royal-hover"
                >
                  Open Resume URL <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {can('students:write') && (
              <form onSubmit={handleUpdatePlacement} className="space-y-3 rounded-xl border border-uai-border p-4 text-xs">
                <p className="font-semibold text-uai-navy">Update Placement Status</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select
                    value={placementPatch.placementStatus}
                    onChange={(e) =>
                      setPlacementPatch({
                        ...placementPatch,
                        placementStatus: e.target.value as PlacementStatus,
                      })
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="unplaced">Unplaced</option>
                    <option value="placed_core">Placed (Core)</option>
                    <option value="placed_dream">Placed (Dream)</option>
                    <option value="opted_out">Opted Out</option>
                  </select>
                  {(placementPatch.placementStatus === 'placed_core' ||
                    placementPatch.placementStatus === 'placed_dream') && (
                    <>
                      <input
                        required
                        value={placementPatch.placedCompanyName}
                        onChange={(e) =>
                          setPlacementPatch({ ...placementPatch, placedCompanyName: e.target.value })
                        }
                        placeholder="Company Name"
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        required
                        type="number"
                        step="0.5"
                        value={placementPatch.placedPackageLpa}
                        onChange={(e) =>
                          setPlacementPatch({
                            ...placementPatch,
                            placedPackageLpa: Number(e.target.value),
                          })
                        }
                        placeholder="Package (LPA)"
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    </>
                  )}
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" variant="outline">
                    Update Placement Record
                  </Button>
                </div>
              </form>
            )}

            {can('students:verify') && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <ShieldCheck className="h-4 w-4 text-uai-royal" />
                  Current Verification: {verificationBadge(selectedStudent.verificationStatus)}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleVerifyChange(selectedStudent.id, 'flagged')}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                    Flag Discrepancy
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => void handleVerifyChange(selectedStudent.id, 'verified')}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve & Verify
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
