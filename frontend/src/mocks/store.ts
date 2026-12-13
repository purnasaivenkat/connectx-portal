import { MOCK_USERS } from './data/users.mock';
import { MOCK_STUDENTS } from './data/students.mock';
import { MOCK_COMPANIES, MOCK_DRIVES } from './data/companiesAndDrives.mock';
import { MOCK_APPLICATIONS, MOCK_PIPELINE } from './data/applicationsAndPipeline.mock';
import {
  MOCK_ANALYTICS,
  MOCK_AUDIT_LOGS,
  MOCK_CALENDAR_EVENTS,
  MOCK_EMAIL_CAMPAIGNS,
  MOCK_EMAIL_LOGS,
  MOCK_EMAIL_RULES,
  MOCK_EMAIL_TEMPLATES,
  MOCK_GUIDELINES,
  MOCK_HACKATHONS,
  MOCK_RAG_DOCUMENTS,
  MOCK_SETTINGS,
} from './data/operations.mock';

/**
 * In-memory mutable mock store isolated from UI components.
 * Simulates shared PostgreSQL + Supabase Storage state during frontend development.
 */
export const mockStore = {
  users: structuredClone(MOCK_USERS),
  students: structuredClone(MOCK_STUDENTS),
  companies: structuredClone(MOCK_COMPANIES),
  drives: structuredClone(MOCK_DRIVES),
  applications: structuredClone(MOCK_APPLICATIONS),
  pipeline: structuredClone(MOCK_PIPELINE),
  hackathons: structuredClone(MOCK_HACKATHONS),
  guidelines: structuredClone(MOCK_GUIDELINES),
  ragDocuments: structuredClone(MOCK_RAG_DOCUMENTS),
  emailTemplates: structuredClone(MOCK_EMAIL_TEMPLATES),
  emailRules: structuredClone(MOCK_EMAIL_RULES),
  emailCampaigns: structuredClone(MOCK_EMAIL_CAMPAIGNS),
  emailLogs: structuredClone(MOCK_EMAIL_LOGS),
  calendarEvents: structuredClone(MOCK_CALENDAR_EVENTS),
  analytics: structuredClone(MOCK_ANALYTICS),
  settings: structuredClone(MOCK_SETTINGS),
  auditLogs: structuredClone(MOCK_AUDIT_LOGS),
};

export function simulateLatency<T>(payload: T, ms = 180): Promise<T> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(structuredClone(payload)), ms);
  });
}

export function generateId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}
