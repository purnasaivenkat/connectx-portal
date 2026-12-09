import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Award, GitMerge, Plus, Star } from 'lucide-react';
import {
  ACADEMIC_BATCHES,
  type BatchCohort,
  type CandidatePipelineItem,
  type PlacementDrive,
  type RecruitmentStage,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { drivesService, recruitmentService } from '@/services/api';
import { Badge, Button, Card, Modal, PageHeader } from '@/components/ui';

const STAGES: { key: RecruitmentStage; label: string }[] = [
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'online_assessment', label: 'Online Assessment' },
  { key: 'technical_round_1', label: 'Tech Round 1' },
  { key: 'technical_round_2', label: 'Tech Round 2' },
  { key: 'hr_round', label: 'HR Round' },
  { key: 'offered', label: 'Offered' },
  { key: 'offer_accepted', label: 'Offer Accepted' },
];

export function RecruitmentSelectionPage() {
  const { can } = useAuth();
  const [pipeline, setPipeline] = useState<CandidatePipelineItem[]>([]);
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [driveFilter, setDriveFilter] = useState<string>('ALL');
  const [editing, setEditing] = useState<CandidatePipelineItem | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const [addForm, setAddForm] = useState({
    driveId: '',
    customCompanyName: '',
    customDriveTitle: '',
    studentName: '',
    studentRollNumber: '',
    studentBatch: '2023-2027' as BatchCohort,
    stage: 'shortlisted' as RecruitmentStage,
    score: 85,
    interviewerNotes: '',
  });

  const [stageForm, setStageForm] = useState({
    stage: 'technical_round_1' as RecruitmentStage,
    score: 85,
    interviewerNotes: '',
    offerCtcLpa: 12,
  });

  useEffect(() => {
    drivesService.list().then((dr) => {
      setDrives(dr);
      if (dr[0]) setAddForm((f) => ({ ...f, driveId: dr[0].id }));
    });
  }, []);

  useEffect(() => {
    recruitmentService.listPipeline(driveFilter).then(setPipeline);
  }, [driveFilter]);

  const handleAddCandidate = async (e: FormEvent) => {
    e.preventDefault();
    const drive = drives.find((d) => d.id === addForm.driveId);
    const created = await recruitmentService.addCandidate({
      driveId: drive?.id ?? 'custom-drive',
      driveTitle: drive?.title ?? addForm.customDriveTitle.trim(),
      companyName: drive?.companyName ?? addForm.customCompanyName.trim(),
      studentName: addForm.studentName.trim(),
      studentRollNumber: addForm.studentRollNumber.trim(),
      studentBatch: addForm.studentBatch,
      stage: addForm.stage,
      score: addForm.score,
      interviewerNotes: addForm.interviewerNotes.trim() || undefined,
    });
    setPipeline((prev) => [created, ...prev]);
    setAddOpen(false);
    setAddForm((prev) => ({
      ...prev,
      customCompanyName: '',
      customDriveTitle: '',
      studentName: '',
      studentRollNumber: '',
      interviewerNotes: '',
    }));
  };

  const openAdvanceModal = (item: CandidatePipelineItem) => {
    setEditing(item);
    setStageForm({
      stage: item.stage,
      score: item.score ?? 85,
      interviewerNotes: item.interviewerNotes ?? '',
      offerCtcLpa: item.offerCtcLpa ?? 12,
    });
  };

  const handleSaveStage = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const isOffer = stageForm.stage === 'offered' || stageForm.stage === 'offer_accepted';
    const updated = await recruitmentService.advanceStage(editing.id, stageForm.stage, {
      score: stageForm.score,
      interviewerNotes: stageForm.interviewerNotes,
      offerCtcLpa: isOffer ? stageForm.offerCtcLpa : undefined,
    });
    setPipeline((prev) => prev.map((p) => (p.id === editing.id ? updated : p)));
    setEditing(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recruitment & Selection Pipeline"
        description="Track round-by-round candidate progress, interview feedback scores, and offer release status."
        actions={
          <>
            <select
              value={driveFilter}
              onChange={(e) => setDriveFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="ALL">All Drives Pipeline</option>
              {drives.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.companyName} — {d.roleName}
                </option>
              ))}
            </select>
            {can('recruitment:advance') && (
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Candidate
              </Button>
            )}
          </>
        }
      />

      {/* Horizontal Scrollable Pipeline Board */}
      <div className="flex gap-4 overflow-x-auto pb-4">
        {STAGES.map((stage) => {
          const candidates = pipeline.filter((c) => c.stage === stage.key);
          return (
            <div key={stage.key} className="w-72 shrink-0 rounded-xl border border-uai-border bg-white/85 p-3">
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5">
                  <GitMerge className="h-3.5 w-3.5 text-uai-royal" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-uai-navy">
                    {stage.label}
                  </h3>
                </div>
                <Badge variant="neutral">{candidates.length}</Badge>
              </div>

              <div className="space-y-2.5">
                {candidates.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-white/50 p-4 text-center text-xs text-slate-400">
                    No candidates
                  </div>
                ) : (
                  candidates.map((cand) => (
                    <Card key={cand.id} className="p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-uai-navy">{cand.studentName}</p>
                          <p className="text-[11px] text-slate-500">
                            {cand.studentRollNumber} • Batch {cand.studentBatch}
                          </p>
                        </div>
                        {cand.score !== undefined && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700">
                            <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                            {cand.score}
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-xs font-semibold text-uai-royal">{cand.companyName}</p>
                      {cand.interviewerNotes && (
                        <p className="mt-1.5 line-clamp-2 text-[11px] text-slate-500">
                          {cand.interviewerNotes}
                        </p>
                      )}

                      {cand.offerCtcLpa && (
                        <div className="mt-2 flex items-center gap-1 text-xs font-semibold text-uai-green-dark">
                          <Award className="h-3.5 w-3.5" /> Offer: {cand.offerCtcLpa} LPA
                        </div>
                      )}

                      {can('recruitment:advance') && (
                        <div className="mt-3 border-t border-slate-100 pt-2.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full"
                            onClick={() => openAdvanceModal(cand)}
                          >
                            Update Stage <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </Card>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Candidate Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Candidate to Selection Pipeline"
        subtitle="Places a shortlisted candidate into the recruitment round tracker."
      >
        <form onSubmit={handleAddCandidate} className="space-y-3.5 text-sm">
          {drives.length > 0 ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Placement Drive</label>
              <select
                required
                value={addForm.driveId}
                onChange={(e) => setAddForm({ ...addForm, driveId: e.target.value })}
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
                  value={addForm.customCompanyName}
                  onChange={(e) => setAddForm({ ...addForm, customCompanyName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Drive Title</label>
                <input
                  required
                  value={addForm.customDriveTitle}
                  onChange={(e) => setAddForm({ ...addForm, customDriveTitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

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
              <label className="mb-1 block text-xs font-medium text-slate-700">Roll Number</label>
              <input
                required
                value={addForm.studentRollNumber}
                onChange={(e) => setAddForm({ ...addForm, studentRollNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Batch</label>
              <select
                value={addForm.studentBatch}
                onChange={(e) => setAddForm({ ...addForm, studentBatch: e.target.value as BatchCohort })}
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
              <label className="mb-1 block text-xs font-medium text-slate-700">Initial Stage</label>
              <select
                value={addForm.stage}
                onChange={(e) => setAddForm({ ...addForm, stage: e.target.value as RecruitmentStage })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {STAGES.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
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
                onChange={(e) => setAddForm({ ...addForm, score: Number(e.target.value) })}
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
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add to Pipeline</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Update Pipeline: ${editing.studentName}` : ''}
        subtitle={editing ? `${editing.companyName} — ${editing.driveTitle}` : ''}
      >
        <form onSubmit={handleSaveStage} className="space-y-4 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Recruitment Stage</label>
            <select
              value={stageForm.stage}
              onChange={(e) => setStageForm({ ...stageForm, stage: e.target.value as RecruitmentStage })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {STAGES.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.label}
                </option>
              ))}
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Evaluation Score (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={stageForm.score}
                onChange={(e) => setStageForm({ ...stageForm, score: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {(stageForm.stage === 'offered' || stageForm.stage === 'offer_accepted') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Offer CTC (LPA)</label>
                <input
                  type="number"
                  step="0.5"
                  value={stageForm.offerCtcLpa}
                  onChange={(e) => setStageForm({ ...stageForm, offerCtcLpa: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Panel / Interviewer Notes</label>
            <textarea
              rows={3}
              value={stageForm.interviewerNotes}
              onChange={(e) => setStageForm({ ...stageForm, interviewerNotes: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Technical strengths, system design depth, communication feedback..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit">Save Stage Update</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
