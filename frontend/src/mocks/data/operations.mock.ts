import type {
  AnalyticsOverview,
  AuditLogEntry,
  CalendarEvent,
  EmailAutomationRule,
  EmailCampaign,
  EmailLogEntry,
  EmailTemplate,
  Hackathon,
  PlacementGuideline,
  PlatformSettings,
  RagDocument,
} from '@/types';

export const MOCK_HACKATHONS: Hackathon[] = [];

export const MOCK_GUIDELINES: PlacementGuideline[] = [];

export const MOCK_RAG_DOCUMENTS: RagDocument[] = [];

export const MOCK_EMAIL_TEMPLATES: EmailTemplate[] = [
  {
    id: 'tpl-auto-applied',
    name: 'Application Submitted Receipt',
    subject: '[ConnectX] Application Received: {{role_name}} at {{company_name}}',
    category: 'application_receipt',
    triggerEvent: 'application_submitted',
    bodyTemplate:
      'Dear {{student_name}} ({{roll_number}}),\n\nYou have successfully applied for {{role_name}} ({{drive_type}}) at {{company_name}} under {{drive_title}}.\n\nCurrent Stage: {{round_name}}.\n\nBest regards,\nConnectX Placement Cell — Universal AI University',
    bodyPreview:
      'Dear {{student_name}}, you have successfully applied for {{role_name}} ({{drive_type}}) at {{company_name}}.',
    variables: ['student_name', 'roll_number', 'company_name', 'role_name', 'drive_type', 'drive_title', 'round_name'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-auto-eligibility',
    name: 'Eligibility Screening Status',
    subject: '[ConnectX] Eligibility Update for {{company_name}} — {{drive_title}}',
    category: 'reminder',
    triggerEvent: 'eligibility_evaluated',
    bodyTemplate:
      'Dear {{student_name}},\n\nYour application for {{company_name}} ({{drive_title}}) has completed automated eligibility screening.\n\nStatus: {{stage_status}}\nNotes: {{feedback}}\n\nRegards,\nConnectX Placement Cell',
    bodyPreview:
      'Eligibility screening status for {{company_name}} ({{drive_title}}): {{stage_status}}.',
    variables: ['student_name', 'company_name', 'drive_title', 'stage_status', 'feedback'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-auto-shortlisted',
    name: 'Company Shortlist Notification',
    subject: 'Shortlisted: {{company_name}} — {{drive_title}}',
    category: 'shortlist_alert',
    triggerEvent: 'shortlisted',
    bodyTemplate:
      'Congratulations {{student_name}}!\n\nYou have been shortlisted for {{company_name}} ({{role_name}}).\n\nStarting Round: {{round_name}}\nPlease check your ConnectX Student Portal calendar for schedule updates.\n\nBest wishes,\nConnectX Placement Cell',
    bodyPreview:
      'Congratulations {{student_name}}! You have been shortlisted for {{company_name}} ({{role_name}}) — {{round_name}}.',
    variables: ['student_name', 'company_name', 'role_name', 'round_name'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-auto-round-scheduled',
    name: 'Recruitment Round Update',
    subject: '[{{company_name}}] {{round_name}} Status: {{stage_status}}',
    category: 'round_update',
    triggerEvent: 'round_scheduled',
    bodyTemplate:
      'Dear {{student_name}},\n\nYour recruitment stage for {{company_name}} ({{drive_title}}) has been updated.\n\nRound: {{round_name}}\nStatus: {{stage_status}}\nFeedback / Notes: {{feedback}}\n\nRegards,\nConnectX Placement Cell',
    bodyPreview:
      'Your stage {{round_name}} for {{company_name}} is now {{stage_status}}.',
    variables: ['student_name', 'company_name', 'drive_title', 'round_name', 'stage_status', 'feedback'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-auto-round-passed',
    name: 'Round Cleared & Next Round Invite',
    subject: 'Congratulations! Cleared {{round_name}} — {{company_name}}',
    category: 'round_update',
    triggerEvent: 'round_passed',
    bodyTemplate:
      'Congratulations {{student_name}}!\n\nYou have cleared {{round_name}} for {{company_name}} ({{drive_title}}) and are moving forward to {{next_round_name}}.\n\nFeedback: {{feedback}}\n\nKeep preparing!\nConnectX Placement Cell',
    bodyPreview:
      'Congratulations {{student_name}}! You cleared {{round_name}} at {{company_name}} and advance to {{next_round_name}}.',
    variables: ['student_name', 'company_name', 'drive_title', 'round_name', 'next_round_name', 'feedback'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-auto-round-hold',
    name: 'Evaluation On Hold Notice',
    subject: '[{{company_name}}] Update on {{round_name}}',
    category: 'round_update',
    triggerEvent: 'round_on_hold',
    bodyTemplate:
      'Dear {{student_name}},\n\nYour evaluation for {{round_name}} at {{company_name}} is currently On Hold pending final panel review.\n\nNotes: {{feedback}}\nWe will notify you as soon as the panel finalizes the shortlist.\n\nRegards,\nConnectX Placement Cell',
    bodyPreview:
      'Your evaluation for {{round_name}} at {{company_name}} is currently On Hold.',
    variables: ['student_name', 'company_name', 'round_name', 'feedback'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-auto-rejected',
    name: 'Application Outcome Notice',
    subject: '[{{company_name}}] Recruitment Update — {{drive_title}}',
    category: 'rejection_notice',
    triggerEvent: 'round_failed',
    bodyTemplate:
      'Dear {{student_name}},\n\nThank you for participating in the {{company_name}} ({{drive_title}}) process. Unfortunately, you were not shortlisted beyond {{round_name}}.\n\nFeedback: {{feedback}}\nStay focused—more campus drives are open on ConnectX.\n\nWarm regards,\nConnectX Placement Cell',
    bodyPreview:
      'Thank you for participating in {{company_name}}. Outcome after {{round_name}}: Not selected.',
    variables: ['student_name', 'company_name', 'drive_title', 'round_name', 'feedback'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-auto-interview',
    name: 'Interview / Assessment Slot Invite',
    subject: 'Schedule Confirmed: {{company_name}} — {{round_name}} on {{interview_date}}',
    category: 'interview_invite',
    triggerEvent: 'interview_scheduled',
    bodyTemplate:
      'Dear {{student_name}},\n\nYour {{round_name}} slot for {{company_name}} is scheduled.\n\nDate: {{interview_date}}\nTime: {{interview_time}}\nLocation / Meeting Link: {{location_or_link}}\n\nPlease report 15 minutes early.\nConnectX Placement Cell',
    bodyPreview:
      'Slot confirmed for {{company_name}} {{round_name}} on {{interview_date}} at {{interview_time}} ({{location_or_link}}).',
    variables: ['student_name', 'company_name', 'round_name', 'interview_date', 'interview_time', 'location_or_link'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tpl-auto-offer',
    name: 'Final Selection & Offer Letter',
    subject: 'Offer Released! Congratulations on {{company_name}} ({{offer_ctc}})',
    category: 'offer_congrats',
    triggerEvent: 'offer_released',
    bodyTemplate:
      'Heartiest Congratulations {{student_name}}!\n\nYou have been selected by {{company_name}} for {{drive_title}} with an offer package of {{offer_ctc}}.\n\nPlease review the offer terms with the Placement Cell.\n\nCongratulations from Universal AI University!',
    bodyPreview:
      'Congratulations {{student_name}}! Offer released by {{company_name}} ({{offer_ctc}}).',
    variables: ['student_name', 'company_name', 'drive_title', 'offer_ctc'],
    updatedAt: new Date().toISOString(),
  },
];

export const MOCK_EMAIL_RULES: EmailAutomationRule[] = [
  {
    id: 'rule-01',
    triggerEvent: 'application_submitted',
    label: 'Application Submitted Confirmation',
    description: 'Auto-email student when they apply for an internship or full-time drive.',
    templateId: 'tpl-auto-applied',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-02',
    triggerEvent: 'eligibility_evaluated',
    label: 'Eligibility Check Result',
    description: 'Notify student if eligibility screening passes or flags missing criteria.',
    templateId: 'tpl-auto-eligibility',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-03',
    triggerEvent: 'shortlisted',
    label: 'Company Shortlist Alert',
    description: 'Auto-email when shortlisted from Applications or added to Recruitment Pipeline.',
    templateId: 'tpl-auto-shortlisted',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-04',
    triggerEvent: 'round_scheduled',
    label: 'Round Scheduled / In Progress',
    description: 'Notify candidate when moved into or scheduled for any dynamic round.',
    templateId: 'tpl-auto-round-scheduled',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-05',
    triggerEvent: 'round_passed',
    label: 'Round Passed & Next Round Advance',
    description: 'Congratulate candidate when passing a round and advancing to the next stage.',
    templateId: 'tpl-auto-round-passed',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-06',
    triggerEvent: 'round_on_hold',
    label: 'Evaluation On Hold',
    description: 'Inform candidate when round status is marked On Hold.',
    templateId: 'tpl-auto-round-hold',
    enabled: true,
    requireApproval: true,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-07',
    triggerEvent: 'round_failed',
    label: 'Rejection / Not Selected Notice',
    description: 'Queue or send polite outcome email when candidate fails or is rejected.',
    templateId: 'tpl-auto-rejected',
    enabled: true,
    requireApproval: true,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-08',
    triggerEvent: 'interview_scheduled',
    label: 'Calendar Interview / Test Slot Invite',
    description: 'Auto-send room or meeting link details when an interview slot is created.',
    templateId: 'tpl-auto-interview',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-09',
    triggerEvent: 'selected',
    label: 'Final Selection Congratulations',
    description: 'Send selection email when candidate reaches final Selected status.',
    templateId: 'tpl-auto-offer',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-10',
    triggerEvent: 'offer_released',
    label: 'Offer Letter & CTC Released',
    description: 'Send official offer details including package CTC.',
    templateId: 'tpl-auto-offer',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-11',
    triggerEvent: 'offer_accepted',
    label: 'Offer Accepted Confirmation',
    description: 'Confirm student placement acceptance with Placement Cell.',
    templateId: 'tpl-auto-offer',
    enabled: true,
    requireApproval: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'rule-12',
    triggerEvent: 'offer_declined',
    label: 'Offer Declined Record',
    description: 'Acknowledge declined offer for placement compliance records.',
    templateId: 'tpl-auto-rejected',
    enabled: false,
    requireApproval: true,
    updatedAt: new Date().toISOString(),
  },
];

export const MOCK_EMAIL_CAMPAIGNS: EmailCampaign[] = [];

export const MOCK_EMAIL_LOGS: EmailLogEntry[] = [];

export const MOCK_CALENDAR_EVENTS: CalendarEvent[] = [];

export const MOCK_ANALYTICS: AnalyticsOverview = {
  totalRegisteredStudents: 0,
  eligibleStudents: 0,
  placedStudents: 0,
  placementRatePercent: 0,
  activeDrivesCount: 0,
  partnerCompaniesCount: 0,
  avgPackageLpa: 0,
  highestPackageLpa: 0,
  totalOffersReleased: 0,
  batchMetrics: [
    { batch: '2023-2027', eligibleStudents: 0, placedStudents: 0, placementRatePercent: 0, avgCtcLpa: 0, highestCtcLpa: 0 },
    { batch: '2024-2028', eligibleStudents: 0, placedStudents: 0, placementRatePercent: 0, avgCtcLpa: 0, highestCtcLpa: 0 },
    { batch: '2025-2029', eligibleStudents: 0, placedStudents: 0, placementRatePercent: 0, avgCtcLpa: 0, highestCtcLpa: 0 },
  ],
  monthlyTrends: [],
  ctcDistribution: [],
};

export const MOCK_SETTINGS: PlatformSettings = {
  academicCycle: '2026-27',
  institutionName: 'Universal AI University — ConnectX Placement Cell',
  placementCellEmail: 'placements@universalai.in',
  maxOffersPerStudent: 2,
  dreamTierThresholdLpa: 12.0,
  superDreamThresholdLpa: 18.0,
  autoVerifyCgpaFromErp: true,
  allowStudentSelfWithdrawBeforeShortlist: true,
  resendSenderDomain: 'notifications.universalai.in',
  ragModelName: 'gemini-2.5-flash + pgvector-text-embedding-004',
};

export const MOCK_AUDIT_LOGS: AuditLogEntry[] = [];
