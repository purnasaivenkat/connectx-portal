import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  GitMerge,
  History,
  Layers,
  Plus,
  Search,
  Settings2,
  Star,
  Users,
  XCircle,
} from 'lucide-react';
import {
  type BatchCohort,
  type CandidatePipelineItem,
  type CandidateStageStatus,
  type OverallSelectionStatus,
  type PlacementDrive,
  type RecruitmentStage,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import { drivesService, recruitmentService } from '@/services/api';
import { formatDateTime } from '@/utils/formatters';
import {
  CANDIDATE_STAGE_STATUS_META,
  isEliminatedStatus,
  OVERALL_STATUS_META,
  STAGE_TYPE_PRESETS,
} from '@/utils/recruitmentStages';
import { Badge, Button, Card, CardHeader, EmptyState, Modal, PageHeader, PaginationBar, StatCard } from '@/components/ui';
import { RecruitmentStagesEditor } from '@/components/recruitment/RecruitmentStagesEditor';

export function RecruitmentSelectionPage() {
  const { can } = useAuth();
  const { batches } = useSystemConfig();
  const [searchParams] = useSearchParams();
  const [pipeline, setPipeline] = useState<CandidatePipelineItem[]>([]);
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [driveFilter, setDriveFilter] = useState<string>(() => searchParams.get('driveId') || 'ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Aggregate view filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OverallSelectionStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;
  const [saving, setSaving] = useState(false);

  // Modals
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<CandidatePipelineItem | null>(null);
  const [historyCandidate, setHistoryCandidate] = useState<CandidatePipelineItem | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [draftStages, setDraftStages] = useState<RecruitmentStage[]>([]);
  const [savingStages, setSavingStages] = useState(false);

  const [addForm, setAddForm] = useState({
    driveId: '',
    studentName: '',
    studentRollNumber: '',
    studentBatch: (batches[0] || '1st Year') as BatchCohort,
    currentStageId: '',
    stageStatus: 'scheduled' as CandidateStageStatus,
    score: '' as string,
    interviewerNotes: '',
  });

  const [progressForm, setProgressForm] = useState({
    targetStageId: '',
    stageStatus: 'in_progress' as CandidateStageStatus,
    score: '' as string,
    interviewerNotes: '',
    offerCtcLpa: 0,
  });

  const loadAll = async (selectedDriveId = driveFilter) => {
    setLoading(true);
    setError(null);
    try {
      const [dr, pip] = await Promise.all([
        drivesService.list(),
        recruitmentService.listPipeline(selectedDriveId),
      ]);
      setDrives(dr);
      setPipeline(pip);
      if (dr.length > 0 && !addForm.driveId) {
        const firstDrive = dr[0];
        const firstActiveStage =
          firstDrive.recruitmentStages.find((s) => s.isActive) ?? firstDrive.recruitmentStages[0];
        setAddForm((f) => ({
          ...f,
          driveId: firstDrive.id,
          currentStageId: firstActiveStage?.stageId ?? '',
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recruitment pipeline');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll(driveFilter);
  }, [driveFilter]);

  const selectedDrive = useMemo(
    () => drives.find((d) => d.id === driveFilter) ?? null,
    [drives, driveFilter]
  );

  const activeDriveStages = useMemo(() => {
    if (!selectedDrive) return [];
    return selectedDrive.recruitmentStages
      .filter((s) => s.isActive)
      .slice()
      .sort((a, b) => a.stageOrder - b.stageOrder);
  }, [selectedDrive]);

  const selectedAddDrive = useMemo(
    () => drives.find((d) => d.id === addForm.driveId) ?? null,
    [drives, addForm.driveId]
  );

  const selectedAddDriveStages = useMemo(() => {
    if (!selectedAddDrive) return [];
    return selectedAddDrive.recruitmentStages
      .filter((s) => s.isActive)
      .slice()
      .sort((a, b) => a.stageOrder - b.stageOrder);
  }, [selectedAddDrive]);

  const handleOpenAddModal = () => {
    const targetDrive = selectedDrive ?? drives[0] ?? null;
    const firstStage = targetDrive
      ? targetDrive.recruitmentStages.find((s) => s.isActive) ?? targetDrive.recruitmentStages[0]
      : undefined;
    setAddForm({
      driveId: targetDrive?.id ?? '',
      studentName: '',
      studentRollNumber: '',
      studentBatch: (batches[0] || '1st Year') as BatchCohort,
      currentStageId: firstStage?.stageId ?? '',
      stageStatus: 'scheduled',
      score: '',
      interviewerNotes: '',
    });
    setAddOpen(true);
  };

  const handleAddCandidate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const drive = drives.find((d) => d.id === addForm.driveId);
    if (!drive) return;
    const stage =
      drive.recruitmentStages.find((s) => s.stageId === addForm.currentStageId) ??
      drive.recruitmentStages[0];
    if (!stage) return;

    const parsedScore = addForm.score.trim() ? Number(addForm.score) : undefined;
    setError(null);
    setSaving(true);
    try {
      const created = await recruitmentService.addCandidate({
        driveId: drive.id,
        driveTitle: drive.title,
        companyName: drive.companyName,
        studentName: addForm.studentName.trim(),
        studentRollNumber: addForm.studentRollNumber.trim(),
        studentBatch: addForm.studentBatch,
        currentStageId: stage.stageId,
        currentStageName: stage.stageName,
        stageStatus: addForm.stageStatus,
        score: parsedScore !== undefined && Number.isFinite(parsedScore) ? parsedScore : undefined,
        interviewerNotes: addForm.interviewerNotes.trim() || undefined,
      });
      setPipeline((prev) => [created, ...prev]);
      setAddOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add candidate to pipeline');
    } finally {
      setSaving(false);
    }
  };

  const openUpdateModal = (item: CandidatePipelineItem) => {
    setEditing(item);
    setProgressForm({
      targetStageId: item.currentStageId,
      stageStatus: item.stageStatus,
      score: item.score !== undefined ? String(item.score) : '',
      interviewerNotes: item.interviewerNotes ?? '',
      offerCtcLpa: item.offerCtcLpa ?? 0,
    });
  };

  const editingDriveStages = useMemo(() => {
    if (!editing) return [];
    const drive = drives.find((d) => d.id === editing.driveId);
    if (!drive) return [];
    return drive.recruitmentStages
      .filter((s) => s.isActive)
      .slice()
      .sort((a, b) => a.stageOrder - b.stageOrder);
  }, [editing, drives]);

  const nextSequentialStage = useMemo(() => {
    if (!editing || editingDriveStages.length === 0) return null;
    const idx = editingDriveStages.findIndex((s) => s.stageId === editing.currentStageId);
    if (idx === -1 || idx + 1 >= editingDriveStages.length) return null;
    return editingDriveStages[idx + 1];
  }, [editing, editingDriveStages]);

  const handleSaveProgress = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing || saving) return;
    setSaving(true);
    const targetStage =
      editingDriveStages.find((s) => s.stageId === progressForm.targetStageId) ??
      editingDriveStages[0];
    const targetStageId = targetStage?.stageId ?? editing.currentStageId;
    const targetStageName = targetStage?.stageName ?? editing.currentStageName;
    const isOfferUpdate = ['selected', 'offer_released', 'offer_accepted'].includes(
      progressForm.stageStatus
    );

    const parsedScore = progressForm.score.trim() ? Number(progressForm.score) : undefined;
    try {
      const updated = await recruitmentService.advanceStage(editing.id, {
        targetStageId,
        targetStageName,
        stageStatus: progressForm.stageStatus,
        score: parsedScore !== undefined && Number.isFinite(parsedScore) ? parsedScore : undefined,
        interviewerNotes: progressForm.interviewerNotes,
        offerCtcLpa: isOfferUpdate && progressForm.offerCtcLpa > 0 ? progressForm.offerCtcLpa : undefined,
      });
      setPipeline((prev) => prev.map((p) => (p.id === editing.id ? updated : p)));
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save candidate progress');
    } finally {
      setSaving(false);
    }
  };

  const handlePassAndAdvance = async () => {
    if (!editing || !nextSequentialStage || saving) return;
    setSaving(true);
    const parsedScore = progressForm.score.trim() ? Number(progressForm.score) : undefined;
    try {
      const updated = await recruitmentService.advanceStage(editing.id, {
        targetStageId: nextSequentialStage.stageId,
        targetStageName: nextSequentialStage.stageName,
        stageStatus:
          nextSequentialStage.stageType === 'offer_released' ? 'offer_released' : 'scheduled',
        score: parsedScore !== undefined && Number.isFinite(parsedScore) ? parsedScore : undefined,
        interviewerNotes: progressForm.interviewerNotes,
        offerCtcLpa:
          nextSequentialStage.stageType === 'offer_released' && progressForm.offerCtcLpa > 0
            ? progressForm.offerCtcLpa
            : undefined,
      });
      setPipeline((prev) => prev.map((p) => (p.id === editing.id ? updated : p)));
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance candidate');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenConfigureRounds = () => {
    if (!selectedDrive) return;
    setDraftStages(structuredClone(selectedDrive.recruitmentStages));
    setConfigOpen(true);
  };

  const handleSaveConfiguredRounds = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDrive) return;
    setSavingStages(true);
    setError(null);
    try {
      const updatedDrive = await drivesService.updateStages(selectedDrive.id, draftStages);
      setDrives((prev) => prev.map((d) => (d.id === updatedDrive.id ? updatedDrive : d)));
      const refreshedPipeline = await recruitmentService.listPipeline(driveFilter);
      setPipeline(refreshedPipeline);
      setConfigOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update recruitment rounds');
    } finally {
      setSavingStages(false);
    }
  };

  // Drive-specific metrics
  const activeDriveCandidates = useMemo(
    () => pipeline.filter((c) => !isEliminatedStatus(c.overallStatus) && !isEliminatedStatus(c.stageStatus)),
    [pipeline]
  );

  const eliminatedCandidates = useMemo(
    () => pipeline.filter((c) => isEliminatedStatus(c.overallStatus) || isEliminatedStatus(c.stageStatus)),
    [pipeline]
  );

  // Aggregate filtered candidates for "All Drives Pipeline"
  const filteredAggregateCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pipeline.filter((c) => {
      const matchQuery =
        !q ||
        c.studentName.toLowerCase().includes(q) ||
        c.studentRollNumber.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q) ||
        c.driveTitle.toLowerCase().includes(q) ||
        c.currentStageName.toLowerCase().includes(q);
      const matchStatus = statusFilter === 'ALL' || c.overallStatus === statusFilter;
      return matchQuery && matchStatus;
    });
  }, [pipeline, search, statusFilter]);

  const stageTypeLabel = (type: RecruitmentStage['stageType']) =>
    STAGE_TYPE_PRESETS.find((p) => p.type === type)?.label ?? 'Round';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recruitment & Selection Pipeline"
        description="Dynamic, company-specific interview rounds and candidate progression synced with each Placement Drive."
        actions={
          <>
            <select
              aria-label="Select placement drive pipeline"
              value={driveFilter}
              onChange={(e) => setDriveFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-uai-navy focus:border-uai-royal focus:outline-none"
            >
              <option value="ALL">All Drives Pipeline</option>
              {drives.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.companyName} — {d.roleName} ({d.recruitmentStages.filter((s) => s.isActive).length} rounds)
                </option>
              ))}
            </select>

            {selectedDrive && can('drives:write') && (
              <Button variant="outline" size="sm" onClick={handleOpenConfigureRounds}>
                <Settings2 className="h-4 w-4" />
                Configure Rounds
              </Button>
            )}

            {can('recruitment:advance') && drives.length > 0 && (
              <Button size="sm" onClick={handleOpenAddModal}>
                <Plus className="h-4 w-4" />
                Add Candidate
              </Button>
            )}
          </>
        }
      />

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <Card className="p-10 text-center text-sm text-slate-500">
          Loading recruitment pipeline...
        </Card>
      ) : drives.length === 0 ? (
        <EmptyState
          icon={<GitMerge className="h-5 w-5" />}
          title="No placement drives configured yet"
          description="Create a Placement Drive and define its company-specific recruitment rounds to launch the dynamic pipeline."
          action={
            <Link to="/drives">
              <Button size="sm">
                <Plus className="h-4 w-4" /> Create Placement Drive
              </Button>
            </Link>
          }
        />
      ) : selectedDrive ? (
        /* ================================================================
           SPECIFIC DRIVE DYNAMIC PIPELINE VIEW
           ================================================================ */
        <div className="space-y-5">
          {/* Drive Pipeline Summary Bar */}
          <Card className="p-4">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-uai-navy">{selectedDrive.companyName}</span>
                  <span className="text-sm text-slate-600">— {selectedDrive.title}</span>
                  <Badge variant="info">{activeDriveStages.length} Active Rounds</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {activeDriveStages.map((s) => `${s.stageOrder}. ${s.stageName}`).join('  →  ')}
                </p>
              </div>
              <div className="flex flex-wrap gap-4 text-xs">
                <div className="rounded-lg border border-uai-border bg-white px-3 py-1.5 text-center">
                  <p className="font-bold text-uai-navy">{pipeline.length}</p>
                  <p className="text-[10px] text-slate-500">Total</p>
                </div>
                <div className="rounded-lg border border-uai-border bg-uai-royal-tint/40 px-3 py-1.5 text-center">
                  <p className="font-bold text-uai-royal">{activeDriveCandidates.length}</p>
                  <p className="text-[10px] text-slate-500">Active</p>
                </div>
                <div className="rounded-lg border border-uai-border bg-uai-green-tint px-3 py-1.5 text-center">
                  <p className="font-bold text-uai-green-dark">
                    {
                      pipeline.filter(
                        (p) =>
                          p.overallStatus === 'selected' ||
                          p.overallStatus === 'offer_released' ||
                          p.overallStatus === 'offer_accepted'
                      ).length
                    }
                  </p>
                  <p className="text-[10px] text-slate-500">Selected / Offered</p>
                </div>
                <div className="rounded-lg border border-uai-border bg-rose-50/70 px-3 py-1.5 text-center">
                  <p className="font-bold text-rose-700">{eliminatedCandidates.length}</p>
                  <p className="text-[10px] text-slate-500">Rejected / Failed</p>
                </div>
              </div>
            </div>
          </Card>

          {/* Horizontally Scrollable Dynamic Round Columns */}
          {activeDriveStages.length === 0 ? (
            <EmptyState
              icon={<Settings2 className="h-5 w-5" />}
              title="No active rounds configured for this drive"
              description="Click Configure Rounds to add or activate recruitment stages for this company."
              action={
                can('drives:write') && (
                  <Button size="sm" onClick={handleOpenConfigureRounds}>
                    Configure Rounds
                  </Button>
                )
              }
            />
          ) : (
            <div className="flex gap-4 overflow-x-auto pb-4">
              {activeDriveStages.map((stage) => {
                // Only active (non-rejected/failed/declined) candidates appear as active in round columns
                const stageCandidates = activeDriveCandidates.filter(
                  (c) => c.currentStageId === stage.stageId
                );
                const stageEliminatedCount = eliminatedCandidates.filter(
                  (c) => c.currentStageId === stage.stageId
                ).length;

                return (
                  <div
                    key={stage.stageId}
                    className="w-80 shrink-0 rounded-xl border border-uai-border bg-white p-3 shadow-xs"
                  >
                    <div className="mb-3 border-b border-uai-border/70 pb-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex h-5 shrink-0 items-center justify-center rounded bg-uai-navy px-1.5 text-[10px] font-bold text-white">
                            Round {stage.stageOrder}
                          </span>
                          <h3 className="truncate text-xs font-bold text-uai-navy" title={stage.stageName}>
                            {stage.stageName}
                          </h3>
                        </div>
                        <Badge variant="info">{stageCandidates.length}</Badge>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                        <span>{stageTypeLabel(stage.stageType)}</span>
                        {stageEliminatedCount > 0 && (
                          <span className="text-rose-600">{stageEliminatedCount} eliminated here</span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {stageCandidates.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-uai-border bg-slate-50/50 p-5 text-center text-xs text-slate-400">
                          No active candidates in this round
                        </div>
                      ) : (
                        stageCandidates.map((cand) => {
                          const statusMeta = CANDIDATE_STAGE_STATUS_META[cand.stageStatus];
                          return (
                            <Card key={cand.id} className="p-3.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-uai-navy">
                                    {cand.studentName}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    {cand.studentRollNumber} • Batch {cand.studentBatch}
                                  </p>
                                </div>
                                {cand.score !== undefined && (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-uai-green-tint px-1.5 py-0.5 text-[11px] font-semibold text-uai-green-dark">
                                    <Star className="h-3 w-3 fill-uai-green text-uai-green" />
                                    {cand.score}
                                  </span>
                                )}
                              </div>

                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                                <span className="text-[11px] font-medium text-uai-royal">
                                  {cand.companyName}
                                </span>
                              </div>

                              {cand.interviewerNotes && (
                                <p className="mt-2 line-clamp-2 rounded bg-slate-50 p-2 text-[11px] text-slate-600">
                                  {cand.interviewerNotes}
                                </p>
                              )}

                              {cand.offerCtcLpa && (
                                <div className="mt-2 flex items-center gap-1 text-xs font-semibold text-uai-green-dark">
                                  <Award className="h-3.5 w-3.5" /> Offer: {cand.offerCtcLpa} LPA
                                </div>
                              )}

                              <div className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-2.5">
                                {can('recruitment:advance') && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="flex-1"
                                    onClick={() => openUpdateModal(cand)}
                                  >
                                    Update Progress <ArrowRight className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setHistoryCandidate(cand)}
                                  title="View stage history"
                                >
                                  <History className="h-3.5 w-3.5" />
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

          {/* Eliminated / Rejected / Declined Candidates Section */}
          {eliminatedCandidates.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader
                title="Rejected / Failed / Offer Declined Candidates"
                subtitle="Excluded from active round counts while preserving full feedback and stage history"
                action={<Badge variant="danger">{eliminatedCandidates.length}</Badge>}
              />
              <div className="divide-y divide-slate-100">
                {eliminatedCandidates.map((cand) => {
                  const meta = CANDIDATE_STAGE_STATUS_META[cand.stageStatus];
                  return (
                    <div
                      key={cand.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-uai-navy">
                          {cand.studentName} ({cand.studentRollNumber})
                        </p>
                        <p className="text-slate-500">
                          Stopped at: <strong>{cand.currentStageName}</strong>
                          {cand.interviewerNotes ? ` • ${cand.interviewerNotes}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                        <Button variant="ghost" size="sm" onClick={() => setHistoryCandidate(cand)}>
                          <History className="h-3.5 w-3.5" /> History
                        </Button>
                        {can('recruitment:advance') && (
                          <Button variant="outline" size="sm" onClick={() => openUpdateModal(cand)}>
                            Re-evaluate
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      ) : (
        /* ================================================================
           ALL DRIVES AGGREGATE VIEW (Without mixing incompatible stages)
           ================================================================ */
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total in Pipeline"
              value={pipeline.length}
              hint={`Across ${drives.length} configured drives`}
              icon={<Users className="h-5 w-5" />}
              accentClass="bg-uai-royal-tint text-uai-royal"
            />
            <StatCard
              label="Active Candidates"
              value={activeDriveCandidates.length}
              hint="Currently progressing through rounds"
              icon={<GitMerge className="h-5 w-5" />}
              accentClass="bg-uai-navy/10 text-uai-navy"
            />
            <StatCard
              label="Selected / Offers"
              value={
                pipeline.filter(
                  (p) =>
                    p.overallStatus === 'selected' ||
                    p.overallStatus === 'offer_released' ||
                    p.overallStatus === 'offer_accepted'
                ).length
              }
              hint="Offers released or accepted"
              icon={<CheckCircle2 className="h-5 w-5" />}
              accentClass="bg-uai-green-tint text-uai-green-dark"
            />
            <StatCard
              label="Rejected / Declined"
              value={eliminatedCandidates.length}
              hint="Not counted in active rounds"
              icon={<XCircle className="h-5 w-5" />}
              accentClass="bg-rose-50 text-rose-700"
            />
          </div>

          {/* Per-Drive Configured Pipelines Overview */}
          <Card>
            <CardHeader
              title="Company-Specific Drive Pipelines"
              subtitle="Each drive maintains its own ordered rounds. Select a drive to open its dynamic stage board."
              action={<Badge variant="neutral">{drives.length} drives</Badge>}
            />
            <div className="divide-y divide-slate-100">
              {drives.map((drive) => {
                const driveItems = pipeline.filter((p) => p.driveId === drive.id);
                const driveActive = driveItems.filter(
                  (c) => !isEliminatedStatus(c.overallStatus) && !isEliminatedStatus(c.stageStatus)
                );
                const orderedStages = drive.recruitmentStages
                  .filter((s) => s.isActive)
                  .slice()
                  .sort((a, b) => a.stageOrder - b.stageOrder);

                return (
                  <div
                    key={drive.id}
                    className="flex flex-col justify-between gap-4 px-5 py-4 lg:flex-row lg:items-center"
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Layers className="h-4 w-4 text-uai-royal" />
                        <span className="text-sm font-bold text-uai-navy">{drive.companyName}</span>
                        <span className="text-xs text-slate-600">— {drive.title}</span>
                        <Badge variant="info">{orderedStages.length} rounds</Badge>
                        <Badge variant="success">{driveActive.length} active</Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {orderedStages.map((stg) => {
                          const cnt = driveActive.filter((c) => c.currentStageId === stg.stageId).length;
                          return (
                            <span
                              key={stg.stageId}
                              className="inline-flex items-center gap-1 rounded-md border border-uai-border bg-white px-2 py-0.5 text-[11px]"
                            >
                              <span className="font-semibold text-uai-navy">
                                {stg.stageOrder}. {stg.stageName}
                              </span>
                              <span className="rounded bg-uai-royal-tint px-1.5 text-[10px] font-bold text-uai-royal">
                                {cnt}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => setDriveFilter(drive.id)}
                    >
                      Open Drive Pipeline <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Cross-Drive Candidate Progress Table */}
          <Card className="overflow-hidden">
            <CardHeader
              title="All Candidates Progress Tracker"
              subtitle="Filterable overview across all drives and company-specific round names"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search candidate, company, stage..."
                      className="rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs focus:border-uai-royal focus:outline-none"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as OverallSelectionStatus | 'ALL')}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="ALL">All Overall Statuses</option>
                    <option value="active">Active in Pipeline</option>
                    <option value="on_hold">On Hold</option>
                    <option value="selected">Selected</option>
                    <option value="offer_released">Offer Released</option>
                    <option value="offer_accepted">Offer Accepted</option>
                    <option value="rejected">Rejected</option>
                    <option value="offer_declined">Offer Declined</option>
                  </select>
                </div>
              }
            />

            {filteredAggregateCandidates.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Users className="h-5 w-5" />}
                  title="No candidates in recruitment pipeline yet"
                  description="Add a shortlisted candidate or select an individual Placement Drive above to manage rounds."
                  action={
                    can('recruitment:advance') && (
                      <Button size="sm" onClick={handleOpenAddModal}>
                        <Plus className="h-4 w-4" /> Add Candidate
                      </Button>
                    )
                  }
                />
              </div>
            ) : (
              <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-uai-border bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-uai-navy">
                    <tr>
                      <th className="px-5 py-3">Candidate</th>
                      <th className="px-4 py-3">Company &amp; Drive</th>
                      <th className="px-4 py-3">Current Stage</th>
                      <th className="px-4 py-3">Stage Status</th>
                      <th className="px-4 py-3">Score</th>
                      <th className="px-4 py-3">Overall Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAggregateCandidates
                      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                      .map((cand) => {
                      const stMeta = CANDIDATE_STAGE_STATUS_META[cand.stageStatus];
                      const ovMeta = OVERALL_STATUS_META[cand.overallStatus];
                      return (
                        <tr key={cand.id} className="hover:bg-uai-royal-tint/25">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-uai-navy">{cand.studentName}</p>
                            <p className="text-xs text-slate-500">
                              {cand.studentRollNumber} • Batch {cand.studentBatch}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-uai-navy">{cand.companyName}</p>
                            <p className="text-xs text-slate-500">{cand.driveTitle}</p>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-uai-royal">
                            {cand.currentStageName}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={stMeta.variant}>{stMeta.label}</Badge>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-uai-navy">
                            {cand.score !== undefined ? `${cand.score}/100` : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={ovMeta.variant}>{ovMeta.label}</Badge>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setHistoryCandidate(cand)}
                              >
                                <History className="h-3.5 w-3.5" /> History
                              </Button>
                              {can('recruitment:advance') && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openUpdateModal(cand)}
                                >
                                  Update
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
              <PaginationBar
                total={filteredAggregateCandidates.length}
                page={page}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
                itemLabel="candidates"
              />
            </>
            )}
          </Card>
        </div>
      )}

      {/* ================================================================
          ADD CANDIDATE MODAL (Uses selected drive's dynamic rounds)
         ================================================================ */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Candidate to Selection Pipeline"
        subtitle="Selects the initial round from the drive's configured recruitment stages."
      >
        <form onSubmit={handleAddCandidate} className="space-y-3.5 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Placement Drive</label>
            <select
              required
              value={addForm.driveId}
              onChange={(e) => {
                const nextDriveId = e.target.value;
                const d = drives.find((item) => item.id === nextDriveId);
                const firstStage =
                  d?.recruitmentStages.find((s) => s.isActive) ?? d?.recruitmentStages[0];
                setAddForm({
                  ...addForm,
                  driveId: nextDriveId,
                  currentStageId: firstStage?.stageId ?? '',
                });
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {drives.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.companyName} — {d.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Candidate Name</label>
              <input
                required
                value={addForm.studentName}
                onChange={(e) => setAddForm({ ...addForm, studentName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Student ID / Roll No</label>
              <input
                required
                value={addForm.studentRollNumber}
                onChange={(e) => setAddForm({ ...addForm, studentRollNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Initial Round</label>
              <select
                required
                value={addForm.currentStageId}
                onChange={(e) => setAddForm({ ...addForm, currentStageId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {selectedAddDriveStages.map((st) => (
                  <option key={st.stageId} value={st.stageId}>
                    Round {st.stageOrder}: {st.stageName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Round Status</label>
              <select
                value={addForm.stageStatus}
                onChange={(e) =>
                  setAddForm({ ...addForm, stageStatus: e.target.value as CandidateStageStatus })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {Object.entries(CANDIDATE_STAGE_STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Batch</label>
              <select
                value={addForm.studentBatch}
                onChange={(e) => setAddForm({ ...addForm, studentBatch: e.target.value as BatchCohort })}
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
              <label className="mb-1 block text-xs font-medium text-slate-700">Score (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={addForm.score}
                onChange={(e) => setAddForm({ ...addForm, score: e.target.value })}
                placeholder="Optional"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes (optional)</label>
            <textarea
              rows={2}
              value={addForm.interviewerNotes}
              onChange={(e) => setAddForm({ ...addForm, interviewerNotes: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>Add to Pipeline</Button>
          </div>
        </form>
      </Modal>

      {/* ================================================================
          UPDATE CANDIDATE PROGRESS MODAL
         ================================================================ */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Update Progress: ${editing.studentName}` : ''}
        subtitle={editing ? `${editing.companyName} — ${editing.driveTitle}` : ''}
      >
        <form onSubmit={handleSaveProgress} className="space-y-4 text-sm">
          {nextSequentialStage &&
            !isEliminatedStatus(progressForm.stageStatus) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-uai-green/40 bg-uai-green-tint p-3 text-xs">
                <span className="font-medium text-uai-green-dark">
                  Quick action: Move to Round {nextSequentialStage.stageOrder} ({nextSequentialStage.stageName})
                </span>
                <Button type="button" size="sm" loading={saving} onClick={() => void handlePassAndAdvance()}>
                  Pass &amp; Advance <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Target Recruitment Stage</label>
              <select
                value={progressForm.targetStageId}
                onChange={(e) => setProgressForm({ ...progressForm, targetStageId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {editingDriveStages.map((st) => (
                  <option key={st.stageId} value={st.stageId}>
                    Round {st.stageOrder}: {st.stageName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Assessment / Interview Status</label>
              <select
                value={progressForm.stageStatus}
                onChange={(e) =>
                  setProgressForm({
                    ...progressForm,
                    stageStatus: e.target.value as CandidateStageStatus,
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {Object.entries(CANDIDATE_STAGE_STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Evaluation Score (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={progressForm.score}
                onChange={(e) => setProgressForm({ ...progressForm, score: e.target.value })}
                placeholder="Optional"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {(progressForm.stageStatus === 'selected' ||
              progressForm.stageStatus === 'offer_released' ||
              progressForm.stageStatus === 'offer_accepted') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Offer CTC (LPA)</label>
                <input
                  type="number"
                  step="0.5"
                  value={progressForm.offerCtcLpa}
                  onChange={(e) =>
                    setProgressForm({ ...progressForm, offerCtcLpa: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Feedback &amp; Interviewer Notes</label>
            <textarea
              rows={3}
              value={progressForm.interviewerNotes}
              onChange={(e) =>
                setProgressForm({ ...progressForm, interviewerNotes: e.target.value })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Assessment feedback, strengths, areas to probe in next round..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>Save Progress</Button>
          </div>
        </form>
      </Modal>

      {/* ================================================================
          STAGE HISTORY MODAL
         ================================================================ */}
      <Modal
        open={Boolean(historyCandidate)}
        onClose={() => setHistoryCandidate(null)}
        title={historyCandidate ? `Stage History: ${historyCandidate.studentName}` : ''}
        subtitle={
          historyCandidate
            ? `${historyCandidate.studentRollNumber} • ${historyCandidate.companyName} (${historyCandidate.driveTitle})`
            : ''
        }
      >
        {historyCandidate && (
          <div className="space-y-3">
            {historyCandidate.stageHistory.length === 0 ? (
              <p className="text-xs text-slate-500">No stage history entries recorded.</p>
            ) : (
              historyCandidate.stageHistory
                .slice()
                .reverse()
                .map((entry) => {
                  const meta = CANDIDATE_STAGE_STATUS_META[entry.status];
                  return (
                    <div
                      key={entry.historyId}
                      className="rounded-xl border border-uai-border bg-white p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-uai-navy">{entry.stageName}</span>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </div>
                      {entry.score !== undefined && (
                        <p className="mt-1 font-medium text-uai-royal">Score: {entry.score}/100</p>
                      )}
                      {entry.feedback && <p className="mt-1 text-slate-600">{entry.feedback}</p>}
                      <p className="mt-1.5 text-[10px] text-slate-400">
                        Updated {formatDateTime(entry.updatedAt)}
                      </p>
                    </div>
                  );
                })
            )}
          </div>
        )}
      </Modal>

      {/* ================================================================
          CONFIGURE DRIVE RECRUITMENT ROUNDS MODAL
         ================================================================ */}
      <Modal
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        title={selectedDrive ? `Configure Rounds: ${selectedDrive.companyName}` : 'Configure Rounds'}
        subtitle="Changes sync directly to the Placement Drive and update the Pipeline UI automatically."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveConfiguredRounds} className="space-y-4">
          {selectedDrive && (
            <RecruitmentStagesEditor
              driveId={selectedDrive.id}
              stages={draftStages}
              onChange={setDraftStages}
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setConfigOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingStages}>
              {savingStages ? 'Saving Rounds...' : 'Save Recruitment Process'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
