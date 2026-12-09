import type { BatchCohort, PlacementStatus, StudentRecord, VerificationStatus } from '@/types';
import { generateId, mockStore, simulateLatency } from '@/mocks/store';
import { API_CONFIG, apiRequest } from './apiClient';

export interface StudentFilterParams {
  search?: string;
  batch?: BatchCohort | 'ALL';
  verificationStatus?: VerificationStatus | 'ALL';
  placementStatus?: PlacementStatus | 'ALL';
}

export const studentsService = {
  async list(filters: StudentFilterParams = {}): Promise<StudentRecord[]> {
    if (!API_CONFIG.useMockApi) {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.batch && filters.batch !== 'ALL') params.set('batch', filters.batch);
      if (filters.verificationStatus && filters.verificationStatus !== 'ALL') {
        params.set('verificationStatus', filters.verificationStatus);
      }
      if (filters.placementStatus && filters.placementStatus !== 'ALL') {
        params.set('placementStatus', filters.placementStatus);
      }
      return apiRequest<StudentRecord[]>(`/students?${params.toString()}`);
    }

    const q = filters.search?.trim().toLowerCase() ?? '';
    const result = mockStore.students.filter((s) => {
      const matchesQuery =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.skills.some((sk) => sk.toLowerCase().includes(q));
      const matchesBatch = !filters.batch || filters.batch === 'ALL' || s.batch === filters.batch;
      const matchesVerification =
        !filters.verificationStatus ||
        filters.verificationStatus === 'ALL' ||
        s.verificationStatus === filters.verificationStatus;
      const matchesPlacement =
        !filters.placementStatus ||
        filters.placementStatus === 'ALL' ||
        s.placementStatus === filters.placementStatus;
      return matchesQuery && matchesBatch && matchesVerification && matchesPlacement;
    });

    return simulateLatency(result);
  },

  async create(
    payload: Omit<StudentRecord, 'id' | 'userId' | 'applicationsCount' | 'updatedAt'>
  ): Promise<StudentRecord> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<StudentRecord>('/students', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const created: StudentRecord = {
      ...payload,
      id: generateId('stu'),
      userId: generateId('usr-stu'),
      applicationsCount: 0,
      updatedAt: new Date().toISOString(),
    };
    mockStore.students.unshift(created);
    mockStore.auditLogs.unshift({
      id: generateId('aud'),
      actorName: 'Admin',
      actorRole: 'admin',
      action: 'Added student record',
      targetResource: `${created.rollNumber} (${created.fullName})`,
      timestamp: new Date().toISOString(),
    });
    return simulateLatency(created);
  },

  async updateVerification(id: string, verificationStatus: VerificationStatus): Promise<StudentRecord> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<StudentRecord>(`/students/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ verificationStatus }),
      });
    }

    const student = mockStore.students.find((s) => s.id === id);
    if (!student) throw new Error('Student record not found');
    student.verificationStatus = verificationStatus;
    student.updatedAt = new Date().toISOString();
    mockStore.auditLogs.unshift({
      id: generateId('aud'),
      actorName: 'Admin',
      actorRole: 'admin',
      action: `Marked student ${verificationStatus}`,
      targetResource: `${student.rollNumber} (${student.fullName})`,
      timestamp: new Date().toISOString(),
    });
    return simulateLatency(student);
  },

  async updateRecord(id: string, patch: Partial<StudentRecord>): Promise<StudentRecord> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<StudentRecord>(`/students/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }

    const student = mockStore.students.find((s) => s.id === id);
    if (!student) throw new Error('Student record not found');
    Object.assign(student, patch, { updatedAt: new Date().toISOString() });
    return simulateLatency(student);
  },
};
