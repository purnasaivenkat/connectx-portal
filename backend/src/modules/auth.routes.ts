import { Router } from 'express';
import { z } from 'zod';
import { supabaseAdmin, supabaseAuthClient } from '../config/supabase.js';
import {
  computeInitials,
  fetchUserProfileForAuth,
  recordAuditLog,
  requireAuth,
} from '../middleware/auth.middleware.js';
import {
  getRegistrationConfig,
  getSystemStructureConfig,
  matchActiveRegistrationKey,
  normalizeBatchCohort,
  publishRealtimeEvent,
} from '../services/systemSettingsService.js';
import { badRequest, conflict, forbidden, unauthorized } from '../utils/errors.js';
import { mapAuthUser } from '../utils/mappers.js';
import { asyncHandler, sendCreated, sendSuccess } from '../utils/response.js';

export const authRouter = Router();

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const RegisterSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  rollNumber: z.string().trim().optional(),
  batch: z.string().trim().optional(),
  branch: z.string().trim().optional(),
  department: z.string().trim().optional(),
  section: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  secretCode: z.string().trim().optional().default(''),
});

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Valid email and password are required', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const { email, password } = parsed.data;
    const { data, error } = await supabaseAuthClient.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error || !data.session || !data.user) {
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const profile = await fetchUserProfileForAuth(data.user.id);
    if (!profile) {
      throw unauthorized('Account profile is not configured', 'PROFILE_NOT_FOUND');
    }
    if (profile.is_active === false) {
      throw forbidden('Your account has been disabled by an administrator.', 'ACCOUNT_DISABLED');
    }

    const nowIso = new Date().toISOString();
    await supabaseAdmin
      .from('user_profiles')
      .update({ last_login_at: nowIso })
      .eq('id', profile.id);

    if (typeof data.user.app_metadata?.token_version !== 'number') {
      await supabaseAdmin.auth.admin
        .updateUserById(profile.id, {
          app_metadata: { token_version: Number(profile.token_version ?? 1) },
        })
        .catch(() => {});
    }

    const user = mapAuthUser({ ...profile, last_login_at: nowIso });
    return sendSuccess(
      res,
      {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt: data.session.expires_at
          ? new Date(data.session.expires_at * 1000).toISOString()
          : new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
        user,
      },
      'Signed in successfully'
    );
  })
);

authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid registration payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const { fullName, email, password, rollNumber, batch, branch, department, section, phone, secretCode } =
      parsed.data;
    const normalizedEmail = email.trim().toLowerCase();

    const regConfig = await getRegistrationConfig();
    const matchedKey = secretCode ? matchActiveRegistrationKey(regConfig, secretCode) : null;
    if (regConfig.enabled) {
      if (!matchedKey) {
        throw forbidden(
          'Invalid or missing secret enrollment key. Please enter the key provided by your Placement Cell Admin.',
          'INVALID_REGISTRATION_CODE'
        );
      }
    }

    const { data: existingProfile } = await supabaseAdmin
      .from('user_profiles')
      .select('id')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (existingProfile) {
      throw conflict('An account with this email already exists', 'EMAIL_EXISTS');
    }

    const structure = await getSystemStructureConfig();
    // Batch, stream, degree, university, and section come from the Admin's Secret Key defaults
    const chosenBatch = matchedKey
      ? normalizeBatchCohort(matchedKey.batch, structure.batches, matchedKey.batch)
      : normalizeBatchCohort(batch, structure.batches, structure.batches[0]);
    const chosenDept = matchedKey?.department || department || branch || structure.departments[0] || 'Computer Science & AI';
    const chosenDegree = matchedKey?.degree || 'B.Tech';
    const chosenUniversity = matchedKey?.university || 'Universal AI University';
    const chosenSection = matchedKey?.section ?? section ?? '';
    const generatedRoll =
      rollNumber && rollNumber.length > 0
        ? rollNumber.toUpperCase()
        : `UAI${Date.now().toString().slice(-6)}`;

    const { data: existingRoll } = await supabaseAdmin
      .from('students')
      .select('id')
      .eq('roll_number', generatedRoll)
      .maybeSingle();

    if (existingRoll) {
      throw conflict(`Roll number ${generatedRoll} is already registered`, 'ROLL_EXISTS');
    }

    const { data: createdAuth, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: 'student' },
      app_metadata: { token_version: 1 },
    });

    if (createError || !createdAuth.user) {
      throw badRequest(createError?.message || 'Could not create auth user', 'AUTH_REGISTER_FAILED');
    }

    const userId = createdAuth.user.id;
    const initials = computeInitials(fullName);

    const { data: profile, error: profileErr } = await supabaseAdmin
      .from('user_profiles')
      .insert({
        id: userId,
        email: normalizedEmail,
        full_name: fullName.trim(),
        role: 'student',
        department: chosenDept,
        designation: 'Student',
        avatar_initials: initials,
      })
      .select('*')
      .single();

    if (profileErr) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw badRequest(profileErr.message, 'PROFILE_CREATE_FAILED');
    }

    const studentPayload: Record<string, unknown> = {
      user_id: userId,
      roll_number: generatedRoll,
      phone: phone ?? '',
      batch: chosenBatch,
      branch: chosenDept,
      department: chosenDept,
      section: chosenSection,
      degree: chosenDegree,
      university: chosenUniversity,
      verification_status: 'pending',
      placement_status: 'unplaced',
    };
    let { error: studentErr } = await supabaseAdmin.from('students').insert(studentPayload);
    if (studentErr && (studentErr.message.includes('column') || studentErr.code === 'PGRST204')) {
      const { department: _d, section: _s, ...legacyStudentPayload } = studentPayload;
      ({ error: studentErr } = await supabaseAdmin.from('students').insert(legacyStudentPayload));
    }

    if (studentErr) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw badRequest(studentErr.message, 'STUDENT_CREATE_FAILED');
    }

    // Sign in to issue an active Supabase JWT session
    const { data: signInData, error: signInErr } = await supabaseAuthClient.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (signInErr || !signInData.session) {
      throw badRequest('Account created; please sign in.', 'SESSION_INIT_FAILED');
    }

    await recordAuditLog(
      {
        userId,
        email: normalizedEmail,
        fullName: fullName.trim(),
        role: 'student',
        avatarInitials: initials,
        isActive: true,
        portalOrigin: 'student',
        accessToken: signInData.session.access_token,
      },
      'STUDENT_REGISTERED',
      `student:${generatedRoll}`
    );
    publishRealtimeEvent('directory_changed', { action: 'student_registered', rollNumber: generatedRoll });

    return sendCreated(
      res,
      {
        accessToken: signInData.session.access_token,
        refreshToken: signInData.session.refresh_token,
        expiresAt: signInData.session.expires_at
          ? new Date(signInData.session.expires_at * 1000).toISOString()
          : new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
        user: mapAuthUser(profile),
      },
      'Student account registered successfully'
    );
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const profile = await fetchUserProfileForAuth(req.user!.userId);
    if (!profile) {
      throw unauthorized('User profile not found', 'PROFILE_NOT_FOUND');
    }
    return sendSuccess(res, mapAuthUser(profile));
  })
);

const SafeAvatarUrlSchema = z
  .string()
  .max(500000)
  .refine(
    (v) => v === '' || /^(\/|https:\/\/|data:image\/(png|jpeg|jpg|webp);base64,)/i.test(v),
    'Avatar image must be a relative path, HTTPS URL, or safe PNG/JPEG/WEBP data URI'
  );

authRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      prefix: z.string().max(20).optional(),
      fullName: z.string().min(2).max(120).optional(),
      department: z.string().max(120).optional(),
      designation: z.string().max(120).optional(),
      profilePicUrl: SafeAvatarUrlSchema.nullable().optional(),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(parsed.error.issues[0]?.message || 'Invalid profile update payload');
    }

    const p = parsed.data;
    if (req.user!.role === 'student') {
      const existingProfile = await fetchUserProfileForAuth(req.user!.userId);
      const existingFullName = String(existingProfile?.full_name ?? req.user!.fullName ?? '');
      if (
        p.fullName !== undefined &&
        p.fullName.trim().toLowerCase() !== existingFullName.trim().toLowerCase()
      ) {
        throw forbidden(
          'Full name is set by the Placement Cell Admin and cannot be modified by students.',
          'FULLNAME_ADMIN_LOCKED'
        );
      }
      const existingDept = String(existingProfile?.department ?? req.user!.department ?? '');
      if (
        p.department !== undefined &&
        p.department.trim().toLowerCase() !== existingDept.trim().toLowerCase()
      ) {
        throw forbidden(
          'Department / stream is assigned by the Placement Cell Admin and cannot be modified by students.',
          'DEPARTMENT_ADMIN_LOCKED'
        );
      }
    }

    const patch: Record<string, unknown> = {};
    if (p.prefix !== undefined) patch.prefix = p.prefix.trim();
    if (req.user!.role !== 'student' && p.fullName !== undefined) {
      patch.full_name = p.fullName.trim();
      patch.avatar_initials = computeInitials(p.fullName);
    }
    if (req.user!.role !== 'student' && p.department !== undefined) patch.department = p.department.trim();
    if (req.user!.role !== 'student' && p.designation !== undefined) patch.designation = p.designation.trim();
    if (p.profilePicUrl !== undefined) patch.profile_pic_url = p.profilePicUrl;

    if (Object.keys(patch).length > 0) {
      let { error } = await supabaseAdmin
        .from('user_profiles')
        .update(patch)
        .eq('id', req.user!.userId);
      if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
        const { prefix: _pr, profile_pic_url: _pp, ...legacyPatch } = patch;
        if (Object.keys(legacyPatch).length > 0) {
          ({ error } = await supabaseAdmin
            .from('user_profiles')
            .update(legacyPatch)
            .eq('id', req.user!.userId));
        } else {
          error = null;
        }
      }
      if (error) throw badRequest(error.message);
    }

    const updated = await fetchUserProfileForAuth(req.user!.userId);
    if (!updated) throw unauthorized('User profile not found');
    return sendSuccess(res, mapAuthUser(updated), 'Profile updated');
  })
);

authRouter.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8, 'New password must be at least 8 characters'),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(parsed.error.issues[0]?.message || 'Valid passwords are required');
    }

    const { error: verifyErr } = await supabaseAuthClient.auth.signInWithPassword({
      email: req.user!.email,
      password: parsed.data.currentPassword,
    });
    if (verifyErr) {
      throw unauthorized('Current password is incorrect', 'INVALID_CREDENTIALS');
    }

    const existingProfile = await fetchUserProfileForAuth(req.user!.userId);
    const nextTokenVersion = Number(existingProfile?.token_version ?? 1) + 1;

    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(req.user!.userId, {
      password: parsed.data.newPassword,
      app_metadata: { token_version: nextTokenVersion },
    });
    if (updateErr) throw badRequest(updateErr.message);

    await supabaseAdmin
      .from('user_profiles')
      .update({ token_version: nextTokenVersion })
      .eq('id', req.user!.userId)
      .then(() => undefined, () => undefined);

    try {
      await supabaseAdmin.auth.admin.signOut(req.user!.accessToken);
    } catch {
      // Ignore signOut failure on older sessions
    }

    const { data: reAuth } = await supabaseAuthClient.auth
      .signInWithPassword({ email: req.user!.email, password: parsed.data.newPassword })
      .catch(() => ({ data: { session: null } }));

    await recordAuditLog(req.user, 'PASSWORD_CHANGED', `user:${req.user!.email}`);
    return sendSuccess(
      res,
      reAuth?.session
        ? {
            updated: true,
            accessToken: reAuth.session.access_token,
            refreshToken: reAuth.session.refresh_token,
            expiresAt: reAuth.session.expires_at
              ? new Date(reAuth.session.expires_at * 1000).toISOString()
              : new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
          }
        : { updated: true },
      'Password updated successfully'
    );
  })
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const Schema = z.object({ refreshToken: z.string().min(10) });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('refreshToken is required');

    const { data, error } = await supabaseAuthClient.auth.refreshSession({
      refresh_token: parsed.data.refreshToken,
    });

    if (error || !data.session || !data.user) {
      throw unauthorized('Refresh token invalid or expired', 'INVALID_REFRESH_TOKEN');
    }

    const profile = await fetchUserProfileForAuth(data.user.id);
    if (!profile) {
      throw unauthorized('User profile not found', 'PROFILE_NOT_FOUND');
    }
    if (profile.is_active === false) {
      throw forbidden('Your account has been disabled by an administrator.', 'ACCOUNT_DISABLED');
    }

    let mintedTokenVer: unknown = data.user.app_metadata?.token_version;
    const jwtParts = data.session.access_token.split('.');
    if (jwtParts.length === 3) {
      try {
        const claims = JSON.parse(Buffer.from(jwtParts[1]!, 'base64url').toString('utf8'));
        if (typeof claims?.app_metadata?.token_version === 'number') {
          mintedTokenVer = claims.app_metadata.token_version;
        }
      } catch {
        // Ignore malformed/non-JWT tokens
      }
    }
    if (
      typeof mintedTokenVer === 'number' &&
      typeof profile.token_version === 'number' &&
      mintedTokenVer < profile.token_version
    ) {
      throw unauthorized('Session has been revoked; please sign in again.', 'SESSION_REVOKED');
    }

    return sendSuccess(res, {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at
        ? new Date(data.session.expires_at * 1000).toISOString()
        : new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
      user: mapAuthUser(profile),
    });
  })
);

authRouter.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    try {
      await supabaseAdmin.auth.admin.signOut(req.user!.accessToken);
    } catch {
      // Ignore signOut error on expired/revoked tokens
    }
    return sendSuccess(res, { loggedOut: true }, 'Logged out');
  })
);
