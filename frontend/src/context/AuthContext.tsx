import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthSession, AuthUser, LoginCredentials, Permission, RegisterCredentials, UserRole } from '@/types';
import { hasPermission } from '@/rbac/permissions';
import { authService } from '@/services/api';
import { subscribeSessionChanges } from '@/services/api/apiClient';

interface AuthContextValue {
  session: AuthSession | null;
  user: AuthUser | null;
  isLoading: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (credentials: RegisterCredentials) => Promise<void>;
  logout: () => Promise<void>;
  switchDemoRole: (role: UserRole) => Promise<void>;
  refreshSessionUser: () => Promise<void>;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeSessionChanges((next) => {
      if (active) setSession(next);
    });
    authService
      .getCurrentSession()
      .then((restored) => {
        if (active) setSession(restored);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async (credentials: LoginCredentials) => {
    const nextSession = await authService.login(credentials);
    setSession(nextSession);
  }, []);

  const register = useCallback(async (credentials: RegisterCredentials) => {
    const nextSession = await authService.register(credentials);
    setSession(nextSession);
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setSession(null);
  }, []);

  const switchDemoRole = useCallback(async (role: UserRole) => {
    const nextSession = await authService.switchDemoAdminRole(role);
    setSession(nextSession);
  }, []);

  const refreshSessionUser = useCallback(async () => {
    const restored = await authService.getCurrentSession();
    setSession(restored);
  }, []);

  const can = useCallback(
    (permission: Permission) =>
      hasPermission(session?.user.role, permission, session?.user.permissionOverrides),
    [session]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        isLoading,
        login,
        register,
        logout,
        switchDemoRole,
        refreshSessionUser,
        can,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
