import type {
  Application,
  ApplicationStatus,
  BatchCohort,
  CandidatePipelineItem,
  RecruitmentStage,
} from '@/types';
import { generateId, mockStore, simulateLatency } from '@/mocks/store';
import { API_CONFIG, apiRequest } from './apiClient';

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
      }
    }
    return simulateLatency(updated);
  },
};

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
    stage: RecruitmentStage;
    score?: number;
    interviewerNotes?: string;
  }): Promise<CandidatePipelineItem> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<CandidatePipelineItem>('/recruitment/pipeline', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const created: CandidatePipelineItem = {
      id: generateId('pip'),
      applicationId: payload.applicationId ?? generateId('app'),
      driveId: payload.driveId,
      driveTitle: payload.driveTitle,
      companyName: payload.companyName,
      studentId: payload.studentId ?? generateId('stu'),
      studentName: payload.studentName,
      studentRollNumber: payload.studentRollNumber,
      studentBatch: payload.studentBatch,
      stage: payload.stage,
      score: payload.score,
      interviewerNotes: payload.interviewerNotes,
      updatedAt: new Date().toISOString(),
    };
    mockStore.pipeline.unshift(created);
    return simulateLatency(created);
  },

  async advanceStage(
    id: string,
    stage: RecruitmentStage,
    patch?: { score?: number; interviewerNotes?: string; offerCtcLpa?: number }
  ): Promise<CandidatePipelineItem> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<CandidatePipelineItem>(`/recruitment/pipeline/${id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ stage, ...patch }),
      });
    }

    const item = mockStore.pipeline.find((p) => p.id === id);
    if (!item) throw new Error('Pipeline candidate not found');
    item.stage = stage;
    if (patch?.score !== undefined) item.score = patch.score;
    if (patch?.interviewerNotes !== undefined) item.interviewerNotes = patch.interviewerNotes;
    if (patch?.offerCtcLpa !== undefined) {
      item.offerCtcLpa = patch.offerCtcLpa;
      item.offerReleasedAt = new Date().toISOString();
    }
    item.updatedAt = new Date().toISOString();
    return simulateLatency(item);
  },
};
