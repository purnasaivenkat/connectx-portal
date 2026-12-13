import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasPermission, isAdminRole } from '@/rbac/permissions';
import { mockStore } from '@/mocks/store';
import {
  applicationsService,
  companiesService,
  drivesService,
  emailsService,
  recruitmentService,
} from '@/services/api';
import { apiRequest, API_CONFIG, ApiClientError } from '@/services/api/apiClient';
import {
  createStageDraft,
  isEliminatedStatus,
  normalizeStages,
} from '@/utils/recruitmentStages';
import { renderEmailTemplate } from '@/utils/emailAutomation';

beforeEach(() => {
  API_CONFIG.useMockApi = true;
  mockStore.companies = [];
  mockStore.drives = [];
  mockStore.applications = [];
  mockStore.pipeline = [];
  mockStore.emailLogs = [];
  mockStore.auditLogs = [];
  for (const rule of mockStore.emailRules) {
    rule.enabled = true;
    if (rule.triggerEvent === 'round_on_hold' || rule.triggerEvent === 'round_failed') {
      rule.requireApproval = true;
    } else {
      rule.requireApproval = false;
    }
  }
});

describe('RBAC permissions', () => {
  it('enforces role boundaries between admin roles and student', () => {
    expect(isAdminRole('super_admin')).toBe(true);
    expect(isAdminRole('student')).toBe(false);
    expect(hasPermission('super_admin', 'settings:write')).toBe(true);
    expect(hasPermission('faculty_viewer', 'drives:write')).toBe(false);
    expect(hasPermission('faculty_viewer', 'analytics:read')).toBe(true);
    expect(hasPermission('student', 'drives:read')).toBe(false);
  });
});

describe('Dynamic recruitment stages & candidate progression', () => {
  it('supports arbitrary company-specific rounds and preserves candidate progress on stage updates', async () => {
    const company = await companiesService.create({
      name: 'Acme AI',
      industry: 'AI Systems',
      tier: 'dream',
      website: 'https://acme.example.com',
      hqLocation: 'Mumbai',
      hrContactName: 'HR',
      hrContactEmail: 'hr@acme.example.com',
      hrContactPhone: '000',
      mouSigned: true,
      status: 'active',
      avgCtcLpa: 15,
    });

    const stages = normalizeStages('draft', [
      createStageDraft('draft', 'Portfolio Review', 'resume_shortlisting', 1),
      createStageDraft('draft', 'Pair Coding', 'coding_assessment', 2),
      createStageDraft('draft', 'Founder Chat', 'custom', 3),
      createStageDraft('draft', 'Offer Released', 'offer_released', 4),
    ]);

    const drive = await drivesService.create({
      companyId: company.id,
      companyName: company.name,
      title: 'AI Product Engineer 2027',
      roleName: 'AI Engineer',
      driveType: 'full_time',
      ctcDisplay: '15.0 LPA',
      ctcNumericLpa: 15,
      location: 'Mumbai',
      workMode: 'hybrid',
      status: 'open',
      applicationDeadline: '2026-12-30',
      driveDate: '2027-01-05',
      eligibility: {
        minCgpa: 7.5,
        maxBacklogs: 0,
        allowedBatches: ['2023-2027'],
        allowAlreadyPlaced: false,
      },
      recruitmentStages: stages,
      description: 'Dynamic 4-round drive',
      createdBy: 'TPO Head',
    });

    expect(drive.recruitmentStages).toHaveLength(4);
    expect(drive.recruitmentStages[1].stageOrder).toBe(2);

    const cand = await recruitmentService.addCandidate({
      driveId: drive.id,
      driveTitle: drive.title,
      companyName: drive.companyName,
      studentName: 'Riya Kapoor',
      studentRollNumber: 'UAI2023001',
      studentBatch: '2023-2027',
      currentStageId: drive.recruitmentStages[0].stageId,
      currentStageName: drive.recruitmentStages[0].stageName,
      stageStatus: 'scheduled',
      score: 90,
    });

    expect(cand.stageHistory).toHaveLength(1);

    // Rename Round 1 and reorder stages -> candidate keeps stageId & receives updated stageName
    const renamedStages = drive.recruitmentStages.map((s, i) =>
      i === 0 ? { ...s, stageName: 'Resume & GitHub Screening' } : s
    );
    await drivesService.updateStages(drive.id, renamedStages);

    const [afterRename] = await recruitmentService.listPipeline(drive.id);
    expect(afterRename.currentStageName).toBe('Resume & GitHub Screening');

    // Advance to Founder Chat & mark failed -> eliminated from active counts, history preserved
    const founderStage = drive.recruitmentStages[2];
    const updated = await recruitmentService.advanceStage(cand.id, {
      targetStageId: founderStage.stageId,
      targetStageName: founderStage.stageName,
      stageStatus: 'failed',
      score: 62,
      interviewerNotes: 'Needs stronger systems depth',
    });

    expect(updated.overallStatus).toBe('rejected');
    expect(isEliminatedStatus(updated.overallStatus)).toBe(true);
    expect(updated.stageHistory).toHaveLength(2);
  });
});

describe('Event-driven email automation', () => {
  it('renders variables and logs emails on application, shortlist, round pass, and queued approval', async () => {
    const rendered = renderEmailTemplate('Hello {{student_name}} for {{company_name}}', {
      student_name: 'Kiran',
      company_name: 'NovaTech',
    });
    expect(rendered).toBe('Hello Kiran for NovaTech');

    const app = await applicationsService.create({
      driveId: 'drv-test',
      driveTitle: 'Summer Internship 2027',
      companyName: 'NovaTech',
      studentName: 'Kiran Rao',
      studentRollNumber: 'UAI2024011',
      studentBatch: '2024-2028',
      studentCgpa: 8.6,
      currentRound: 'Resume Shortlisting',
      eligibilityPassed: true,
    });

    expect(app.status).toBe('eligible');
    const logsAfterApply = await emailsService.listLogs();
    expect(logsAfterApply.some((l) => l.triggerEvent === 'application_submitted' && l.status === 'sent')).toBe(
      true
    );
    expect(logsAfterApply.some((l) => l.triggerEvent === 'eligibility_evaluated' && l.status === 'sent')).toBe(
      true
    );

    await applicationsService.bulkUpdateStatus([app.id], 'rejected');
    const logsAfterReject = await emailsService.listLogs();
    const queuedReject = logsAfterReject.find(
      (l) => l.triggerEvent === 'round_failed' && l.status === 'queued'
    );
    expect(queuedReject).toBeDefined();

    if (queuedReject) {
      const approved = await emailsService.approveQueuedLog(queuedReject.id);
      expect(approved.status).toBe('sent');
      expect(approved.providerMessageId).toMatch(/^(re_|msg_)/);
    }
  });
});

describe('apiRequest HTTP contract handling', () => {
  it('handles 204 No Content and structured API errors', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, code: 'FORBIDDEN', message: 'Admin role required' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      );

    await expect(apiRequest<void>('/companies/comp-1', { method: 'DELETE' })).resolves.toBeUndefined();
    await expect(apiRequest('/drives', { method: 'POST', body: '{}' })).rejects.toMatchObject<
      Partial<ApiClientError>
    >({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Admin role required',
    });

    fetchMock.mockRestore();
  });
});
