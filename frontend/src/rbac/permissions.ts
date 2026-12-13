import type { AdminRole, Permission, RoleDefinition, UserRole } from '@/types';

/**
 * Unified Role-Based Access Control (RBAC) Matrix.
 * Shared semantics with the Express Authorization middleware & Supabase RLS.
 */
export const ROLE_DEFINITIONS: Record<AdminRole, RoleDefinition> = {
  super_admin: {
    role: 'super_admin',
    label: 'Super Admin (TPO Head)',
    description: 'Full access across all placement operations, RBAC configuration, and platform settings.',
    permissions: [
      'dashboard:view',
      'students:read',
      'students:verify',
      'students:write',
      'students:export',
      'companies:read',
      'companies:write',
      'drives:read',
      'drives:write',
      'drives:publish',
      'applications:read',
      'applications:moderate',
      'recruitment:read',
      'recruitment:advance',
      'hackathons:read',
      'hackathons:write',
      'guidelines:read',
      'guidelines:write',
      'rag:query',
      'rag:index',
      'emails:read',
      'emails:send',
      'calendar:read',
      'calendar:write',
      'analytics:read',
      'analytics:export',
      'settings:read',
      'settings:write',
    ],
  },
  placement_officer: {
    role: 'placement_officer',
    label: 'Placement Officer',
    description: 'Manages companies, drives, recruitment stages, interviews, emails, and student verification.',
    permissions: [
      'dashboard:view',
      'students:read',
      'students:verify',
      'students:write',
      'students:export',
      'companies:read',
      'companies:write',
      'drives:read',
      'drives:write',
      'drives:publish',
      'applications:read',
      'applications:moderate',
      'recruitment:read',
      'recruitment:advance',
      'hackathons:read',
      'hackathons:write',
      'guidelines:read',
      'guidelines:write',
      'rag:query',
      'rag:index',
      'emails:read',
      'emails:send',
      'calendar:read',
      'calendar:write',
      'analytics:read',
      'analytics:export',
      'settings:read',
    ],
  },
  coordinator: {
    role: 'coordinator',
    label: 'Student Placement Coordinator',
    description: 'Supports day-to-day drive coordination, interview scheduling, applications, and hackathons.',
    permissions: [
      'dashboard:view',
      'students:read',
      'students:verify',
      'companies:read',
      'drives:read',
      'drives:write',
      'applications:read',
      'applications:moderate',
      'recruitment:read',
      'recruitment:advance',
      'hackathons:read',
      'hackathons:write',
      'guidelines:read',
      'rag:query',
      'emails:read',
      'calendar:read',
      'calendar:write',
      'analytics:read',
    ],
  },
  faculty_viewer: {
    role: 'faculty_viewer',
    label: 'Faculty / Dean Viewer',
    description: 'Read-only visibility into placement drives, student stats, guidelines, and analytics reports.',
    permissions: [
      'dashboard:view',
      'students:read',
      'companies:read',
      'drives:read',
      'applications:read',
      'recruitment:read',
      'hackathons:read',
      'guidelines:read',
      'rag:query',
      'calendar:read',
      'analytics:read',
      'analytics:export',
    ],
  },
};

export function isAdminRole(role: UserRole): role is AdminRole {
  return role !== 'student';
}

export function hasPermission(
  role: UserRole | undefined,
  permission: Permission,
  overrides?: { grant?: string[]; revoke?: string[] } | null
): boolean {
  if (!role || !isAdminRole(role)) return false;
  if (overrides?.revoke?.includes(permission)) return false;
  if (overrides?.grant?.includes(permission)) return true;
  return ROLE_DEFINITIONS[role].permissions.includes(permission);
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'student') return 'Student (Student Portal Only)';
  return ROLE_DEFINITIONS[role].label;
}
