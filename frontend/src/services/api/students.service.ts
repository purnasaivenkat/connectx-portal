import type {
  BatchCohort,
  PlacementStatus,
  StudentNotification,
  StudentRecord,
  VerificationStatus,
} from '@/types';
import { generateId, mockStore, simulateLatency } from '@/mocks/store';
import { API_CONFIG, apiRequest, getStoredSession, tryRefreshSession } from './apiClient';

export interface StudentFilterParams {
  search?: string;
  batch?: BatchCohort | 'ALL';
  department?: string;
  verificationStatus?: VerificationStatus | 'ALL';
  placementStatus?: PlacementStatus | 'ALL';
}

export interface BulkImportSummary {
  targetBatch: string;
  createdCount: number;
  updatedCount: number;
  failedCount: number;
  errors: Array<{ row: number; rollNumber?: string; message: string }>;
}

export const studentsService = {
  async list(filters: StudentFilterParams = {}): Promise<StudentRecord[]> {
    if (!API_CONFIG.useMockApi) {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.batch && filters.batch !== 'ALL') params.set('batch', filters.batch);
      if (filters.department && filters.department !== 'ALL') params.set('department', filters.department);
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

  async remove(id: string): Promise<void> {
    if (!API_CONFIG.useMockApi) {
      await apiRequest(`/students/${id}`, { method: 'DELETE' });
      return;
    }
    mockStore.students = mockStore.students.filter((s) => s.id !== id);
  },

  async resetPassword(id: string, password: string): Promise<void> {
    if (!API_CONFIG.useMockApi) {
      await apiRequest(`/students/${id}/password`, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      return;
    }
  },

  async downloadTemplate(): Promise<void> {
    let session = getStoredSession();
    let res = await fetch(`${API_CONFIG.baseUrl}/students/template`, {
      headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
    });
    if (res.status === 401) {
      session = await tryRefreshSession();
      if (session?.accessToken) {
        res = await fetch(`${API_CONFIG.baseUrl}/students/template`, {
          headers: { Authorization: `Bearer ${session.accessToken}` },
        });
      }
    }
    if (!res.ok) {
      throw new Error(`Failed to download Excel starter template (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'connectx-student-directory-template.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async uploadSpreadsheet(
    file: File,
    targetBatch: string,
    overrideBatch = true,
    defaultDepartment?: string
  ): Promise<BulkImportSummary> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('targetBatch', targetBatch);
    formData.append('overrideBatch', String(overrideBatch));
    if (defaultDepartment) formData.append('defaultDepartment', defaultDepartment);
    return apiRequest<BulkImportSummary>('/students/upload', {
      method: 'POST',
      body: formData,
    });
  },

  async bulkImport(
    students: Array<Record<string, unknown>>,
    targetBatch: string,
    overrideBatch = false,
    defaultDepartment?: string
  ): Promise<BulkImportSummary> {
    return apiRequest<BulkImportSummary>('/students/bulk', {
      method: 'POST',
      body: JSON.stringify({ students, targetBatch, overrideBatch, defaultDepartment }),
    });
  },

  async getMe(): Promise<StudentRecord> {
    if (!API_CONFIG.useMockApi) return apiRequest<StudentRecord>('/students/me');
    if (!mockStore.students[0]) throw new Error('No student profile in mock store');
    return simulateLatency(mockStore.students[0]);
  },

  async updateMe(patch: Partial<StudentRecord>): Promise<StudentRecord> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<StudentRecord>('/students/me', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }
    const stu = mockStore.students[0];
    if (!stu) throw new Error('No student profile in mock store');
    Object.assign(stu, patch);
    return simulateLatency(stu);
  },

  async uploadResume(file: File): Promise<StudentRecord> {
    if (!API_CONFIG.useMockApi) {
      const formData = new FormData();
      formData.append('resume', file);
      return apiRequest<StudentRecord>('/students/me/resume', {
        method: 'POST',
        body: formData,
      });
    }
    const stu = mockStore.students[0];
    if (!stu) throw new Error('No student profile in mock store');
    stu.resumeUrl = file.name;
    return simulateLatency(stu);
  },

  async uploadCertificate(kind: 'tenth' | 'twelfth', file: File): Promise<StudentRecord> {
    if (!API_CONFIG.useMockApi) {
      const formData = new FormData();
      formData.append('certificate', file);
      return apiRequest<StudentRecord>(`/students/me/certificate/${kind}`, {
        method: 'POST',
        body: formData,
      });
    }
    const stu = mockStore.students[0];
    if (!stu) throw new Error('No student profile in mock store');
    if (kind === 'tenth') stu.tenthCertificateUrl = file.name;
    else stu.twelfthCertificateUrl = file.name;
    return simulateLatency(stu);
  },

  async listMyNotifications(): Promise<StudentNotification[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<StudentNotification[]>('/students/me/notifications');
    return simulateLatency([]);
  },

  async markNotificationRead(id: string): Promise<{ id: string; isRead: boolean }> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<{ id: string; isRead: boolean }>(`/students/me/notifications/${id}/read`, {
        method: 'PATCH',
      });
    }
    return simulateLatency({ id, isRead: true });
  },
};
