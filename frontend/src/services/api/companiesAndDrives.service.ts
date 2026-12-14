import type {
  Company,
  CompanyStatus,
  CompanyTier,
  DriveSlotWorkspace,
  PlacementDrive,
  RecruitmentStage,
  SlotEvaluatedStudent,
} from '@/types';
import { generateId, mockStore, simulateLatency } from '@/mocks/store';
import { normalizeStages } from '@/utils/recruitmentStages';
import { API_CONFIG, apiRequest, getStoredSession, tryRefreshSession } from './apiClient';

export const companiesService = {
  async list(search = '', tier: CompanyTier | 'ALL' = 'ALL'): Promise<Company[]> {
    if (!API_CONFIG.useMockApi) {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (tier !== 'ALL') params.set('tier', tier);
      return apiRequest<Company[]>(`/companies?${params.toString()}`);
    }

    const q = search.trim().toLowerCase();
    const filtered = mockStore.companies.filter((c) => {
      const matchesQ =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q) ||
        c.hrContactName.toLowerCase().includes(q);
      const matchesTier = tier === 'ALL' || c.tier === tier;
      return matchesQ && matchesTier;
    });
    return simulateLatency(filtered);
  },

  async create(payload: Omit<Company, 'id' | 'createdAt' | 'totalDrivesCount' | 'totalHiresCount'>): Promise<Company> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Company>('/companies', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const created: Company = {
      ...payload,
      id: generateId('comp'),
      totalDrivesCount: 0,
      totalHiresCount: 0,
      createdAt: new Date().toISOString(),
    };
    mockStore.companies.unshift(created);
    mockStore.auditLogs.unshift({
      id: generateId('aud'),
      actorName: 'Admin',
      actorRole: 'admin',
      action: 'Added partner company',
      targetResource: created.name,
      timestamp: new Date().toISOString(),
    });
    return simulateLatency(created);
  },

  async updateStatus(id: string, status: CompanyStatus, mouSigned?: boolean): Promise<Company> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Company>(`/companies/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, mouSigned }),
      });
    }

    const company = mockStore.companies.find((c) => c.id === id);
    if (!company) throw new Error('Company not found');
    company.status = status;
    if (typeof mouSigned === 'boolean') company.mouSigned = mouSigned;
    return simulateLatency(company);
  },

  async update(id: string, patch: Partial<Company>): Promise<Company> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Company>(`/companies/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }
    const company = mockStore.companies.find((c) => c.id === id);
    if (!company) throw new Error('Company not found');
    Object.assign(company, patch);
    return simulateLatency(company);
  },

  async remove(id: string): Promise<void> {
    if (!API_CONFIG.useMockApi) {
      await apiRequest(`/companies/${id}`, { method: 'DELETE' });
      return;
    }
    mockStore.companies = mockStore.companies.filter((c) => c.id !== id);
  },
};

function syncPipelineWithDriveStages(driveId: string, stages: RecruitmentStage[]) {
  const activeStages = stages.filter((s) => s.isActive).sort((a, b) => a.stageOrder - b.stageOrder);
  const fallbackStage = activeStages[0] ?? stages[0];

  for (const item of mockStore.pipeline) {
    if (item.driveId !== driveId) continue;
    const matched = stages.find((s) => s.stageId === item.currentStageId);
    if (matched) {
      item.currentStageName = matched.stageName;
    } else if (fallbackStage) {
      item.currentStageId = fallbackStage.stageId;
      item.currentStageName = fallbackStage.stageName;
      item.stageHistory.push({
        historyId: generateId('hist'),
        applicationId: item.applicationId,
        stageId: fallbackStage.stageId,
        stageName: fallbackStage.stageName,
        status: item.stageStatus,
        feedback: 'Reassigned automatically after drive round configuration update.',
        updatedAt: new Date().toISOString(),
      });
    }
  }
}

export const drivesService = {
  async list(): Promise<PlacementDrive[]> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<PlacementDrive[]>('/drives');
    }
    return simulateLatency(mockStore.drives);
  },

  async create(
    payload: Omit<PlacementDrive, 'id' | 'createdAt' | 'applicantsCount' | 'shortlistedCount' | 'selectedCount'>
  ): Promise<PlacementDrive> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<PlacementDrive>('/drives', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const driveId = generateId('drv');
    const created: PlacementDrive = {
      ...payload,
      id: driveId,
      recruitmentStages: normalizeStages(driveId, payload.recruitmentStages),
      applicantsCount: 0,
      shortlistedCount: 0,
      selectedCount: 0,
      createdAt: new Date().toISOString(),
    };
    mockStore.drives.unshift(created);
    const company = mockStore.companies.find((c) => c.id === payload.companyId);
    if (company) company.totalDrivesCount += 1;
    mockStore.auditLogs.unshift({
      id: generateId('aud'),
      actorName: payload.createdBy,
      actorRole: 'admin',
      action: 'Created placement drive',
      targetResource: `${created.companyName} — ${created.title} (${created.recruitmentStages.length} rounds)`,
      timestamp: new Date().toISOString(),
    });
    return simulateLatency(created);
  },

  async updateStatus(id: string, status: PlacementDrive['status']): Promise<PlacementDrive> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<PlacementDrive>(`/drives/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
    }

    const drive = mockStore.drives.find((d) => d.id === id);
    if (!drive) throw new Error('Drive not found');
    drive.status = status;
    return simulateLatency(drive);
  },

  async update(id: string, patch: Partial<PlacementDrive>): Promise<PlacementDrive> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<PlacementDrive>(`/drives/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }

    const drive = mockStore.drives.find((d) => d.id === id);
    if (!drive) throw new Error('Drive not found');
    const nextPatch = { ...patch };
    if (nextPatch.recruitmentStages) {
      nextPatch.recruitmentStages = normalizeStages(id, nextPatch.recruitmentStages);
    }
    Object.assign(drive, nextPatch);
    if (nextPatch.recruitmentStages) {
      syncPipelineWithDriveStages(id, drive.recruitmentStages);
    }
    return simulateLatency(drive);
  },

  async updateStages(id: string, stages: RecruitmentStage[]): Promise<PlacementDrive> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<PlacementDrive>(`/drives/${id}/stages`, {
        method: 'PUT',
        body: JSON.stringify({ recruitmentStages: stages }),
      });
    }

    const drive = mockStore.drives.find((d) => d.id === id);
    if (!drive) throw new Error('Drive not found');
    drive.recruitmentStages = normalizeStages(id, stages);
    syncPipelineWithDriveStages(id, drive.recruitmentStages);
    mockStore.auditLogs.unshift({
      id: generateId('aud'),
      actorName: 'Admin',
      actorRole: 'admin',
      action: 'Updated recruitment rounds',
      targetResource: `${drive.companyName} — ${drive.title} (${drive.recruitmentStages.length} rounds)`,
      timestamp: new Date().toISOString(),
    });
    return simulateLatency(drive);
  },

  async remove(id: string): Promise<void> {
    if (!API_CONFIG.useMockApi) {
      await apiRequest(`/drives/${id}`, { method: 'DELETE' });
      return;
    }
    mockStore.drives = mockStore.drives.filter((d) => d.id !== id);
  },

  async getById(id: string): Promise<PlacementDrive> {
    if (!API_CONFIG.useMockApi) return apiRequest<PlacementDrive>(`/drives/${id}`);
    const drive = mockStore.drives.find((d) => d.id === id);
    if (!drive) throw new Error('Drive not found');
    return simulateLatency(drive);
  },

  async getEligibleStudents(id: string): Promise<SlotEvaluatedStudent[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<SlotEvaluatedStudent[]>(`/drives/${id}/eligible-students`);
    return simulateLatency([]);
  },

  async enrollStudents(
    id: string,
    payload: {
      studentIds?: string[];
      enrollAllEligible?: boolean;
      stageId?: string;
      sendNotification?: boolean;
    }
  ): Promise<{ enrolledCount: number; pipelineIds: string[] }> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<{ enrolledCount: number; pipelineIds: string[] }>(`/drives/${id}/enroll-students`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    return simulateLatency({ enrolledCount: 0, pipelineIds: [] });
  },

  async getWorkspace(id: string): Promise<DriveSlotWorkspace> {
    if (!API_CONFIG.useMockApi) return apiRequest<DriveSlotWorkspace>(`/drives/${id}/workspace`);
    const drive = mockStore.drives.find((d) => d.id === id);
    if (!drive) throw new Error('Drive not found');
    return simulateLatency({
      drive,
      eligibleStudents: [],
      applications: mockStore.applications.filter((a) => a.driveId === id),
      pipeline: mockStore.pipeline.filter((p) => p.driveId === id),
      events: mockStore.calendarEvents.filter((e) => e.driveId === id),
    });
  },

  async checkEligibility(
    id: string,
    payload?: {
      studentId?: string;
      batch?: string;
      cgpa?: number;
      activeBacklogs?: number;
      tenthPercent?: number;
      twelfthPercent?: number;
    }
  ): Promise<{ eligible: boolean; reasons: string[] }> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<{ eligible: boolean; reasons: string[] }>(`/drives/${id}/check-eligibility`, {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      });
    }
    return simulateLatency({ eligible: true, reasons: [] });
  },

  async downloadResumesZip(id: string, suggestedFileName?: string): Promise<void> {
    let session = getStoredSession();
    let res = await fetch(`${API_CONFIG.baseUrl}/drives/${id}/resumes-zip`, {
      headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
    });
    if (res.status === 401) {
      session = await tryRefreshSession();
      if (session?.accessToken) {
        res = await fetch(`${API_CONFIG.baseUrl}/drives/${id}/resumes-zip`, {
          headers: { Authorization: `Bearer ${session.accessToken}` },
        });
      }
    }
    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new Error(errJson?.message || `Failed to download resumes ZIP (${res.status})`);
    }
    const disposition = res.headers.get('content-disposition') ?? '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const fileName = match?.[1] || suggestedFileName || 'slot_resumes.zip';
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.endsWith('.zip') ? fileName : `${fileName}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
