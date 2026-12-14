import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Briefcase,
  Calendar,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  Layers,
  MapPin,
  Plus,
  Search,
  Settings2,
  Shield,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { RecruitmentStagesEditor } from '@/components/recruitment/RecruitmentStagesEditor';
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader, PaginationBar } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useNotificationCenter } from '@/context/NotificationCenterContext';
import {
  applicationsService,
  calendarService,
  drivesService,
  recruitmentService,
} from '@/services/api';
import type {
  CandidatePipelineItem,
  CandidateStageStatus,
  DriveSlotWorkspace,
  RecruitmentStage,
  SlotEvaluatedStudent,
} from '@/types';
import { formatDate } from '@/utils/formatters';
import { CANDIDATE_STAGE_STATUS_META, isEliminatedStatus } from '@/utils/recruitmentStages';

type SlotTab = 'eligible' | 'rounds' | 'applications' | 'schedule';
type EligibilityFilter = 'eligible' | 'all' | 'enrolled' | 'unenrolled';
const PAGE_SIZE = 25;

export function DriveSlotWorkspacePage() {
  const { driveId } = useParams<{ driveId: string }>();
  const { can } = useAuth();
  const { notify: pushNotification } = useNotificationCenter();

  const [workspace, setWorkspace] = useState<DriveSlotWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SlotTab>('eligible');

  // Eligible students filter & selection
  const [eligFilter, setEligFilter] = useState<EligibilityFilter>('eligible');
  const [search, setSearch] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [enrolling, setEnrolling] = useState(false);

  // Student record inspector modal
  const [inspectedStudent, setInspectedStudent] = useState<SlotEvaluatedStudent | null>(null);

  // Stages modal
  const [stagesOpen, setStagesOpen] = useState(false);
  const [stagesDraft, setStagesDraft] = useState<RecruitmentStage[]>([]);

  // Candidate progress modal
  const [editingCandidate, setEditingCandidate] = useState<CandidatePipelineItem | null>(null);
  const [historyCandidate, setHistoryCandidate] = useState<CandidatePipelineItem | null>(null);
  const [detailCandidate, setDetailCandidate] = useState<CandidatePipelineItem | null>(null);
  const [candidateModalError, setCandidateModalError] = useState<string | null>(null);
  const [updateForm, setUpdateForm] = useState({
    targetStageId: '',
    stageStatus: 'scheduled' as CandidateStageStatus,
    score: '',
    interviewerNotes: '',
    offerCtcLpa: '',
  });

  // Slot Applications selection & table pagination
  const [selectedAppIds, setSelectedAppIds] = useState<string[]>([]);
  const [eligiblePage, setEligiblePage] = useState(1);
  const [appsPage, setAppsPage] = useState(1);
  const [bulkRejectConfirmOpen, setBulkRejectConfirmOpen] = useState(false);

  // Schedule modal
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({
    title: '',
    eventType: 'technical_interview' as const,
    date: new Date().toISOString().slice(0, 10),
    startTime: '10:00',
    endTime: '12:00',
    locationOrLink: '',
    panelMembers: '',
  });

  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [savingStages, setSavingStages] = useState(false);
  const [savingCandidate, setSavingCandidate] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!driveId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await drivesService.getWorkspace(driveId);
      setWorkspace(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load company slot workspace');
    } finally {
      setLoading(false);
    }
  }, [driveId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!banner) return;
    pushNotification({ title: 'Slot Workspace', message: banner, module: 'Placement Drives', variant: 'success' });
    const t = window.setTimeout(() => setBanner(null), 3000);
    return () => window.clearTimeout(t);
  }, [banner, pushNotification]);

  useEffect(() => {
    if (!error) return;
    pushNotification({ title: 'Slot Workspace Error', message: error, module: 'Placement Drives', variant: 'error' });
    const t = window.setTimeout(() => setError(null), 3000);
    return () => window.clearTimeout(t);
  }, [error, pushNotification]);

  const drive = workspace?.drive;
  const activeStages = useMemo(
    () =>
      (drive?.recruitmentStages ?? [])
        .filter((s) => s.isActive)
        .slice()
        .sort((a, b) => a.stageOrder - b.stageOrder),
    [drive]
  );

  const filteredStudents = useMemo(() => {
    if (!workspace) return [];
    const q = search.trim().toLowerCase();
    return workspace.eligibleStudents.filter((entry) => {
      if (eligFilter === 'eligible' && !entry.eligible) return false;
      if (eligFilter === 'enrolled' && !entry.inPipeline) return false;
      if (eligFilter === 'unenrolled' && (!entry.eligible || entry.inPipeline)) return false;

      if (!q) return true;
      return (
        entry.student.fullName.toLowerCase().includes(q) ||
        entry.student.rollNumber.toLowerCase().includes(q) ||
        entry.student.email.toLowerCase().includes(q) ||
        entry.student.skills.some((sk) => sk.toLowerCase().includes(q))
      );
    });
  }, [workspace, eligFilter, search]);

  useEffect(() => {
    setEligiblePage(1);
  }, [eligFilter, search]);

  const paginatedStudents = filteredStudents.slice(
    (eligiblePage - 1) * PAGE_SIZE,
    eligiblePage * PAGE_SIZE
  );
  const paginatedApplications = (workspace?.applications ?? []).slice(
    (appsPage - 1) * PAGE_SIZE,
    appsPage * PAGE_SIZE
  );

  const eligibleCount = useMemo(
    () => workspace?.eligibleStudents.filter((e) => e.eligible).length ?? 0,
    [workspace]
  );

  const activePipeline = useMemo(
    () => (workspace?.pipeline ?? []).filter((p) => !isEliminatedStatus(p.overallStatus)),
    [workspace]
  );
  const eliminatedPipeline = useMemo(
    () => (workspace?.pipeline ?? []).filter((p) => isEliminatedStatus(p.overallStatus)),
    [workspace]
  );

  const toggleStudentSelection = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const selectAllVisibleUnenrolled = () => {
    const ids = filteredStudents
      .filter((e) => e.eligible && !e.inPipeline)
      .map((e) => e.student.id);
    setSelectedStudentIds(ids);
  };

  const handleEnrollSelected = async () => {
    if (!drive || selectedStudentIds.length === 0) return;
    setEnrolling(true);
    setBanner(null);
    setError(null);
    try {
      const res = await drivesService.enrollStudents(drive.id, {
        studentIds: selectedStudentIds,
        stageId: activeStages[0]?.stageId,
        sendNotification: true,
      });
      setBanner(`Enrolled ${res.enrolledCount} student(s) into Round 1 and dispatched notifications.`);
      setSelectedStudentIds([]);
      await loadWorkspace();
      setActiveTab('rounds');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enroll students into slot');
    } finally {
      setEnrolling(false);
    }
  };

  const openStagesModal = () => {
    if (!drive) return;
    setStagesDraft(drive.recruitmentStages.map((s) => ({ ...s })));
    setStagesOpen(true);
  };

  const handleSaveStages = async (e: FormEvent) => {
    e.preventDefault();
    if (!drive) return;
    setSavingStages(true);
    try {
      await drivesService.updateStages(drive.id, stagesDraft);
      setStagesOpen(false);
      setBanner('Recruitment rounds updated for this slot.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update rounds');
    } finally {
      setSavingStages(false);
    }
  };

  const openUpdateCandidate = (item: CandidatePipelineItem) => {
    setCandidateModalError(null);
    setEditingCandidate(item);
    setUpdateForm({
      targetStageId: item.currentStageId,
      stageStatus: item.stageStatus,
      score: item.score !== undefined ? String(item.score) : '',
      interviewerNotes: item.interviewerNotes ?? '',
      offerCtcLpa: item.offerCtcLpa !== undefined ? String(item.offerCtcLpa) : '',
    });
  };

  const handleUpdateCandidate = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCandidate) return;
    const rawScore = updateForm.score.trim();
    const parsedScore = rawScore ? Number(rawScore) : undefined;
    if (parsedScore !== undefined && (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100)) {
      setCandidateModalError('Evaluation score must be a number between 0 and 100.');
      return;
    }
    setCandidateModalError(null);
    setSavingCandidate(true);
    const stage = activeStages.find((s) => s.stageId === updateForm.targetStageId);
    const scorePayload =
      parsedScore !== undefined
        ? Math.round(parsedScore)
        : editingCandidate.score !== undefined
          ? null
          : undefined;
    try {
      await recruitmentService.advanceStage(editingCandidate.id, {
        targetStageId: updateForm.targetStageId,
        targetStageName: stage?.stageName ?? editingCandidate.currentStageName,
        stageStatus: updateForm.stageStatus,
        score: scorePayload,
        interviewerNotes: updateForm.interviewerNotes.trim() || undefined,
        offerCtcLpa: updateForm.offerCtcLpa ? Number(updateForm.offerCtcLpa) : undefined,
      });
      setEditingCandidate(null);
      setBanner('Candidate round progression updated and automated email processed.');
      await loadWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update candidate progression';
      setCandidateModalError(msg);
      setError(msg);
    } finally {
      setSavingCandidate(false);
    }
  };

  const handlePassAndAdvance = async (item: CandidatePipelineItem) => {
    setBusyId(item.id);
    const idx = activeStages.findIndex((s) => s.stageId === item.currentStageId);
    const nextStage = idx >= 0 && idx + 1 < activeStages.length ? activeStages[idx + 1] : null;
    try {
      if (nextStage) {
        const isOfferStage = nextStage.stageType === 'offer_released';
        await recruitmentService.advanceStage(item.id, {
          targetStageId: nextStage.stageId,
          targetStageName: nextStage.stageName,
          stageStatus: isOfferStage ? 'offer_released' : 'scheduled',
          offerCtcLpa: isOfferStage ? drive?.ctcNumericLpa : undefined,
          interviewerNotes: `Cleared ${item.currentStageName}; advanced to ${nextStage.stageName}.`,
        });
      } else {
        await recruitmentService.advanceStage(item.id, {
          targetStageId: item.currentStageId,
          targetStageName: item.currentStageName,
          stageStatus: 'selected',
          offerCtcLpa: drive?.ctcNumericLpa,
          interviewerNotes: 'Cleared final round and selected.',
        });
      }
      setBanner(`Advanced ${item.studentName} to next step.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance candidate');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkApps = async (status: 'shortlisted' | 'rejected') => {
    if (selectedAppIds.length === 0) return;
    setBusyId('bulk-apps');
    try {
      await applicationsService.bulkUpdateStatus(
        selectedAppIds,
        status,
        status === 'shortlisted' ? activeStages[0]?.stageName : undefined
      );
      setSelectedAppIds([]);
      setBanner(`Updated ${selectedAppIds.length} application(s) to ${status}.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk application update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!drive) return;
    setSavingEvent(true);
    try {
      await calendarService.createEvent({
        title: scheduleForm.title.trim(),
        eventType: scheduleForm.eventType,
        driveId: drive.id,
        companyName: drive.companyName,
        date: scheduleForm.date,
        startTime: scheduleForm.startTime,
        endTime: scheduleForm.endTime,
        locationOrLink: scheduleForm.locationOrLink.trim(),
        panelMembers: scheduleForm.panelMembers
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        assignedStudentsCount: activePipeline.length,
      });
      setScheduleOpen(false);
      setBanner('Slot event scheduled and candidates notified.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule slot event');
    } finally {
      setSavingEvent(false);
    }
  };

  if (loading && !workspace) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        Loading Company Slot Workspace...
      </div>
    );
  }

  if (!drive) {
    return (
      <EmptyState
        icon={<Briefcase className="h-5 w-5" />}
        title="Company slot not found"
        description={error || 'This placement drive slot may have been deleted.'}
        action={
          <Link to="/drives">
            <Button size="sm">Back to Placement Drives</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <Link to="/drives" className="inline-flex items-center gap-1 font-medium text-uai-royal hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> All Placement Drives
        </Link>
        <span>/</span>
        <span>{drive.companyName}</span>
        <span>/</span>
        <span className="font-semibold text-uai-navy">{drive.title}</span>
      </div>

      <PageHeader
        title={`${drive.companyName} — ${drive.title}`}
        description={`${drive.roleName} • ${drive.ctcDisplay} • ${drive.location} (${drive.workMode})`}
        actions={
          <div className="flex flex-wrap gap-2">
            {can('applications:read') && (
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
                      drive.id,
                      `${drive.companyName}_${drive.title}_resumes.zip`.replace(/[^a-zA-Z0-9._-]+/g, '_')
                    )
                    .then(() => setBanner('Downloaded all collected applicant resumes as ZIP.'))
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : 'Failed to download resumes ZIP')
                    )
                    .finally(() => setDownloadingZip(false));
                }}
              >
                <Download className="h-4 w-4" />
                Download Resumes (.zip)
              </Button>
            )}
            {can('drives:write') && (
              <Button variant="outline" size="sm" onClick={openStagesModal}>
                <Settings2 className="h-4 w-4" />
                Configure Rounds ({activeStages.length})
              </Button>
            )}
            {can('calendar:write') && (
              <Button size="sm" onClick={() => setScheduleOpen(true)}>
                <Plus className="h-4 w-4" />
                Schedule Slot Event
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
      {banner && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-uai-navy">
          {banner}
        </div>
      )}

      {/* Slot Criteria & Live Counts */}
      <Card className="p-4">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant={drive.status === 'open' || drive.status === 'ongoing' ? 'success' : 'neutral'}>
              {drive.status}
            </Badge>
            <span className="rounded-md border border-uai-border bg-white px-2.5 py-1 font-semibold text-uai-navy">
              {drive.roleName} • {drive.ctcDisplay} • {drive.location}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-uai-royal-tint px-2.5 py-1 font-medium text-uai-navy">
              <Shield className="h-3.5 w-3.5 text-uai-royal" />
              Min CGPA {drive.eligibility.minCgpa} • Max Backlogs {drive.eligibility.maxBacklogs}
              {drive.eligibility.minTenthPercent ? ` • 10th ≥ ${drive.eligibility.minTenthPercent}%` : ''}
              {drive.eligibility.minTwelfthPercent ? ` • 12th ≥ ${drive.eligibility.minTwelfthPercent}%` : ''}
            </span>
            <span className="rounded-md bg-uai-green-tint px-2.5 py-1 font-medium text-uai-green-dark">
              Batches: {drive.eligibility.allowedBatches.length > 0 ? drive.eligibility.allowedBatches.join(', ') : 'All Batches'}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-500">
              <Calendar className="h-3.5 w-3.5" /> Drive: {formatDate(drive.driveDate)} • Deadline:{' '}
              {formatDate(drive.applicationDeadline)}
            </span>
          </div>

          <div className="flex gap-4 text-center text-xs">
            <div className="rounded-lg border border-uai-border px-3 py-1.5">
              <p className="text-base font-bold text-uai-green-dark">{eligibleCount}</p>
              <p className="text-[11px] text-slate-500">Eligible</p>
            </div>
            <div className="rounded-lg border border-uai-border px-3 py-1.5">
              <p className="text-base font-bold text-uai-navy">{workspace?.applications.length ?? 0}</p>
              <p className="text-[11px] text-slate-500">Applications</p>
            </div>
            <div className="rounded-lg border border-uai-border px-3 py-1.5">
              <p className="text-base font-bold text-uai-royal">{activePipeline.length}</p>
              <p className="text-[11px] text-slate-500">In Rounds</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Slot Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-uai-border pb-3">
        {[
          { key: 'eligible' as const, label: `Eligible Students (${eligibleCount})`, icon: Users },
          {
            key: 'rounds' as const,
            label: `Rounds & Progression (${workspace?.pipeline.length ?? 0})`,
            icon: Layers,
          },
          {
            key: 'applications' as const,
            label: `Applications (${workspace?.applications.length ?? 0})`,
            icon: ClipboardList,
          },
          {
            key: 'schedule' as const,
            label: `Interviews & Events (${workspace?.events.length ?? 0})`,
            icon: Calendar,
          },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              activeTab === key
                ? 'bg-uai-navy text-white'
                : 'border border-uai-border bg-white text-slate-600 hover:bg-uai-canvas'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: AUTO-EVALUATED ELIGIBLE STUDENTS INSIDE THIS SLOT */}
      {activeTab === 'eligible' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search eligible students by name, roll, or skill..."
                    className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
                {(['eligible', 'unenrolled', 'enrolled', 'all'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setEligFilter(f)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                      eligFilter === f
                        ? 'border-uai-royal bg-uai-royal text-white'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {f === 'eligible'
                      ? 'All Eligible'
                      : f === 'unenrolled'
                      ? 'Eligible (Not Enrolled)'
                      : f === 'enrolled'
                      ? 'Already in Rounds'
                      : 'All Registered Students'}
                  </button>
                ))}
              </div>

              {can('recruitment:advance') && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={selectAllVisibleUnenrolled}>
                    Select Unenrolled Eligible
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={enrolling}
                    onClick={async () => {
                      if (!driveId) return;
                      setEnrolling(true);
                      setError(null);
                      try {
                        const res = await drivesService.enrollStudents(driveId, {
                          enrollAllEligible: true,
                          sendNotification: true,
                        });
                        setBanner(`Auto-enrolled ${res.enrolledCount} eligible student(s) from directory into Round 1.`);
                        await loadWorkspace();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Auto-enroll failed');
                      } finally {
                        setEnrolling(false);
                      }
                    }}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Auto-Enroll All Eligible
                  </Button>
                  <Button
                    size="sm"
                    disabled={selectedStudentIds.length === 0 || enrolling}
                    onClick={() => void handleEnrollSelected()}
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    {enrolling
                      ? 'Enrolling...'
                      : `Enroll Selected (${selectedStudentIds.length}) to Round 1`}
                  </Button>
                </div>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            {filteredStudents.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={<Users className="h-5 w-5" />}
                  title="No matching students in this slot view"
                  description="Verify student academic records or adjust the slot's eligibility criteria."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-uai-border bg-uai-canvas text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3 w-8" />
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Batch &amp; Academics</th>
                      <th className="px-4 py-3">Eligibility</th>
                      <th className="px-4 py-3">Slot Round Status</th>
                      <th className="px-4 py-3 text-right">Record</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedStudents.map((entry) => {
                      const st = entry.student;
                      const checked = selectedStudentIds.includes(st.id);
                      return (
                        <tr key={st.id} className="hover:bg-uai-canvas/50">
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Select ${st.fullName}`}
                              disabled={!entry.eligible || entry.inPipeline}
                              checked={checked}
                              onChange={() => toggleStudentSelection(st.id)}
                            />
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-uai-navy">{st.fullName}</p>
                            <p className="text-[11px] text-slate-500">
                              {st.rollNumber} • {st.email}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800">
                              {st.batch} • CGPA {st.cgpa} • Backlogs {st.activeBacklogs}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              10th: {st.tenthPercent}% • 12th: {st.twelfthPercent}% • {st.verificationStatus}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            {entry.eligible ? (
                              <Badge variant="success">Eligible</Badge>
                            ) : (
                              <div>
                                <Badge variant="danger">Ineligible</Badge>
                                <p className="mt-1 max-w-xs text-[11px] text-rose-700">
                                  {entry.failReasons.join('; ')}
                                </p>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {entry.inPipeline ? (
                              <div>
                                <Badge variant="info">{entry.currentStageName}</Badge>
                                <p className="mt-1 text-[11px] text-slate-500">
                                  {entry.stageStatus?.replace(/_/g, ' ')}
                                </p>
                              </div>
                            ) : entry.applicationStatus ? (
                              <Badge variant="warning">Applied ({entry.applicationStatus})</Badge>
                            ) : (
                              <span className="text-slate-400">Not enrolled yet</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setInspectedStudent(entry)}
                            >
                              Inspect Record
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <PaginationBar
                  page={eligiblePage}
                  pageSize={PAGE_SIZE}
                  total={filteredStudents.length}
                  onPageChange={setEligiblePage}
                  itemLabel="students"
                />
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: SLOT-SCOPED ROUNDS & PROGRESSION BOARD */}
      {activeTab === 'rounds' && (
        <div className="space-y-5">
          {activeStages.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-5 w-5" />}
              title="No active rounds configured"
              description="Configure recruitment rounds for this company slot."
            />
          ) : (
            <div className="flex gap-4 overflow-x-auto pb-3">
              {activeStages.map((stage, idx) => {
                const colItems = activePipeline.filter((p) => p.currentStageId === stage.stageId);
                return (
                  <div
                    key={stage.stageId}
                    className="flex w-80 shrink-0 flex-col rounded-xl border border-uai-border bg-uai-canvas/70"
                  >
                    <div className="flex items-center justify-between border-b border-uai-border bg-white px-4 py-3 rounded-t-xl">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-uai-navy text-[11px] font-bold text-white">
                          {idx + 1}
                        </span>
                        <h3 className="text-xs font-bold text-uai-navy">{stage.stageName}</h3>
                      </div>
                      <Badge variant="neutral">{colItems.length}</Badge>
                    </div>

                    <div className="space-y-3 p-3">
                      {colItems.length === 0 ? (
                        <p className="py-6 text-center text-[11px] text-slate-400">
                          No candidates in this round
                        </p>
                      ) : (
                        colItems.map((cand) => {
                          const meta = CANDIDATE_STAGE_STATUS_META[cand.stageStatus];
                          return (
                            <Card key={cand.id} className="p-2.5 shadow-xs">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold text-uai-navy">{cand.studentName}</p>
                                  <p className="truncate text-[11px] text-slate-500">
                                    {cand.studentRollNumber} • {cand.studentBatch}
                                  </p>
                                </div>
                                {cand.score !== undefined && (
                                  <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-uai-royal">
                                    {cand.score}/100
                                  </span>
                                )}
                              </div>

                              <div className="mt-1.5 flex items-center justify-between gap-1.5">
                                <Badge variant={meta.variant}>{meta.label}</Badge>
                                {cand.offerCtcLpa && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-uai-royal">
                                    <Award className="h-3 w-3" /> {cand.offerCtcLpa} LPA
                                  </span>
                                )}
                              </div>

                              <div className="mt-2 flex items-center gap-1 border-t border-slate-100 pt-2">
                                {can('recruitment:advance') && (
                                  <>
                                    {!['selected', 'rejected', 'offer_released', 'offer_accepted', 'offer_declined'].includes(
                                      cand.overallStatus
                                    ) && (
                                      <Button
                                        size="sm"
                                        className="px-2 py-1 text-[11px]"
                                        disabled={busyId === cand.id}
                                        onClick={() => void handlePassAndAdvance(cand)}
                                        title={idx >= 0 && idx + 1 < activeStages.length ? 'Pass & Advance to next round' : 'Select Final'}
                                      >
                                        <ArrowRight className="h-3 w-3" />{' '}
                                        {idx >= 0 && idx + 1 < activeStages.length ? 'Pass' : 'Select'}
                                      </Button>
                                    )}
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="flex-1 py-1 text-[11px]"
                                      onClick={() => openUpdateCandidate(cand)}
                                    >
                                      Update Progress
                                    </Button>
                                  </>
                                )}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="px-2 py-1"
                                  onClick={() => setDetailCandidate(cand)}
                                  title="View full candidate details, academic record & history"
                                  aria-label={`View details for ${cand.studentName}`}
                                >
                                  <Eye className="h-3.5 w-3.5 text-uai-royal" />
                                </Button>
                              </div>
                            </Card>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {eliminatedPipeline.length > 0 && (
            <Card className="p-4">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-700">
                <XCircle className="h-4 w-4 text-rose-500" /> Eliminated / Declined Candidates (
                {eliminatedPipeline.length})
              </h3>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {eliminatedPipeline.map((cand) => (
                  <div
                    key={cand.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">{cand.studentName}</p>
                      <p className="text-[11px] text-slate-500">
                        {cand.studentRollNumber} • {cand.currentStageName} ({cand.stageStatus})
                      </p>
                    </div>
                    {can('recruitment:advance') && (
                      <Button variant="outline" size="sm" onClick={() => openUpdateCandidate(cand)}>
                        Re-evaluate
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: APPLICATIONS IN THIS SLOT */}
      {activeTab === 'applications' && (
        <div className="space-y-4">
          {can('applications:moderate') && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                {selectedAppIds.length} selected for bulk moderation
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={selectedAppIds.length === 0 || busyId === 'bulk-apps'}
                  onClick={() => void handleBulkApps('shortlisted')}
                >
                  Shortlist Selected to Round 1
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={selectedAppIds.length === 0 || busyId === 'bulk-apps'}
                  onClick={() => setBulkRejectConfirmOpen(true)}
                >
                  Reject Selected
                </Button>
              </div>
            </div>
          )}
          <Card className="overflow-hidden">
            {(workspace?.applications.length ?? 0) === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={<ClipboardList className="h-5 w-5" />}
                  title="No applications in this slot yet"
                  description="Students can apply from the Student Portal, or you can enroll eligible students directly from the Eligible Students tab."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-uai-border bg-uai-canvas text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all slot applications"
                          checked={
                            (workspace?.applications.length ?? 0) > 0 &&
                            selectedAppIds.length === (workspace?.applications.length ?? 0)
                          }
                          onChange={(e) =>
                            setSelectedAppIds(
                              e.target.checked
                                ? (workspace?.applications ?? []).map((a) => a.id)
                                : []
                            )
                          }
                        />
                      </th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">CGPA / Batch</th>
                      <th className="px-4 py-3">Eligibility</th>
                      <th className="px-4 py-3">Slot PDF Resume</th>
                      <th className="px-4 py-3">Status &amp; Round</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedApplications.map((app) => (
                      <tr key={app.id}>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select application for ${app.studentName}`}
                            checked={selectedAppIds.includes(app.id)}
                            onChange={() =>
                              setSelectedAppIds((prev) =>
                                prev.includes(app.id)
                                  ? prev.filter((x) => x !== app.id)
                                  : [...prev, app.id]
                              )
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-uai-navy">{app.studentName}</p>
                          <p className="text-[11px] text-slate-500">{app.studentRollNumber}</p>
                        </td>
                        <td className="px-4 py-3">
                          CGPA {app.studentCgpa} • {app.studentBatch}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={app.eligibilityPassed ? 'success' : 'danger'}>
                            {app.eligibilityPassed ? 'Passed' : 'Failed'}
                          </Badge>
                          {app.eligibilityFailReason && (
                            <p className="mt-1 text-[11px] text-rose-600">{app.eligibilityFailReason}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {app.resumeVersionUrl && /^https?:\/\//i.test(app.resumeVersionUrl) ? (
                            <a
                              href={app.resumeVersionUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-uai-royal hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" />
                              {app.resumeSource === 'slot_custom' ? 'Custom Slot PDF' : 'Default Profile PDF'}
                            </a>
                          ) : app.resumeVersionUrl ? (
                            <span className="text-slate-600">
                              {app.resumeSource === 'slot_custom' ? 'Custom Slot PDF on file' : 'Default PDF on file'}
                            </span>
                          ) : (
                            <span className="text-slate-400">No PDF uploaded</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="info">{app.status}</Badge>
                          <p className="mt-1 text-[11px] text-slate-500">{app.currentRound}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <PaginationBar
                  page={appsPage}
                  pageSize={PAGE_SIZE}
                  total={workspace?.applications.length ?? 0}
                  onPageChange={setAppsPage}
                  itemLabel="applications"
                />
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 4: SLOT INTERVIEWS & SCHEDULE */}
      {activeTab === 'schedule' && (
        <div className="space-y-4">
          {(workspace?.events.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Calendar className="h-5 w-5" />}
              title="No interviews or assessments scheduled for this slot"
              description="Schedule a round event to automatically notify shortlisted candidates in this slot."
              action={
                can('calendar:write') && (
                  <Button size="sm" onClick={() => setScheduleOpen(true)}>
                    <Plus className="h-4 w-4" /> Schedule Event
                  </Button>
                )
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {workspace?.events.map((ev) => (
                <Card key={ev.id} className="p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <Badge variant="info">{ev.eventType.replace(/_/g, ' ')}</Badge>
                      <h3 className="mt-2 text-sm font-bold text-uai-navy">{ev.title}</h3>
                    </div>
                    <Badge variant="success">{ev.status}</Badge>
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-slate-600">
                    <p className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {formatDate(ev.date)} • {ev.startTime} – {ev.endTime}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {ev.locationOrLink}
                    </p>
                    {ev.panelMembers.length > 0 && (
                      <p className="text-[11px] text-slate-500">
                        Panel: {ev.panelMembers.join(', ')}
                      </p>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* INLINE STUDENT RECORD MODAL */}
      <Modal
        open={Boolean(inspectedStudent)}
        onClose={() => setInspectedStudent(null)}
        title={inspectedStudent?.student.fullName ?? 'Student Record'}
        subtitle={
          inspectedStudent
            ? `${inspectedStudent.student.rollNumber} • ${inspectedStudent.student.batch}`
            : ''
        }
      >
        {inspectedStudent && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-uai-border bg-uai-canvas p-3.5 sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Email</span>
                <p className="font-semibold text-uai-navy">{inspectedStudent.student.email}</p>
              </div>
              <div>
                <span className="text-slate-500">Phone</span>
                <p className="font-semibold text-uai-navy">{inspectedStudent.student.phone || '—'}</p>
              </div>
              <div>
                <span className="text-slate-500">CGPA / Backlogs</span>
                <p className="font-semibold text-uai-navy">
                  {inspectedStudent.student.cgpa} CGPA • {inspectedStudent.student.activeBacklogs} backlogs
                </p>
              </div>
              <div>
                <span className="text-slate-500">10th / 12th %</span>
                <p className="font-semibold text-uai-navy">
                  {inspectedStudent.student.tenthPercent}% / {inspectedStudent.student.twelfthPercent}%
                </p>
              </div>
              <div>
                <span className="text-slate-500">Verification</span>
                <p className="font-semibold text-uai-navy">{inspectedStudent.student.verificationStatus}</p>
              </div>
              <div>
                <span className="text-slate-500">Placement Status</span>
                <p className="font-semibold text-uai-navy">
                  {inspectedStudent.student.placementStatus.replace(/_/g, ' ')}
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 font-semibold text-slate-700">Skills</p>
              <div className="flex flex-wrap gap-1.5">
                {inspectedStudent.student.skills.length > 0 ? (
                  inspectedStudent.student.skills.map((sk) => (
                    <Badge key={sk} variant="neutral">
                      {sk}
                    </Badge>
                  ))
                ) : (
                  <span className="text-slate-400">No skills listed</span>
                )}
              </div>
            </div>

            {(() => {
              const docUrl = inspectedStudent.resumeVersionUrl || inspectedStudent.student.resumeUrl;
              if (!docUrl || !/^https?:\/\//i.test(docUrl)) return null;
              return (
                <a
                  href={docUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-uai-royal hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {inspectedStudent.resumeSource === 'slot_custom'
                    ? 'Open Custom Slot PDF Resume'
                    : 'Open Default Profile PDF Resume'}
                </a>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* CONFIGURE ROUNDS MODAL */}
      <Modal
        open={stagesOpen}
        onClose={() => setStagesOpen(false)}
        title="Configure Slot Rounds"
        subtitle={`Customize stages for ${drive.companyName} — ${drive.title}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveStages(e)} className="space-y-4">
          <RecruitmentStagesEditor driveId={drive.id} stages={stagesDraft} onChange={setStagesDraft} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setStagesOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingStages}>
              {savingStages ? 'Saving...' : 'Save Rounds'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* UPDATE CANDIDATE PROGRESSION MODAL */}
      <Modal
        open={Boolean(editingCandidate)}
        onClose={() => setEditingCandidate(null)}
        title={`Update Progress — ${editingCandidate?.studentName ?? ''}`}
        subtitle={editingCandidate?.currentStageName}
      >
        <form onSubmit={(e) => void handleUpdateCandidate(e)} className="space-y-3 text-xs">
          {candidateModalError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {candidateModalError}
            </div>
          )}
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Target Round</label>
            <select
              value={updateForm.targetStageId}
              onChange={(e) => setUpdateForm({ ...updateForm, targetStageId: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {activeStages.map((s) => (
                <option key={s.stageId} value={s.stageId}>
                  {s.stageOrder}. {s.stageName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Stage Status</label>
            <select
              value={updateForm.stageStatus}
              onChange={(e) =>
                setUpdateForm({ ...updateForm, stageStatus: e.target.value as CandidateStageStatus })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {(Object.keys(CANDIDATE_STAGE_STATUS_META) as CandidateStageStatus[]).map((st) => (
                <option key={st} value={st}>
                  {CANDIDATE_STAGE_STATUS_META[st].label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Score (0–100)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="any"
                placeholder="Optional (0–100)"
                value={updateForm.score}
                onChange={(e) => setUpdateForm({ ...updateForm, score: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Offer CTC (LPA)</label>
              <input
                type="number"
                step="0.1"
                value={updateForm.offerCtcLpa}
                onChange={(e) => setUpdateForm({ ...updateForm, offerCtcLpa: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">Interviewer Notes</label>
            <textarea
              rows={3}
              value={updateForm.interviewerNotes}
              onChange={(e) => setUpdateForm({ ...updateForm, interviewerNotes: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingCandidate(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingCandidate}>
              {savingCandidate ? 'Saving...' : 'Save & Notify'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* CANDIDATE STAGE HISTORY MODAL */}
      <Modal
        open={Boolean(historyCandidate)}
        onClose={() => setHistoryCandidate(null)}
        title={`Stage History — ${historyCandidate?.studentName ?? ''}`}
        subtitle={`${drive.companyName} • ${drive.title}`}
      >
        {historyCandidate && (
          <div className="space-y-2.5 text-xs">
            {historyCandidate.stageHistory.map((h) => (
              <div
                key={h.historyId}
                className="flex items-start justify-between rounded-lg border border-uai-border bg-uai-canvas p-3"
              >
                <div>
                  <p className="font-bold text-uai-navy">{h.stageName}</p>
                  <p className="text-slate-600">{h.feedback || 'Stage updated'}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {new Date(h.updatedAt).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="text-right">
                  <Badge variant="info">{h.status.replace(/_/g, ' ')}</Badge>
                  {h.score !== undefined && (
                    <p className="mt-1 font-semibold text-uai-royal">{h.score}/100</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* FULL CANDIDATE DETAILS MODAL (EYE BUTTON) */}
      <Modal
        open={Boolean(detailCandidate)}
        onClose={() => setDetailCandidate(null)}
        title={detailCandidate ? detailCandidate.studentName : ''}
        subtitle={
          detailCandidate
            ? `${detailCandidate.studentRollNumber} • ${detailCandidate.studentBatch} • ${drive.companyName}`
            : ''
        }
        maxWidth="max-w-xl"
      >
        {detailCandidate && (() => {
          const matched = workspace?.eligibleStudents.find(
            (e) => e.student.id === detailCandidate.studentId
          );
          return (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-uai-border bg-uai-canvas p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Current Round</p>
                  <p className="mt-0.5 font-semibold text-uai-navy">{detailCandidate.currentStageName}</p>
                </div>
                <div className="rounded-lg border border-uai-border bg-uai-canvas p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Stage Status</p>
                  <div className="mt-0.5">
                    <Badge variant={CANDIDATE_STAGE_STATUS_META[detailCandidate.stageStatus].variant}>
                      {CANDIDATE_STAGE_STATUS_META[detailCandidate.stageStatus].label}
                    </Badge>
                  </div>
                </div>
                <div className="rounded-lg border border-uai-border bg-uai-canvas p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Eval Score</p>
                  <p className="mt-0.5 font-semibold text-uai-royal">
                    {detailCandidate.score !== undefined ? `${detailCandidate.score} / 100` : 'Not scored'}
                  </p>
                </div>
                <div className="rounded-lg border border-uai-border bg-uai-canvas p-2.5">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">
                    {matched ? 'CGPA / Backlogs' : 'Overall Status'}
                  </p>
                  <p className="mt-0.5 font-semibold text-uai-navy">
                    {matched
                      ? `${matched.student.cgpa} CGPA • ${matched.student.activeBacklogs} BL`
                      : detailCandidate.overallStatus.replace(/_/g, ' ')}
                  </p>
                </div>
              </div>

              {matched && (
                <div className="rounded-xl border border-uai-border bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-uai-navy">{matched.student.branch}</p>
                      <p className="text-[11px] text-slate-500">
                        {matched.student.email} • {matched.student.phone || 'Phone N/A'}
                      </p>
                    </div>
                    {(() => {
                      const docUrl = matched.resumeVersionUrl || matched.student.resumeUrl;
                      if (!docUrl || !/^https?:\/\//i.test(docUrl)) return null;
                      return (
                        <a
                          href={docUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-uai-border px-2.5 py-1 text-[11px] font-semibold text-uai-royal hover:bg-blue-50"
                        >
                          <ExternalLink className="h-3 w-3" /> Resume PDF
                        </a>
                      );
                    })()}
                  </div>
                  {matched.student.skills.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {matched.student.skills.map((sk) => (
                        <Badge key={sk} variant="neutral">{sk}</Badge>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {detailCandidate.interviewerNotes && (
                <div className="rounded-xl border border-uai-border bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-700">Interviewer Notes</p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-600">{detailCandidate.interviewerNotes}</p>
                </div>
              )}

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Stage History ({detailCandidate.stageHistory.length})
                </p>
                <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                  {detailCandidate.stageHistory.map((h) => (
                    <div
                      key={h.historyId}
                      className="flex items-start justify-between rounded-lg border border-uai-border bg-uai-canvas p-2.5"
                    >
                      <div>
                        <p className="font-bold text-uai-navy">{h.stageName}</p>
                        <p className="text-slate-600">{h.feedback || 'Stage updated'}</p>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {new Date(h.updatedAt).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <div className="text-right">
                        <Badge variant="info">{h.status.replace(/_/g, ' ')}</Badge>
                        {h.score !== undefined && (
                          <p className="mt-1 font-semibold text-uai-royal">{h.score}/100</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <Button type="button" variant="outline" onClick={() => setDetailCandidate(null)}>
                  Close
                </Button>
                {can('recruitment:advance') && (
                  <Button
                    type="button"
                    onClick={() => {
                      const target = detailCandidate;
                      setDetailCandidate(null);
                      openUpdateCandidate(target);
                    }}
                  >
                    Update Progress <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* SCHEDULE SLOT EVENT MODAL */}
      <Modal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        title="Schedule Slot Event"
        subtitle={`Notifies shortlisted candidates in ${drive.companyName} — ${drive.title}`}
      >
        <form onSubmit={(e) => void handleCreateEvent(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Event Title</label>
            <input
              required
              value={scheduleForm.title}
              onChange={(e) => setScheduleForm({ ...scheduleForm, title: e.target.value })}
              placeholder="e.g., Technical Round 1 Panel"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Event Type</label>
              <select
                value={scheduleForm.eventType}
                onChange={(e) =>
                  setScheduleForm({ ...scheduleForm, eventType: e.target.value as any })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="pre_placement_talk">Pre-Placement Talk</option>
                <option value="online_test">Online Test</option>
                <option value="technical_interview">Technical Interview</option>
                <option value="hr_interview">HR Interview</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Date</label>
              <input
                type="date"
                required
                value={scheduleForm.date}
                onChange={(e) => setScheduleForm({ ...scheduleForm, date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Start Time</label>
              <input
                type="time"
                required
                value={scheduleForm.startTime}
                onChange={(e) => setScheduleForm({ ...scheduleForm, startTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">End Time</label>
              <input
                type="time"
                required
                value={scheduleForm.endTime}
                onChange={(e) => setScheduleForm({ ...scheduleForm, endTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Venue or Meeting Link</label>
            <input
              required
              value={scheduleForm.locationOrLink}
              onChange={(e) => setScheduleForm({ ...scheduleForm, locationOrLink: e.target.value })}
              placeholder="e.g., Auditorium B / https://teams.microsoft.com/..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Panel Members (comma-separated)</label>
            <input
              value={scheduleForm.panelMembers}
              onChange={(e) => setScheduleForm({ ...scheduleForm, panelMembers: e.target.value })}
              placeholder="Dr. Rao, Sarah (Recruiter)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={savingEvent} onClick={() => setScheduleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingEvent} loading={savingEvent}>
              {savingEvent ? 'Scheduling...' : 'Create & Notify Candidates'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={bulkRejectConfirmOpen}
        onClose={() => busyId !== 'bulk-apps' && setBulkRejectConfirmOpen(false)}
        onConfirm={() => {
          void handleBulkApps('rejected').finally(() => setBulkRejectConfirmOpen(false));
        }}
        title="Reject Selected Slot Applications"
        message={`Reject ${selectedAppIds.length} selected application(s) in this placement slot? Rejected students will be notified according to your email automation rules.`}
        confirmLabel="Yes, Reject Selected"
        variant="danger"
        loading={busyId === 'bulk-apps'}
      />
    </div>
  );
}
