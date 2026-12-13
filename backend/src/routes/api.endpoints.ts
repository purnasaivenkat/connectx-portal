/**
 * Shared REST API Endpoints Catalog (`/api/v1`)
 * Used 1-to-1 by `frontend/src/services/api/` and the Student Portal frontend.
 */

export const API_ENDPOINTS = {
  auth: {
    login: 'POST /api/v1/auth/login',
    register: 'POST /api/v1/auth/register',
    me: 'GET /api/v1/auth/me',
    logout: 'POST /api/v1/auth/logout',
  },
  students: {
    list: 'GET /api/v1/students',
    detail: 'GET /api/v1/students/:id',
    verify: 'PATCH /api/v1/students/:id/verify',
    update: 'PATCH /api/v1/students/:id',
  },
  companies: {
    list: 'GET /api/v1/companies',
    create: 'POST /api/v1/companies',
    update: 'PATCH /api/v1/companies/:id',
  },
  drives: {
    list: 'GET /api/v1/drives',
    create: 'POST /api/v1/drives',
    update: 'PATCH /api/v1/drives/:id',
    updateStages: 'PUT /api/v1/drives/:id/stages',
    checkEligibility: 'POST /api/v1/drives/:id/check-eligibility',
  },
  applications: {
    list: 'GET /api/v1/applications',
    bulkStatus: 'PATCH /api/v1/applications/bulk-status',
  },
  recruitment: {
    pipeline: 'GET /api/v1/recruitment/pipeline',
    addCandidate: 'POST /api/v1/recruitment/pipeline',
    advanceStage: 'PATCH /api/v1/recruitment/pipeline/:id/stage',
    stageHistory: 'GET /api/v1/recruitment/pipeline/:id/history',
  },
  hackathons: {
    list: 'GET /api/v1/hackathons',
    create: 'POST /api/v1/hackathons',
    update: 'PATCH /api/v1/hackathons/:id',
  },
  guidelines: {
    list: 'GET /api/v1/guidelines',
    create: 'POST /api/v1/guidelines',
    togglePublish: 'PATCH /api/v1/guidelines/:id/toggle-publish',
  },
  rag: {
    listDocuments: 'GET /api/v1/rag/documents',
    indexDocument: 'POST /api/v1/rag/documents',
    query: 'POST /api/v1/rag/query',
  },
  emails: {
    templates: 'GET /api/v1/emails/templates',
    createTemplate: 'POST /api/v1/emails/templates',
    rules: 'GET /api/v1/emails/rules',
    updateRule: 'PATCH /api/v1/emails/rules/:id',
    trigger: 'POST /api/v1/emails/trigger',
    logs: 'GET /api/v1/emails/logs',
    approveLog: 'PATCH /api/v1/emails/logs/:id/approve',
    campaigns: 'GET /api/v1/emails/campaigns',
    sendCampaign: 'POST /api/v1/emails/campaigns',
  },
  calendar: {
    events: 'GET /api/v1/calendar/events',
    createEvent: 'POST /api/v1/calendar/events',
  },
  analytics: {
    overview: 'GET /api/v1/analytics/overview',
  },
  settings: {
    get: 'GET /api/v1/settings',
    update: 'PATCH /api/v1/settings',
    auditLogs: 'GET /api/v1/audit-logs',
  },
} as const;
