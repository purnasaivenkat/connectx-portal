import type { ApiResponse, AuthSession } from '@/types';

const SESSION_STORAGE_KEY = 'connectx_shared_auth_session';
const SESSION_EXPIRED_KEY = 'connectx_session_expired_notice';

export function consumeSessionExpiredNotice(): boolean {
  try {
    const val = sessionStorage.getItem(SESSION_EXPIRED_KEY);
    if (val) {
      sessionStorage.removeItem(SESSION_EXPIRED_KEY);
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

function markSessionExpiredNotice() {
  try {
    sessionStorage.setItem(SESSION_EXPIRED_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim();
  if (!configured) return '/api/v1';
  if (
    typeof window !== 'undefined' &&
    configured.includes('localhost') &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return '/api/v1';
  }
  return configured;
}

export const API_CONFIG = {
  baseUrl: resolveApiBaseUrl(),
  useMockApi:
    import.meta.env.MODE === 'test'
      ? import.meta.env.VITE_USE_MOCK_API !== 'false'
      : import.meta.env.VITE_USE_MOCK_API === 'true',
  studentPortalUrl:
    import.meta.env.VITE_STUDENT_PORTAL_URL ||
    (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'),
};

type SessionListener = (session: AuthSession | null) => void;
const sessionListeners = new Set<SessionListener>();

export function subscribeSessionChanges(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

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
  } else {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  }
  for (const listener of sessionListeners) {
    listener(session);
  }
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

let refreshPromise: Promise<AuthSession | null> | null = null;

export async function tryRefreshSession(): Promise<AuthSession | null> {
  const session = getStoredSession();
  if (!session?.refreshToken) return null;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_CONFIG.baseUrl}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
        if (!res.ok) {
          setStoredSession(null);
          return null;
        }
        const parsed = (await res.json()) as ApiResponse<AuthSession>;
        if (parsed?.success && parsed.data?.accessToken) {
          setStoredSession(parsed.data);
          return parsed.data;
        }
        setStoredSession(null);
        return null;
      } catch {
        setStoredSession(null);
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

/**
 * Unified HTTP request helper for the Node.js + Express backend.
 * Automatically attaches Bearer token, retries once via /auth/refresh on 401, and handles 204/FormData/non-JSON responses.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  allowRefresh = true
): Promise<T> {
  const session = getStoredSession();
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (!isFormData && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (session?.accessToken) {
    headers.set('Authorization', `Bearer ${session.accessToken}`);
  }

  const timeoutController = new AbortController();
  const timeoutMs = isFormData ? 60_000 : 30_000;
  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => timeoutController.abort(), timeoutMs)
      : null;

  let response: Response;
  try {
    response = await fetch(`${API_CONFIG.baseUrl}${path}`, {
      ...options,
      headers,
      signal: options.signal ?? timeoutController.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError('Request timed out. Please check your connection and try again.', 408, 'REQUEST_TIMEOUT');
    }
    throw new ApiClientError('Unable to reach ConnectX server. Please verify the backend is running.', 0, 'NETWORK_ERROR');
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }

  const refreshExcluded =
    path === '/auth/login' || path === '/auth/register' || path === '/auth/refresh';
  if (response.status === 401 && allowRefresh && !refreshExcluded) {
    const refreshed = await tryRefreshSession();
    if (refreshed?.accessToken) {
      return apiRequest<T>(path, options, false);
    }
  }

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
    if (response.status === 401 && path !== '/auth/login' && path !== '/auth/register') {
      markSessionExpiredNotice();
      setStoredSession(null);
    }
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
