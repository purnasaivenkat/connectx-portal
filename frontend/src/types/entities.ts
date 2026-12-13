import type { BatchCohort } from './common';

/**
 * Shared Domain Entities matching PostgreSQL / Supabase Database Schema.
 * Both Admin Portal and Student Portal rely on these exact field definitions.
 */

// ---------------------------------------------------------------------------
// 1. Student Records (Admin view of shared `students` table)
// ---------------------------------------------------------------------------
export type VerificationStatus = 'verified' | 'pending' | 'flagged';
export type PlacementStatus = 'unplaced' | 'placed_dream' | 'placed_core' | 'opted_out';

export interface StudentRecord {
  id: string;
  userId: string;
  rollNumber: string;
  fullName: string;
  email: string;
  phone: string;
  batch: BatchCohort;
  cgpa: number;
  activeBacklogs: number;
  tenthPercent: number;
  twelfthPercent: number;
  skills: string[];
  resumeUrl?: string;
  resumeUpdatedAt?: string;
  verificationStatus: VerificationStatus;
  placementStatus: PlacementStatus;
  placedCompanyName?: string;
  placedPackageLpa?: number;
  applicationsCount: number;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// 2. Company Management (`companies` table)
// ---------------------------------------------------------------------------
export type CompanyTier = 'dream' | 'super_dream' | 'core' | 'startup';
export type CompanyStatus = 'active' | 'onboarding' | 'archived';

export interface Company {
  id: string;
  name: string;
  industry: string;
  tier: CompanyTier;
  website: string;
  hqLocation: string;
  hrContactName: string;
  hrContactEmail: string;
  hrContactPhone: string;
  mouSigned: boolean;
  status: CompanyStatus;
  avgCtcLpa: number;
  totalDrivesCount: number;
  totalHiresCount: number;
  notes?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// 3. Placement Drives & Eligibility Engine (`placement_drives` table)
// ---------------------------------------------------------------------------
export type DriveType = 'full_time' | 'internship' | 'ppo_internship';
export type DriveStatus = 'draft' | 'open' | 'ongoing' | 'closed' | 'cancelled';

export interface EligibilityCriteria {
  minCgpa: number;
  maxBacklogs: number;
  allowedBatches: BatchCohort[];
  minTenthPercent?: number;
  minTwelfthPercent?: number;
  allowAlreadyPlaced: boolean;
}

export interface PlacementDrive {
  id: string;
  companyId: string;
  companyName: string;
  title: string;
  roleName: string;
  driveType: DriveType;
  ctcDisplay: string;
  ctcNumericLpa: number;
  stipendDisplay?: string;
  location: string;
  workMode: 'onsite' | 'hybrid' | 'remote';
  status: DriveStatus;
  applicationDeadline: string;
  driveDate: string;
  eligibility: EligibilityCriteria;
  recruitmentStages: RecruitmentStage[];
  applicantsCount: number;
  shortlistedCount: number;
  selectedCount: number;
  description: string;
  createdBy: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// 4. Applications (`applications` table)
// ---------------------------------------------------------------------------
export type ApplicationStatus =
  | 'applied'
  | 'eligible'
  | 'ineligible'
  | 'shortlisted'
  | 'in_process'
  | 'offered'
  | 'rejected'
  | 'withdrawn';

export interface Application {
  id: string;
  driveId: string;
  driveTitle: string;
  companyName: string;
  studentId: string;
  studentName: string;
  studentRollNumber: string;
  studentBatch: BatchCohort;
  studentCgpa: number;
  status: ApplicationStatus;
  currentRound: string;
  eligibilityPassed: boolean;
  eligibilityFailReason?: string;
  resumeVersionUrl?: string;
  appliedAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// 5. Dynamic Recruitment & Selection Pipeline (`recruitment_stages` & `candidate_stage_history`)
// ---------------------------------------------------------------------------
export type RecruitmentStageType =
  | 'resume_shortlisting'
  | 'online_assessment'
  | 'aptitude_test'
  | 'coding_assessment'
  | 'technical_interview'
  | 'technical_interview_1'
  | 'technical_interview_2'
  | 'technical_interview_3'
  | 'managerial_interview'
  | 'hr_interview'
  | 'group_discussion'
  | 'assignment'
  | 'final_selection'
  | 'offer_released'
  | 'custom';

export interface RecruitmentStage {
  stageId: string;
  driveId: string;
  stageName: string;
  stageOrder: number;
  stageType: RecruitmentStageType;
  isActive: boolean;
}

export type CandidateStageStatus =
  | 'pending'
  | 'scheduled'
  | 'in_progress'
  | 'passed'
  | 'failed'
  | 'on_hold'
  | 'selected'
  | 'rejected'
  | 'offer_released'
  | 'offer_accepted'
  | 'offer_declined';

export type OverallSelectionStatus =
  | 'active'
  | 'on_hold'
  | 'selected'
  | 'rejected'
  | 'offer_released'
  | 'offer_accepted'
  | 'offer_declined';

export interface CandidateStageHistory {
  historyId: string;
  applicationId: string;
  stageId: string;
  stageName: string;
  status: CandidateStageStatus;
  feedback?: string;
  score?: number;
  updatedAt: string;
}

export interface CandidatePipelineItem {
  id: string;
  applicationId: string;
  driveId: string;
  driveTitle: string;
  companyName: string;
  studentId: string;
  studentName: string;
  studentRollNumber: string;
  studentBatch: BatchCohort;
  currentStageId: string;
  currentStageName: string;
  stageStatus: CandidateStageStatus;
  overallStatus: OverallSelectionStatus;
  score?: number;
  interviewerNotes?: string;
  offerCtcLpa?: number;
  offerReleasedAt?: string;
  stageHistory: CandidateStageHistory[];
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// 6. Hackathons Hub (`hackathons` table)
// ---------------------------------------------------------------------------
export type HackathonStatus = 'upcoming' | 'registration_open' | 'live' | 'judging' | 'completed';

export interface Hackathon {
  id: string;
  title: string;
  organizer: string;
  sponsorCompanyName?: string;
  mode: 'online' | 'offline' | 'hybrid';
  status: HackathonStatus;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  maxTeamSize: number;
  prizePool: string;
  ppoOpportunity: boolean;
  registeredTeamsCount: number;
  tracks: string[];
  description: string;
}

// ---------------------------------------------------------------------------
// 7. Placement Guidelines (`guidelines` table)
// ---------------------------------------------------------------------------
export type GuidelineCategory =
  | 'eligibility_policy'
  | 'offer_rules'
  | 'code_of_conduct'
  | 'internship_policy'
  | 'interview_etiquette';

export interface PlacementGuideline {
  id: string;
  title: string;
  category: GuidelineCategory;
  version: string;
  summary: string;
  content: string;
  isPublishedToStudents: boolean;
  indexedInRag: boolean;
  attachmentFileName?: string;
  updatedBy: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// 8. RAG Assistant & Knowledge Base (`rag_documents` & queries)
// ---------------------------------------------------------------------------
export type RagIndexStatus = 'indexed' | 'processing' | 'failed';

export interface RagDocument {
  id: string;
  title: string;
  sourceType: 'guideline' | 'company_jd' | 'placement_policy' | 'faq';
  storagePath: string;
  chunkCount: number;
  status: RagIndexStatus;
  lastIndexedAt: string;
  uploadedBy: string;
}

export interface RagCitation {
  documentId: string;
  documentTitle: string;
  excerpt: string;
  similarityScore: number;
}

export interface RagChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: RagCitation[];
  createdAt: string;
}

// ---------------------------------------------------------------------------
// 9. Email Automation (`email_templates`, `email_automation_rules`, `email_campaigns`, `email_logs`)
// ---------------------------------------------------------------------------
export type EmailCampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';

export type EmailTriggerEvent =
  | 'application_submitted'
  | 'eligibility_evaluated'
  | 'shortlisted'
  | 'round_scheduled'
  | 'round_passed'
  | 'round_on_hold'
  | 'round_failed'
  | 'interview_scheduled'
  | 'selected'
  | 'offer_released'
  | 'offer_accepted'
  | 'offer_declined';

export type EmailLogStatus = 'queued' | 'sent' | 'failed' | 'skipped_rule_disabled';

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  category:
    | 'drive_announcement'
    | 'application_receipt'
    | 'shortlist_alert'
    | 'interview_invite'
    | 'round_update'
    | 'offer_congrats'
    | 'rejection_notice'
    | 'reminder';
  triggerEvent?: EmailTriggerEvent;
  bodyTemplate: string;
  bodyPreview: string;
  variables: string[];
  updatedAt: string;
}

export interface EmailAutomationRule {
  id: string;
  triggerEvent: EmailTriggerEvent;
  label: string;
  description: string;
  templateId: string;
  enabled: boolean;
  requireApproval: boolean;
  updatedAt: string;
}

export interface EmailLogEntry {
  id: string;
  triggerEvent: EmailTriggerEvent;
  templateId: string;
  recipientEmail: string;
  recipientName: string;
  companyName: string;
  driveTitle: string;
  roundName?: string;
  subject: string;
  bodyRendered: string;
  status: EmailLogStatus;
  providerMessageId?: string;
  createdAt: string;
}

export interface EmailCampaign {
  id: string;
  name: string;
  templateId: string;
  templateName: string;
  audienceLabel: string;
  recipientCount: number;
  deliveredCount: number;
  openRatePercent: number;
  status: EmailCampaignStatus;
  scheduledAt?: string;
  sentAt?: string;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// 10. Calendar & Interview Scheduling (`calendar_events` table)
// ---------------------------------------------------------------------------
export type CalendarEventType = 'pre_placement_talk' | 'online_test' | 'technical_interview' | 'hr_interview' | 'hackathon' | 'deadline';

export interface CalendarEvent {
  id: string;
  title: string;
  eventType: CalendarEventType;
  driveId?: string;
  companyName?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  locationOrLink: string;
  panelMembers: string[];
  assignedStudentsCount: number;
  status: 'scheduled' | 'completed' | 'rescheduled' | 'cancelled';
}

// ---------------------------------------------------------------------------
// 11. Analytics & Reports (`analytics_summary` via PostgreSQL)
// ---------------------------------------------------------------------------
export interface BatchPlacementMetric {
  batch: BatchCohort;
  eligibleStudents: number;
  placedStudents: number;
  placementRatePercent: number;
  avgCtcLpa: number;
  highestCtcLpa: number;
}

export interface MonthlyTrendPoint {
  month: string;
  offersCount: number;
  drivesCount: number;
}

export interface AnalyticsOverview {
  totalRegisteredStudents: number;
  eligibleStudents: number;
  placedStudents: number;
  placementRatePercent: number;
  activeDrivesCount: number;
  partnerCompaniesCount: number;
  avgPackageLpa: number;
  highestPackageLpa: number;
  totalOffersReleased: number;
  batchMetrics: BatchPlacementMetric[];
  monthlyTrends: MonthlyTrendPoint[];
  ctcDistribution: { range: string; count: number }[];
}

// ---------------------------------------------------------------------------
// 12. Settings & Audit Logs (`platform_settings`, `audit_logs`)
// ---------------------------------------------------------------------------
export interface PlatformSettings {
  academicCycle: string;
  institutionName: string;
  placementCellEmail: string;
  maxOffersPerStudent: number;
  dreamTierThresholdLpa: number;
  superDreamThresholdLpa: number;
  autoVerifyCgpaFromErp: boolean;
  allowStudentSelfWithdrawBeforeShortlist: boolean;
  resendSenderDomain: string;
  ragModelName: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetResource: string;
  timestamp: string;
}
