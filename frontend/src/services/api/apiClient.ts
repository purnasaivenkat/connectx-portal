import type { ApiResponse, AuthSession } from '@/types';

const SESSION_STORAGE_KEY = 'connectx_shared_auth_session';

export const API_CONFIG = {
  baseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1',
  useMockApi: (import.meta.env.VITE_USE_MOCK_API ?? 'true') !== 'false',
  studentPortalUrl: import.meta.env.VITE_STUDENT_PORTAL_URL || 'http://localhost:5174',
};

export function getStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function setStoredSession(session: AuthSession | null): void {
  if (!session) {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return;
  }
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export class ApiClientError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Unified HTTP request helper for the Node.js + Express backend.
 * Automatically attaches Bearer token from the shared auth session and safely handles 204/non-JSON responses.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const session = getStoredSession();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (session?.accessToken) {
    headers.set('Authorization', `Bearer ${session.accessToken}`);
  }

  const response = await fetch(`${API_CONFIG.baseUrl}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const rawText = await response.text();
  let parsed: (ApiResponse<T> & { code?: string; message?: string }) | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as ApiResponse<T> & { code?: string; message?: string };
    } catch {
      parsed = null;
    }
  }

  if (!response.ok || (parsed && parsed.success === false)) {
    throw new ApiClientError(
      parsed?.message || `Request failed (${response.status})`,
      response.status,
      parsed?.code || 'HTTP_ERROR'
    );
  }

  if (!parsed) {
    return undefined as T;
  }

  return parsed.data;
}
