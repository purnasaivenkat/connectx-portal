import type {
  Application,
  ApplicationStatus,
  BatchCohort,
  CandidatePipelineItem,
  CandidateStageStatus,
} from '@/types';
import { generateId, mockStore, simulateLatency } from '@/mocks/store';
import { mapStageStatusToTrigger } from '@/utils/emailAutomation';
import { CANDIDATE_STAGE_STATUS_META, deriveOverallStatus } from '@/utils/recruitmentStages';
import { API_CONFIG, apiRequest } from './apiClient';
import { emailsService } from './operations.service';

function resolveStudentEmail(studentId: string, rollNumber: string): string {
  const found = mockStore.students.find((s) => s.id === studentId || s.rollNumber === rollNumber);
  if (found?.email) return found.email;
  const safeRoll = rollNumber.toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
  return `${safeRoll}@universalai.in`;
}

export const applicationsService = {
  async list(driveId?: string, status?: ApplicationStatus | 'ALL'): Promise<Application[]> {
    if (!API_CONFIG.useMockApi) {
      const params = new URLSearchParams();
      if (driveId && driveId !== 'ALL') params.set('driveId', driveId);
      if (status && status !== 'ALL') params.set('status', status);
      return apiRequest<Application[]>(`/applications?${params.toString()}`);
    }

    const filtered = mockStore.applications.filter((app) => {
      const matchDrive = !driveId || driveId === 'ALL' || app.driveId === driveId;
      const matchStatus = !status || status === 'ALL' || app.status === status;
      return matchDrive && matchStatus;
    });

    return simulateLatency(filtered);
  },

  async create(payload: {
    driveId: string;
    driveTitle: string;
    companyName: string;
    studentId?: string;
    studentName: string;
    studentRollNumber: string;
    studentBatch: BatchCohort;
    studentCgpa: number;
    currentRound: string;
    eligibilityPassed: boolean;
    eligibilityFailReason?: string;
  }): Promise<Application> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Application>('/applications', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const now = new Date().toISOString();
    const created: Application = {
      id: generateId('app'),
      driveId: payload.driveId,
      driveTitle: payload.driveTitle,
      companyName: payload.companyName,
      studentId: payload.studentId ?? generateId('stu'),
      studentName: payload.studentName,
      studentRollNumber: payload.studentRollNumber,
      studentBatch: payload.studentBatch,
      studentCgpa: payload.studentCgpa,
      status: payload.eligibilityPassed ? 'eligible' : 'ineligible',
      currentRound: payload.currentRound,
      eligibilityPassed: payload.eligibilityPassed,
      eligibilityFailReason: payload.eligibilityFailReason,
      appliedAt: now,
      updatedAt: now,
    };
    mockStore.applications.unshift(created);
    const drive = mockStore.drives.find((d) => d.id === payload.driveId);
    if (drive) drive.applicantsCount += 1;

    const studentEmail = resolveStudentEmail(created.studentId, created.studentRollNumber);
    await emailsService.triggerAutomatedEmail({
      triggerEvent: 'application_submitted',
      recipientEmail: studentEmail,
      recipientName: created.studentName,
      companyName: created.companyName,
      driveTitle: created.driveTitle,
      roundName: created.currentRound,
      variables: {
        student_name: created.studentName,
        roll_number: created.studentRollNumber,
        company_name: created.companyName,
        drive_title: created.driveTitle,
        role_name: drive?.roleName ?? created.driveTitle,
        drive_type: drive?.driveType?.replace('_', ' ') ?? 'Placement Drive',
        round_name: created.currentRound,
      },
    });
    await emailsService.triggerAutomatedEmail({
      triggerEvent: 'eligibility_evaluated',
      recipientEmail: studentEmail,
      recipientName: created.studentName,
      companyName: created.companyName,
      driveTitle: created.driveTitle,
      roundName: created.currentRound,
      variables: {
        student_name: created.studentName,
        company_name: created.companyName,
        drive_title: created.driveTitle,
        stage_status: created.eligibilityPassed ? 'Eligible' : 'Ineligible',
        feedback: created.eligibilityFailReason ?? 'All eligibility criteria passed.',
      },
    });

    return simulateLatency(created);
  },

  async bulkUpdateStatus(ids: string[], status: ApplicationStatus, currentRound?: string): Promise<Application[]> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Application[]>('/applications/bulk-status', {
        method: 'PATCH',
        body: JSON.stringify({ ids, status, currentRound }),
      });
    }

    const updated: Application[] = [];
    for (const app of mockStore.applications) {
      if (ids.includes(app.id)) {
        app.status = status;
        if (currentRound) app.currentRound = currentRound;
        app.updatedAt = new Date().toISOString();
        updated.push(app);

        if (status === 'shortlisted' || status === 'rejected') {
          const drive = mockStore.drives.find((d) => d.id === app.driveId);
          await emailsService.triggerAutomatedEmail({
            triggerEvent: status === 'shortlisted' ? 'shortlisted' : 'round_failed',
            recipientEmail: resolveStudentEmail(app.studentId, app.studentRollNumber),
            recipientName: app.studentName,
            companyName: app.companyName,
            driveTitle: app.driveTitle,
            roundName: app.currentRound,
            variables: {
              student_name: app.studentName,
              roll_number: app.studentRollNumber,
              company_name: app.companyName,
              drive_title: app.driveTitle,
              role_name: drive?.roleName ?? app.driveTitle,
              round_name: app.currentRound,
              feedback:
                status === 'shortlisted'
                  ? 'You have been shortlisted by the Placement Cell.'
                  : 'Application was not shortlisted for the next stage.',
            },
          });
        }
      }
    }
    return simulateLatency(updated);
  },

  async listMine(): Promise<Application[]> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Application[]>('/applications/me');
    }
    return simulateLatency(mockStore.applications);
  },

  async createWithResume(formData: FormData): Promise<Application> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Application>('/applications', {
        method: 'POST',
        body: formData,
      });
    }
    return this.create({
      driveId: String(formData.get('driveId') ?? ''),
      driveTitle: String(formData.get('driveTitle') ?? ''),
      companyName: String(formData.get('companyName') ?? ''),
      studentId: formData.get('studentId') ? String(formData.get('studentId')) : undefined,
      studentName: String(formData.get('studentName') ?? 'Student'),
      studentRollNumber: String(formData.get('studentRollNumber') ?? 'UAI'),
      studentBatch: (String(formData.get('studentBatch') ?? '2023-2027') as BatchCohort),
      studentCgpa: Number(formData.get('studentCgpa') ?? 0),
      currentRound: String(formData.get('currentRound') ?? 'Application Submitted'),
      eligibilityPassed: true,
    });
  },

  async uploadSlotResume(applicationId: string, file: File): Promise<Application> {
    const formData = new FormData();
    formData.append('resume', file);
    return apiRequest<Application>(`/applications/${applicationId}/resume`, {
      method: 'POST',
      body: formData,
    });
  },

  async withdraw(id: string): Promise<Application> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Application>(`/applications/${id}/withdraw`, {
        method: 'PATCH',
      });
    }
    const app = mockStore.applications.find((a) => a.id === id);
    if (!app) throw new Error('Application not found');
    app.status = 'withdrawn';
    return simulateLatency(app);
  },
};

function syncDriveCounters(driveId: string) {
  const drive = mockStore.drives.find((d) => d.id === driveId);
  if (!drive) return;
  const items = mockStore.pipeline.filter((p) => p.driveId === driveId);
  drive.shortlistedCount = items.length;
  drive.selectedCount = items.filter(
    (p) =>
      p.overallStatus === 'selected' ||
      p.overallStatus === 'offer_released' ||
      p.overallStatus === 'offer_accepted'
  ).length;
}

export const recruitmentService = {
  async listPipeline(driveId?: string): Promise<CandidatePipelineItem[]> {
    if (!API_CONFIG.useMockApi) {
      const params = driveId && driveId !== 'ALL' ? `?driveId=${driveId}` : '';
      return apiRequest<CandidatePipelineItem[]>(`/recruitment/pipeline${params}`);
    }

    const items =
      !driveId || driveId === 'ALL'
        ? mockStore.pipeline
        : mockStore.pipeline.filter((p) => p.driveId === driveId);

    return simulateLatency(items);
  },

  async addCandidate(payload: {
    applicationId?: string;
    driveId: string;
    driveTitle: string;
    companyName: string;
    studentId?: string;
    studentName: string;
    studentRollNumber: string;
    studentBatch: BatchCohort;
    currentStageId: string;
    currentStageName: string;
    stageStatus?: CandidateStageStatus;
    score?: number;
    interviewerNotes?: string;
  }): Promise<CandidatePipelineItem> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<CandidatePipelineItem>('/recruitment/pipeline', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const now = new Date().toISOString();
    const applicationId = payload.applicationId ?? generateId('app');
    const stageStatus: CandidateStageStatus = payload.stageStatus ?? 'scheduled';
    const overallStatus = deriveOverallStatus(stageStatus);

    const created: CandidatePipelineItem = {
      id: generateId('pip'),
      applicationId,
      driveId: payload.driveId,
      driveTitle: payload.driveTitle,
      companyName: payload.companyName,
      studentId: payload.studentId ?? generateId('stu'),
      studentName: payload.studentName,
      studentRollNumber: payload.studentRollNumber,
      studentBatch: payload.studentBatch,
      currentStageId: payload.currentStageId,
      currentStageName: payload.currentStageName,
      stageStatus,
      overallStatus,
      score: payload.score,
      interviewerNotes: payload.interviewerNotes,
      stageHistory: [
        {
          historyId: generateId('hist'),
          applicationId,
          stageId: payload.currentStageId,
          stageName: payload.currentStageName,
          status: stageStatus,
          feedback: payload.interviewerNotes,
          score: payload.score,
          updatedAt: now,
        },
      ],
      updatedAt: now,
    };
    mockStore.pipeline.unshift(created);
    syncDriveCounters(payload.driveId);

    const drive = mockStore.drives.find((d) => d.id === payload.driveId);
    await emailsService.triggerAutomatedEmail({
      triggerEvent: 'shortlisted',
      recipientEmail: resolveStudentEmail(created.studentId, created.studentRollNumber),
      recipientName: created.studentName,
      companyName: created.companyName,
      driveTitle: created.driveTitle,
      roundName: created.currentStageName,
      variables: {
        student_name: created.studentName,
        roll_number: created.studentRollNumber,
        company_name: created.companyName,
        drive_title: created.driveTitle,
        role_name: drive?.roleName ?? created.driveTitle,
        round_name: created.currentStageName,
      },
    });

    return simulateLatency(created);
  },

  async advanceStage(
    id: string,
    patch: {
      targetStageId: string;
      targetStageName: string;
      stageStatus: CandidateStageStatus;
      score?: number | null;
      interviewerNotes?: string;
      offerCtcLpa?: number;
    }
  ): Promise<CandidatePipelineItem> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<CandidatePipelineItem>(`/recruitment/pipeline/${id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }

    const item = mockStore.pipeline.find((p) => p.id === id);
    if (!item) throw new Error('Pipeline candidate not found');

    const now = new Date().toISOString();
    item.currentStageId = patch.targetStageId;
    item.currentStageName = patch.targetStageName;
    item.stageStatus = patch.stageStatus;
    item.overallStatus = deriveOverallStatus(patch.stageStatus);

    if (patch.score === null) item.score = undefined;
    else if (patch.score !== undefined) item.score = patch.score;
    if (patch.interviewerNotes !== undefined) item.interviewerNotes = patch.interviewerNotes;
    if (
      patch.offerCtcLpa !== undefined &&
      (patch.stageStatus === 'offer_released' ||
        patch.stageStatus === 'offer_accepted' ||
        patch.stageStatus === 'selected')
    ) {
      item.offerCtcLpa = patch.offerCtcLpa;
      item.offerReleasedAt = now;
    }

    item.stageHistory.push({
      historyId: generateId('hist'),
      applicationId: item.applicationId,
      stageId: patch.targetStageId,
      stageName: patch.targetStageName,
      status: patch.stageStatus,
      feedback: patch.interviewerNotes,
      score: patch.score === null ? undefined : patch.score,
      updatedAt: now,
    });
    item.updatedAt = now;
    syncDriveCounters(item.driveId);

    const drive = mockStore.drives.find((d) => d.id === item.driveId);
    const activeStages =
      drive?.recruitmentStages
        .filter((s) => s.isActive)
        .slice()
        .sort((a, b) => a.stageOrder - b.stageOrder) ?? [];
    const currentIndex = activeStages.findIndex((s) => s.stageId === item.currentStageId);
    const nextStageName =
      currentIndex >= 0 && currentIndex + 1 < activeStages.length
        ? activeStages[currentIndex + 1].stageName
        : item.currentStageName;

    await emailsService.triggerAutomatedEmail({
      triggerEvent: mapStageStatusToTrigger(patch.stageStatus),
      recipientEmail: resolveStudentEmail(item.studentId, item.studentRollNumber),
      recipientName: item.studentName,
      companyName: item.companyName,
      driveTitle: item.driveTitle,
      roundName: item.currentStageName,
      variables: {
        student_name: item.studentName,
        roll_number: item.studentRollNumber,
        company_name: item.companyName,
        drive_title: item.driveTitle,
        role_name: drive?.roleName ?? item.driveTitle,
        round_name: item.currentStageName,
        next_round_name: nextStageName,
        stage_status: CANDIDATE_STAGE_STATUS_META[patch.stageStatus].label,
        offer_ctc: item.offerCtcLpa ? `${item.offerCtcLpa} LPA` : drive?.ctcDisplay,
        feedback: patch.interviewerNotes ?? 'Updated by Placement Cell.',
      },
    });

    return simulateLatency(item);
  },

  async listMyPipeline(): Promise<CandidatePipelineItem[]> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<CandidatePipelineItem[]>('/recruitment/my-pipeline');
    }
    return simulateLatency(mockStore.pipeline);
  },

  async listMyInterviews(): Promise<import('@/types').StudentInterviewItem[]> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<import('@/types').StudentInterviewItem[]>('/recruitment/interviews/me');
    }
    return simulateLatency([]);
  },

  async respondToOffer(
    id: string,
    action: 'offer_accepted' | 'offer_declined'
  ): Promise<{ id: string; overallStatus: string }> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<{ id: string; overallStatus: string }>(`/recruitment/pipeline/${id}/respond-offer`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
    }
    const item = mockStore.pipeline.find((p) => p.id === id);
    if (!item) throw new Error('Pipeline candidate not found');
    item.overallStatus = action;
    item.stageStatus = action;
    return simulateLatency({ id, overallStatus: action });
  },
};
