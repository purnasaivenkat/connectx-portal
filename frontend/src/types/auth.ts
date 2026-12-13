/**
 * Shared Authentication & Role-Based Access Control (RBAC) Contracts
 * Uses the unified Supabase Auth + Express Authorization model (NOT an admin-only auth system).
 */

export type UserRole =
  | 'super_admin'
  | 'placement_officer'
  | 'coordinator'
  | 'faculty_viewer'
  | 'student';

export type AdminRole = Exclude<UserRole, 'student'>;

export type Permission =
  | 'dashboard:view'
  | 'students:read'
  | 'students:verify'
  | 'students:write'
  | 'students:export'
  | 'companies:read'
  | 'companies:write'
  | 'drives:read'
  | 'drives:write'
  | 'drives:publish'
  | 'applications:read'
  | 'applications:moderate'
  | 'recruitment:read'
  | 'recruitment:advance'
  | 'hackathons:read'
  | 'hackathons:write'
  | 'guidelines:read'
  | 'guidelines:write'
  | 'rag:query'
  | 'rag:index'
  | 'emails:read'
  | 'emails:send'
  | 'calendar:read'
  | 'calendar:write'
  | 'analytics:read'
  | 'analytics:export'
  | 'settings:read'
  | 'settings:write';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  department?: string;
  designation?: string;
  avatarInitials: string;
  lastLoginAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: string;
  user: AuthUser;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterCredentials {
  fullName: string;
  email: string;
  password: string;
  rollNumber?: string;
  batch?: string;
}

export interface RoleDefinition {
  role: AdminRole;
  label: string;
  description: string;
  permissions: Permission[];
}
