import type { AuthSession, AuthUser, BatchCohort, LoginCredentials, RegisterCredentials, UserRole } from '@/types';
import { generateId, mockStore, simulateLatency } from '@/mocks/store';
import {
  API_CONFIG,
  ApiClientError,
  apiRequest,
  getStoredSession,
  setStoredSession,
} from './apiClient';

/**
 * Shared Authentication Service (Unified Supabase Auth + Express Authorization).
 * Routes `student` role to Student Portal and Admin roles to Admin Portal.
 */
export const authService = {
  async login(credentials: LoginCredentials): Promise<AuthSession> {
    if (!API_CONFIG.useMockApi) {
      const session = await apiRequest<AuthSession>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
      setStoredSession(session);
      return session;
    }

    const found = mockStore.users.find(
      (u) => u.email.toLowerCase() === credentials.email.trim().toLowerCase()
    );

    if (!found || found.password !== credentials.password) {
      throw new ApiClientError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const { password: _, ...safeUser } = found;
    const session: AuthSession = {
      accessToken: `mock-jwt-${found.id}-${Date.now()}`,
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      user: { ...safeUser, lastLoginAt: new Date().toISOString() },
    };

    setStoredSession(session);
    return simulateLatency(session, 200);
  },

  async register(credentials: RegisterCredentials): Promise<AuthSession> {
    if (!API_CONFIG.useMockApi) {
      const session = await apiRequest<AuthSession>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
      setStoredSession(session);
      return session;
    }

    const exists = mockStore.users.some(
      (u) => u.email.toLowerCase() === credentials.email.trim().toLowerCase()
    );
    if (exists) {
      throw new ApiClientError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const initials = credentials.fullName
      .trim()
      .split(/\s+/)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'ST';

    const newUser = {
      id: generateId('usr-stu'),
      email: credentials.email.trim().toLowerCase(),
      password: credentials.password,
      fullName: credentials.fullName.trim(),
      role: 'student' as const,
      department: `Batch ${credentials.batch ?? '2023-2027'}`,
      designation: 'Student',
      avatarInitials: initials,
      lastLoginAt: new Date().toISOString(),
    };
    mockStore.users.push(newUser);

    if (credentials.rollNumber) {
      mockStore.students.unshift({
        id: generateId('stu'),
        userId: newUser.id,
        rollNumber: credentials.rollNumber.trim(),
        fullName: newUser.fullName,
        email: newUser.email,
        phone: '',
        batch: (credentials.batch as BatchCohort) ?? '2023-2027',
        cgpa: 0,
        activeBacklogs: 0,
        tenthPercent: 0,
        twelfthPercent: 0,
        skills: [],
        verificationStatus: 'pending',
        placementStatus: 'unplaced',
        applicationsCount: 0,
        updatedAt: new Date().toISOString(),
      });
    }

    const { password: _, ...safeUser } = newUser;
    const session: AuthSession = {
      accessToken: `mock-jwt-${newUser.id}-${Date.now()}`,
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      user: safeUser,
    };
    setStoredSession(session);
    return simulateLatency(session, 200);
  },

  async switchDemoAdminRole(role: UserRole): Promise<AuthSession> {
    const target = mockStore.users.find((u) => u.role === role);
    if (!target) {
      throw new ApiClientError('Role account not found.', 404, 'ROLE_NOT_FOUND');
    }
    const { password: _, ...safeUser } = target;
    const session: AuthSession = {
      accessToken: `mock-jwt-${target.id}-${Date.now()}`,
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      user: { ...safeUser, lastLoginAt: new Date().toISOString() },
    };
    setStoredSession(session);
    return simulateLatency(session, 100);
  },

  async getCurrentSession(): Promise<AuthSession | null> {
    const existing = getStoredSession();
    if (!existing) return null;

    if (!API_CONFIG.useMockApi) {
      try {
        const user = await apiRequest<AuthUser>('/auth/me');
        return { ...existing, user };
      } catch {
        setStoredSession(null);
        return null;
      }
    }

    return existing;
  },

  async logout(): Promise<void> {
    if (!API_CONFIG.useMockApi) {
      try {
        await apiRequest('/auth/logout', { method: 'POST' });
      } catch {
        // Ignore network errors on logout
      }
    }
    setStoredSession(null);
  },
};
