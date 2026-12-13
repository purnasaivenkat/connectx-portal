import type { SharedUserRole } from '../middleware/rbac.contract.js';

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

export const ALL_PERMISSIONS: Permission[] = [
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
];

const ROLE_PERMISSIONS: Record<SharedUserRole, ReadonlyArray<Permission>> = {
  super_admin: ALL_PERMISSIONS,
  placement_officer: ALL_PERMISSIONS.filter((p) => p !== 'settings:write'),
  coordinator: [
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
  faculty_viewer: [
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
  student: [],
};

export interface PermissionOverrides {
  grant?: string[];
  revoke?: string[];
}

export function hasPermission(
  role: SharedUserRole | undefined,
  permission: Permission,
  overrides?: PermissionOverrides | null
): boolean {
  if (!role || role === 'student') return false;
  if (overrides?.revoke?.includes(permission)) return false;
  if (overrides?.grant?.includes(permission)) return true;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
