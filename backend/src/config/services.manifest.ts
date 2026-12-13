/**
 * Shared ConnectX Backend Services Manifest (Node.js + Express)
 * Aligned with the system architecture diagram and shared by Admin & Student Portals.
 */

export interface BackendServiceSpec {
  serviceKey: string;
  displayName: string;
  basePath: string;
  backingIntegrations: string[];
  adminAccess: string;
  studentAccess: string;
}

export const CONNECTX_BACKEND_SERVICES: BackendServiceSpec[] = [
  {
    serviceKey: 'auth',
    displayName: 'Authentication & Authorization',
    basePath: '/api/v1/auth',
    backingIntegrations: ['Supabase Auth', 'PostgreSQL users/roles'],
    adminAccess: 'Login + RBAC verification for super_admin, placement_officer, coordinator, faculty_viewer',
    studentAccess: 'Login/Register for student role (blocked on Admin Portal)',
  },
  {
    serviceKey: 'students',
    displayName: 'Student APIs',
    basePath: '/api/v1/students',
    backingIntegrations: ['PostgreSQL students', 'Supabase Storage (resumes)'],
    adminAccess: 'List, filter, inspect, verify/flag records, export CSV',
    studentAccess: 'Read/update own profile & upload own resume',
  },
  {
    serviceKey: 'companies-drives',
    displayName: 'Company & Drive APIs',
    basePath: '/api/v1/companies | /api/v1/drives',
    backingIntegrations: ['PostgreSQL companies, placement_drives'],
    adminAccess: 'Full company & drive CRUD, MOU status, publish/close drives',
    studentAccess: 'Read open/ongoing placement & internship listings',
  },
  {
    serviceKey: 'eligibility',
    displayName: 'Eligibility Engine',
    basePath: '/api/v1/drives/:id/check-eligibility',
    backingIntegrations: ['PostgreSQL students + placement_drives'],
    adminAccess: 'Bulk eligibility screening & override auditing',
    studentAccess: 'Real-time Eligibility Checker before applying',
  },
  {
    serviceKey: 'applications',
    displayName: 'Application Management',
    basePath: '/api/v1/applications',
    backingIntegrations: ['PostgreSQL applications'],
    adminAccess: 'Cross-drive review, bulk shortlist/reject, export',
    studentAccess: 'Submit application, track status, withdraw prior to shortlist',
  },
  {
    serviceKey: 'recruitment',
    displayName: 'Recruitment & Selection',
    basePath: '/api/v1/recruitment',
    backingIntegrations: ['PostgreSQL recruitment_pipeline'],
    adminAccess: 'Advance rounds, record interview scores/notes, release offers',
    studentAccess: 'View own round progression & accept/decline offers',
  },
  {
    serviceKey: 'scheduling',
    displayName: 'Scheduling Service',
    basePath: '/api/v1/calendar',
    backingIntegrations: ['PostgreSQL calendar_events', 'Calendar & Interview Events'],
    adminAccess: 'Schedule interview panels, PPTs, online tests, deadlines',
    studentAccess: 'Read assigned interview slots & placement calendar events',
  },
  {
    serviceKey: 'notifications',
    displayName: 'Notification Service',
    basePath: '/api/v1/emails',
    backingIntegrations: [
      'Microsoft 365 SMTP / Resend Transport',
      'PostgreSQL email_templates, email_automation_rules, email_campaigns, email_logs',
    ],
    adminAccess: 'Manage templates, rules, approval queue, campaigns, and delivery logs',
    studentAccess: 'Receives automated drive, shortlist, round, and offer emails',
  },
  {
    serviceKey: 'rag',
    displayName: 'RAG Service',
    basePath: '/api/v1/rag',
    backingIntegrations: ['AI Model & Document Retrieval', 'Supabase Storage + pgvector'],
    adminAccess: 'Upload/index policy & JD documents, query admin RAG assistant',
    studentAccess: 'Query Placement RAG Assistant over published policies/JDs',
  },
  {
    serviceKey: 'analytics',
    displayName: 'Analytics Service',
    basePath: '/api/v1/analytics',
    backingIntegrations: ['PostgreSQL aggregated views'],
    adminAccess: 'Placement rate, branch metrics, CTC bands, monthly velocity, CSV exports',
    studentAccess: 'No admin analytics access',
  },
];
