/**
 * Unified Express Authorization & RBAC Middleware Contract.
 * Enforces a single Supabase JWT identity model across Admin and Student Portals.
 */

export type SharedUserRole =
  | 'super_admin'
  | 'placement_officer'
  | 'coordinator'
  | 'faculty_viewer'
  | 'student';

export interface AuthenticatedRequestContext {
  userId: string;
  email: string;
  role: SharedUserRole;
  portalOrigin: 'admin' | 'student';
}

/**
 * Expected Express route guard signatures:
 * - `requireAuth`: Verifies Supabase JWT and attaches `req.user` (`AuthenticatedRequestContext`).
 * - `requireAdminPortalRole`: Rejects `role === 'student'` with HTTP 403 `STUDENT_ROLE_NOT_ALLOWED`.
 * - `requirePermission(permission)`: Checks fine-grained RBAC permissions for Admin operations.
 */
export const ADMIN_ALLOWED_ROLES: ReadonlyArray<SharedUserRole> = [
  'super_admin',
  'placement_officer',
  'coordinator',
  'faculty_viewer',
];

export function canAccessAdminPortal(role: SharedUserRole): boolean {
  return role !== 'student' && ADMIN_ALLOWED_ROLES.includes(role);
}
