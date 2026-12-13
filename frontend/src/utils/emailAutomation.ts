import type { CandidateStageStatus, EmailLogStatus, EmailTriggerEvent } from '@/types';
import type { BadgeVariant } from '@/components/ui/Badge';

export const EMAIL_TRIGGER_META: Record<
  EmailTriggerEvent,
  { label: string; description: string; badgeVariant: BadgeVariant }
> = {
  application_submitted: {
    label: 'Application Submitted',
    description: 'Sent when a student applies to an internship or full-time placement drive.',
    badgeVariant: 'info',
  },
  eligibility_evaluated: {
    label: 'Eligibility Screening',
    description: 'Sent when Eligibility Engine marks an application eligible or ineligible.',
    badgeVariant: 'neutral',
  },
  shortlisted: {
    label: 'Shortlisted for Company',
    description: 'Sent when a student is shortlisted for a drive or added to the pipeline.',
    badgeVariant: 'success',
  },
  round_scheduled: {
    label: 'Round Scheduled / Active',
    description: 'Sent when a candidate is scheduled or moved into an active recruitment round.',
    badgeVariant: 'info',
  },
  round_passed: {
    label: 'Round Passed & Advancing',
    description: 'Sent when a candidate clears a round and progresses to the next stage.',
    badgeVariant: 'success',
  },
  round_on_hold: {
    label: 'Candidate On Hold',
    description: 'Sent when a candidate evaluation is placed on hold for panel review.',
    badgeVariant: 'warning',
  },
  round_failed: {
    label: 'Not Selected / Rejected',
    description: 'Sent politely when a candidate fails a round or is rejected from the drive.',
    badgeVariant: 'danger',
  },
  interview_scheduled: {
    label: 'Interview / Test Slot',
    description: 'Sent when an interview panel, online test, or PPT slot is scheduled.',
    badgeVariant: 'info',
  },
  selected: {
    label: 'Final Selection',
    description: 'Sent when a candidate is marked Selected in the final recruitment stage.',
    badgeVariant: 'success',
  },
  offer_released: {
    label: 'Offer Released',
    description: 'Sent when a formal offer letter & CTC package is released to the student.',
    badgeVariant: 'success',
  },
  offer_accepted: {
    label: 'Offer Accepted Confirmation',
    description: 'Sent as confirmation when a student accepts a released placement offer.',
    badgeVariant: 'success',
  },
  offer_declined: {
    label: 'Offer Declined Notice',
    description: 'Recorded when a student declines a placement offer.',
    badgeVariant: 'warning',
  },
};

export const EMAIL_LOG_STATUS_META: Record<
  EmailLogStatus,
  { label: string; variant: BadgeVariant }
> = {
  sent: { label: 'Sent via Resend', variant: 'success' },
  queued: { label: 'Awaiting Approval', variant: 'warning' },
  failed: { label: 'Failed', variant: 'danger' },
  skipped_rule_disabled: { label: 'Skipped (Rule Off)', variant: 'neutral' },
};

export const EMAIL_TEMPLATE_VARIABLES = [
  'student_name',
  'roll_number',
  'company_name',
  'drive_title',
  'role_name',
  'drive_type',
  'round_name',
  'next_round_name',
  'stage_status',
  'interview_date',
  'interview_time',
  'location_or_link',
  'offer_ctc',
  'feedback',
] as const;

export const SAMPLE_EMAIL_VARIABLES: Record<string, string> = {
  student_name: 'Student Name',
  roll_number: 'UAI2026CS047',
  company_name: 'Partner Company',
  drive_title: 'Campus Placement Drive 2027',
  role_name: 'Software Engineer',
  drive_type: 'Full-Time',
  round_name: 'Technical Interview',
  next_round_name: 'HR Interview',
  stage_status: 'Passed',
  interview_date: '2026-12-20',
  interview_time: '10:30 AM',
  location_or_link: 'Placement Block Room A / Meet Link',
  offer_ctc: '14.0 LPA',
  feedback: 'Strong problem-solving and clean system design.',
};

export function renderEmailTemplate(
  templateText: string,
  variables: Record<string, string | number | undefined>
): string {
  return templateText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const value = variables[key];
    if (value !== undefined && value !== '') return String(value);
    return '—';
  });
}

export function mapStageStatusToTrigger(stageStatus: CandidateStageStatus): EmailTriggerEvent {
  switch (stageStatus) {
    case 'passed':
      return 'round_passed';
    case 'on_hold':
      return 'round_on_hold';
    case 'failed':
    case 'rejected':
      return 'round_failed';
    case 'selected':
      return 'selected';
    case 'offer_released':
      return 'offer_released';
    case 'offer_accepted':
      return 'offer_accepted';
    case 'offer_declined':
      return 'offer_declined';
    case 'pending':
    case 'scheduled':
    case 'in_progress':
    default:
      return 'round_scheduled';
  }
}
