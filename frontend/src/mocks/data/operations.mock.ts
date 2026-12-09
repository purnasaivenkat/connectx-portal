import type {
  AnalyticsOverview,
  AuditLogEntry,
  CalendarEvent,
  EmailCampaign,
  EmailTemplate,
  Hackathon,
  PlacementGuideline,
  PlatformSettings,
  RagDocument,
} from '@/types';

export const MOCK_HACKATHONS: Hackathon[] = [];

export const MOCK_GUIDELINES: PlacementGuideline[] = [];

export const MOCK_RAG_DOCUMENTS: RagDocument[] = [];

export const MOCK_EMAIL_TEMPLATES: EmailTemplate[] = [];

export const MOCK_EMAIL_CAMPAIGNS: EmailCampaign[] = [];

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
