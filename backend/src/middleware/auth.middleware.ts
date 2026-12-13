import type { NextFunction, Request, Response } from 'express';
import { supabaseAdmin, supabaseAuthClient } from '../config/supabase.js';
import { forbidden, unauthorized } from '../utils/errors.js';
import { hasPermission, type Permission, type PermissionOverrides } from '../utils/permissions.js';
import { canAccessAdminPortal, type SharedUserRole } from './rbac.contract.js';

export interface RequestUser {
  userId: string;
  email: string;
  fullName: string;
  prefix?: string;
  role: SharedUserRole;
  department?: string;
  designation?: string;
  avatarInitials: string;
  profilePicUrl?: string;
  isActive: boolean;
  permissionOverrides?: PermissionOverrides;
  portalOrigin: 'admin' | 'student';
  accessToken: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: RequestUser;
      requestId?: string;
    }
  }
}

export async function fetchUserProfileForAuth(userId: string): Promise<Record<string, any> | null> {
  const { data, error } = await supabaseAdmin
    .from('user_profiles')
    .select(
      'id, email, prefix, full_name, role, department, designation, avatar_initials, profile_pic_url, is_active, token_version, permission_overrides'
    )
    .eq('id', userId)
    .maybeSingle();

  if (!error) return data;

  // Schema-resilient fallback only when optional display columns are missing in an older schema
  if (error.message.includes('column') || error.code === 'PGRST204') {
    const { data: legacy, error: legacyErr } = await supabaseAdmin
      .from('user_profiles')
      .select('id, email, full_name, role, department, designation, avatar_initials, is_active, token_version')
      .eq('id', userId)
      .maybeSingle();
    if (legacyErr || !legacy) return null;
    return { ...legacy, permission_overrides: {} };
  }

  return null;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw unauthorized('Missing or invalid Authorization header', 'MISSING_TOKEN');
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      throw unauthorized('Empty Bearer token', 'MISSING_TOKEN');
    }

    const { data: userData, error: authError } = await supabaseAuthClient.auth.getUser(token);
    if (authError || !userData.user) {
      throw unauthorized('Session expired or invalid token', 'INVALID_TOKEN');
    }

    const profile = await fetchUserProfileForAuth(userData.user.id);
    if (!profile) {
      throw unauthorized('User profile not found in ConnectX directory', 'PROFILE_NOT_FOUND');
    }

    if (profile.is_active === false) {
      throw forbidden('Your account has been disabled by an administrator.', 'ACCOUNT_DISABLED');
    }

    let mintedTokenVer: unknown = userData.user.app_metadata?.token_version;
    const jwtParts = token.split('.');
    if (jwtParts.length === 3) {
      try {
        const claims = JSON.parse(Buffer.from(jwtParts[1]!, 'base64url').toString('utf8'));
        if (typeof claims?.app_metadata?.token_version === 'number') {
          mintedTokenVer = claims.app_metadata.token_version;
        }
      } catch {
        // Ignore malformed/non-JWT tokens in unit tests
      }
    }
    if (
      typeof mintedTokenVer === 'number' &&
      typeof profile.token_version === 'number' &&
      mintedTokenVer < profile.token_version
    ) {
      throw unauthorized('Session has been revoked; please sign in again.', 'SESSION_REVOKED');
    }

    const role = profile.role as SharedUserRole;
    req.user = {
      userId: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      prefix: profile.prefix ?? undefined,
      role,
      department: profile.department ?? undefined,
      designation: profile.designation ?? undefined,
      avatarInitials: profile.avatar_initials || computeInitials(profile.full_name),
      profilePicUrl: profile.profile_pic_url ?? undefined,
      isActive: profile.is_active !== false,
      permissionOverrides: (profile.permission_overrides ?? {}) as PermissionOverrides,
      portalOrigin: role === 'student' ? 'student' : 'admin',
      accessToken: token,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdminPortalRole(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(unauthorized());
  }
  if (!canAccessAdminPortal(req.user.role)) {
    return next(forbidden('Student accounts cannot access admin endpoints', 'STUDENT_ROLE_NOT_ALLOWED'));
  }
  return next();
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(unauthorized());
    }
    if (!canAccessAdminPortal(req.user.role)) {
      return next(forbidden('Student accounts cannot access admin endpoints', 'STUDENT_ROLE_NOT_ALLOWED'));
    }
    if (!hasPermission(req.user.role, permission, req.user.permissionOverrides)) {
      return next(forbidden(`Missing permission: ${permission}`, 'FORBIDDEN'));
    }
    return next();
  };
}

export function computeInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CX';
  return parts
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export async function recordAuditLog(
  user: RequestUser | undefined,
  action: string,
  targetResource: string,
  details: Record<string, unknown> = {}
) {
  if (!user) return;
  try {
    await supabaseAdmin.from('audit_logs').insert({
      actor_id: user.userId,
      actor_name: user.fullName,
      actor_role: user.role,
      action,
      target_resource: targetResource,
      details,
    });
  } catch (err) {
    console.warn('Failed to write audit log:', err);
  }
}
