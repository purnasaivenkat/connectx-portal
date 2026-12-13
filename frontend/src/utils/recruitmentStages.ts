import type {
  CandidateStageStatus,
  OverallSelectionStatus,
  RecruitmentStage,
  RecruitmentStageType,
} from '@/types';
import type { BadgeVariant } from '@/components/ui/Badge';

export const STAGE_TYPE_PRESETS: { type: RecruitmentStageType; label: string }[] = [
  { type: 'resume_shortlisting', label: 'Resume Shortlisting' },
  { type: 'online_assessment', label: 'Online Assessment' },
  { type: 'aptitude_test', label: 'Aptitude Test' },
  { type: 'coding_assessment', label: 'Coding Assessment' },
  { type: 'technical_interview', label: 'Technical Interview' },
  { type: 'technical_interview_1', label: 'Technical Interview 1' },
  { type: 'technical_interview_2', label: 'Technical Interview 2' },
  { type: 'technical_interview_3', label: 'Technical Interview 3' },
  { type: 'managerial_interview', label: 'Managerial Interview' },
  { type: 'hr_interview', label: 'HR Interview' },
  { type: 'group_discussion', label: 'Group Discussion' },
  { type: 'assignment', label: 'Assignment' },
  { type: 'final_selection', label: 'Final Selection' },
  { type: 'offer_released', label: 'Offer Released' },
  { type: 'custom', label: 'Custom Round' },
];

export const STAGE_TEMPLATES: {
  id: string;
  label: string;
  stages: { stageName: string; stageType: RecruitmentStageType }[];
}[] = [
  {
    id: 'standard-5',
    label: 'Standard 5-Round',
    stages: [
      { stageName: 'Resume Shortlisting', stageType: 'resume_shortlisting' },
      { stageName: 'Online Assessment', stageType: 'online_assessment' },
      { stageName: 'Technical Interview', stageType: 'technical_interview' },
      { stageName: 'HR Interview', stageType: 'hr_interview' },
      { stageName: 'Offer Released', stageType: 'offer_released' },
    ],
  },
  {
    id: 'fast-3',
    label: 'Fast-Track 3-Round',
    stages: [
      { stageName: 'Resume Shortlisting', stageType: 'resume_shortlisting' },
      { stageName: 'Technical & HR Panel', stageType: 'technical_interview' },
      { stageName: 'Offer Released', stageType: 'offer_released' },
    ],
  },
  {
    id: 'enterprise-7',
    label: 'Enterprise 7-Round',
    stages: [
      { stageName: 'Resume Shortlisting', stageType: 'resume_shortlisting' },
      { stageName: 'Online Assessment', stageType: 'online_assessment' },
      { stageName: 'Technical Round 1', stageType: 'technical_interview_1' },
      { stageName: 'Technical Round 2', stageType: 'technical_interview_2' },
      { stageName: 'Managerial Interview', stageType: 'managerial_interview' },
      { stageName: 'HR Interview', stageType: 'hr_interview' },
      { stageName: 'Offer Released', stageType: 'offer_released' },
    ],
  },
];

export const CANDIDATE_STAGE_STATUS_META: Record<
  CandidateStageStatus,
  { label: string; variant: BadgeVariant; isTerminalNegative?: boolean }
> = {
  pending: { label: 'Pending', variant: 'neutral' },
  scheduled: { label: 'Scheduled', variant: 'info' },
  in_progress: { label: 'In Progress', variant: 'info' },
  passed: { label: 'Passed', variant: 'success' },
  failed: { label: 'Failed', variant: 'danger', isTerminalNegative: true },
  on_hold: { label: 'On Hold', variant: 'warning' },
  selected: { label: 'Selected', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'danger', isTerminalNegative: true },
  offer_released: { label: 'Offer Released', variant: 'success' },
  offer_accepted: { label: 'Offer Accepted', variant: 'success' },
  offer_declined: { label: 'Offer Declined', variant: 'danger', isTerminalNegative: true },
};

export const OVERALL_STATUS_META: Record<
  OverallSelectionStatus,
  { label: string; variant: BadgeVariant }
> = {
  active: { label: 'Active in Pipeline', variant: 'info' },
  on_hold: { label: 'On Hold', variant: 'warning' },
  selected: { label: 'Selected', variant: 'success' },
  rejected: { label: 'Rejected / Eliminated', variant: 'danger' },
  offer_released: { label: 'Offer Released', variant: 'success' },
  offer_accepted: { label: 'Offer Accepted', variant: 'success' },
  offer_declined: { label: 'Offer Declined', variant: 'danger' },
};

export function isEliminatedStatus(status: CandidateStageStatus | OverallSelectionStatus): boolean {
  return status === 'failed' || status === 'rejected' || status === 'offer_declined';
}

export function deriveOverallStatus(stageStatus: CandidateStageStatus): OverallSelectionStatus {
  if (stageStatus === 'failed' || stageStatus === 'rejected') return 'rejected';
  if (stageStatus === 'offer_declined') return 'offer_declined';
  if (stageStatus === 'offer_accepted') return 'offer_accepted';
  if (stageStatus === 'offer_released') return 'offer_released';
  if (stageStatus === 'selected') return 'selected';
  if (stageStatus === 'on_hold') return 'on_hold';
  return 'active';
}

export function createStageDraft(
  driveId: string,
  stageName: string,
  stageType: RecruitmentStageType,
  stageOrder: number
): RecruitmentStage {
  return {
    stageId: `stg-${Math.random().toString(36).slice(2, 9)}`,
    driveId,
    stageName,
    stageOrder,
    stageType,
    isActive: true,
  };
}

export function normalizeStages(driveId: string, stages: RecruitmentStage[]): RecruitmentStage[] {
  return stages.map((stage, index) => ({
    ...stage,
    driveId,
    stageOrder: index + 1,
  }));
}

export function buildDefaultStages(driveId = 'draft'): RecruitmentStage[] {
  return normalizeStages(
    driveId,
    STAGE_TEMPLATES[0].stages.map((s, idx) => createStageDraft(driveId, s.stageName, s.stageType, idx + 1))
  );
}
