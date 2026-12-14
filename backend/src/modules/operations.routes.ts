import { Router, type Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import {
  computeInitials,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.middleware.js';
import { dispatchLifecycleEmail } from '../services/notificationService.js';
import {
  cleanStringList,
  getDefaultStructureConfig,
  getRegistrationConfig,
  getSystemStructureConfig,
  publishRealtimeEvent,
  setSystemSetting,
  subscribeRealtimeEvents,
  type StudentProfileFieldDef,
} from '../services/systemSettingsService.js';
import { validateUuidParam } from '../middleware/validateUuid.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import {
  mapAchievement,
  mapAuthUser,
  mapCalendarEvent,
  mapGuideline,
  mapHackathon,
  mapHackathonRegistration,
  mapPlatformSettings,
} from '../utils/mappers.js';
import { ALL_PERMISSIONS, type Permission } from '../utils/permissions.js';
import { imageUpload, uploadPortalImage } from '../utils/imageUpload.js';
import {
  assertPdfBuffer,
  pdfUpload,
  signGuidelineMap,
  signGuidelineUrl,
} from '../utils/pdfUpload.js';
import { asyncHandler, sendCreated, sendSuccess } from '../utils/response.js';

export const hackathonsRouter = Router();
export const achievementsRouter = Router();
export const guidelinesRouter = Router();
export const calendarRouter = Router();
export const analyticsRouter = Router();
export const settingsRouter = Router();
export const ragRouter = Router();
export const mediaRouter = Router();

mediaRouter.post(
  '/upload',
  requireAuth,
  imageUpload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw badRequest('An image file (PNG, JPEG, WEBP, GIF) is required', 'FILE_REQUIRED');
    }
    const rawFolder = String(req.body?.folder || 'hackathons').toLowerCase();
    const allowedFolders = new Set(['hackathons', 'achievements', 'branding', 'avatars', 'companies']);
    if (!allowedFolders.has(rawFolder)) {
      throw badRequest('Invalid media folder');
    }
    if (req.user!.role === 'student' && rawFolder !== 'avatars') {
      throw forbidden('Students can only upload profile avatar images', 'FORBIDDEN');
    }
    const uploaded = await uploadPortalImage({
      folder: rawFolder as 'hackathons' | 'achievements' | 'branding' | 'avatars' | 'companies',
      ownerId: req.user!.userId,
      file: req.file,
    });
    return sendCreated(res, uploaded, 'Image uploaded');
  })
);

function getNowInTimezone(timezone = env.appTimezone): { dateStr: string; hhmm: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const lookup = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = lookup('hour') === '24' ? '00' : lookup('hour');
  return {
    dateStr: `${lookup('year')}-${lookup('month')}-${lookup('day')}`,
    hhmm: `${hour}:${lookup('minute')}`,
  };
}

const PermissionOverrideListSchema = z
  .array(z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]))
  .optional();

function isSafeMediaUri(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return true;
  if (/^\/[^/\s].*$/.test(trimmed)) return true;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
}

function isSafeExternalLink(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const SafeMediaUriSchema = z
  .string()
  .max(1_500_000)
  .refine(isSafeMediaUri, 'Image must be a valid HTTP(S) URL, site path, or PNG/JPEG/WEBP/GIF image')
  .optional();

const SafeExternalLinkSchema = z
  .string()
  .max(2000)
  .refine(isSafeExternalLink, 'External link must start with http:// or https://')
  .optional();

type MediaFallbackEntry = {
  imageUrl?: string | null;
  externalLink?: string | null;
  attachmentStoragePath?: string | null;
  attachmentUpdatedAt?: string | null;
};

export type MediaFallbackSettingKey =
  | 'media_fallback_hackathons'
  | 'media_fallback_achievements'
  | 'media_fallback_guidelines'
  | 'media_fallback_companies';

export async function readMediaFallbackMap(
  settingKey: MediaFallbackSettingKey
): Promise<Record<string, MediaFallbackEntry>> {
  try {
    const res = await supabaseAdmin.from('system_settings').select('value').eq('key', settingKey).maybeSingle();
    const val = res?.data?.value;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return val as Record<string, MediaFallbackEntry>;
    }
  } catch {
    // fallback safely to empty map in mocked tests
  }
  return {};
}

export async function writeMediaFallbackEntry(
  settingKey: MediaFallbackSettingKey,
  id: string,
  entry: MediaFallbackEntry | null
): Promise<void> {
  try {
    const current = await readMediaFallbackMap(settingKey);
    if (entry === null) {
      if (!(id in current)) return;
      delete current[id];
    } else {
      current[id] = { ...(current[id] ?? {}), ...entry };
    }
    await supabaseAdmin.from('system_settings').upsert({ key: settingKey, value: current }, { onConflict: 'key' });
  } catch {
    // ignore in mocked unit tests
  }
}

// ---------------------------------------------------------------------------
// HACKATHONS (Auto-close & delete expired hackathons by endDate + endTime)
// ---------------------------------------------------------------------------
export async function purgeExpiredHackathons(): Promise<number> {
  const { data: rows, error } = await supabaseAdmin.from('hackathons').select('*');
  if (error || !rows || rows.length === 0) return 0;

  const { dateStr: todayStr, hhmm: currentHHMM } = getNowInTimezone();

  const expiredIds = rows
    .filter((h: any) => {
      if (h.auto_delete_on_close === false) return false;
      const endDate = String(h.end_date ?? '');
      const endTime = String(h.end_time ?? '23:59');
      if (!endDate) return false;
      if (endDate < todayStr) return true;
      if (endDate === todayStr && currentHHMM > endTime) return true;
      return false;
    })
    .map((h: any) => h.id);

  if (expiredIds.length > 0) {
    await supabaseAdmin.from('hackathons').delete().in('id', expiredIds);
  }
  return expiredIds.length;
}

hackathonsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    await purgeExpiredHackathons().catch(() => 0);

    const [{ data: hacks, error }, { data: regs }, mediaFallback] = await Promise.all([
      supabaseAdmin.from('hackathons').select('*').order('start_date', { ascending: true }),
      supabaseAdmin.from('hackathon_registrations').select('hackathon_id'),
      readMediaFallbackMap('media_fallback_hackathons'),
    ]);

    if (error) throw badRequest(error.message);

    const regCount = new Map<string, number>();
    for (const r of regs ?? []) {
      regCount.set(r.hackathon_id, (regCount.get(r.hackathon_id) ?? 0) + 1);
    }

    return sendSuccess(
      res,
      (hacks ?? []).map((h) => {
        const fb = mediaFallback[h.id];
        return mapHackathon(
          fb
            ? {
                ...h,
                image_url: h.image_url ?? fb.imageUrl ?? null,
                external_link: h.external_link ?? fb.externalLink ?? null,
              }
            : h,
          regCount.get(h.id) ?? 0
        );
      })
    );
  })
);

hackathonsRouter.get(
  '/my-registrations',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id')
      .eq('user_id', req.user!.userId)
      .maybeSingle();
    if (!student) return sendSuccess(res, []);

    const { data, error } = await supabaseAdmin
      .from('hackathon_registrations')
      .select('*')
      .eq('leader_student_id', student.id)
      .order('created_at', { ascending: false });

    if (error) throw badRequest(error.message);
    return sendSuccess(res, (data ?? []).map(mapHackathonRegistration));
  })
);

hackathonsRouter.post(
  '/',
  requireAuth,
  requirePermission('hackathons:write'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      title: z.string().min(2),
      organizer: z.string().min(2),
      sponsorCompanyName: z.string().optional(),
      mode: z.enum(['online', 'offline', 'hybrid']),
      status: z.enum(['upcoming', 'registration_open', 'live', 'judging', 'completed']).default('upcoming'),
      startDate: z.string(),
      startTime: z.string().optional().default('09:00'),
      endDate: z.string(),
      endTime: z.string().optional().default('23:59'),
      registrationDeadline: z.string(),
      maxTeamSize: z.coerce.number().int().min(1).default(4),
      prizePool: z.string().default('TBD'),
      ppoOpportunity: z.boolean().default(false),
      autoDeleteOnClose: z.boolean().optional().default(true),
      tracks: z.array(z.string()).default([]),
      description: z.string().default(''),
      imageUrl: SafeMediaUriSchema,
      externalLink: SafeExternalLinkSchema,
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message || 'Invalid hackathon payload');

    const h = parsed.data;
    const hackPayload: Record<string, unknown> = {
      title: h.title.trim(),
      organizer: h.organizer.trim(),
      sponsor_company_name: h.sponsorCompanyName ?? null,
      mode: h.mode,
      status: h.status,
      start_date: h.startDate,
      start_time: h.startTime,
      end_date: h.endDate,
      end_time: h.endTime,
      registration_deadline: h.registrationDeadline,
      max_team_size: h.maxTeamSize,
      prize_pool: h.prizePool,
      ppo_opportunity: h.ppoOpportunity,
      auto_delete_on_close: h.autoDeleteOnClose,
      tracks: h.tracks,
      description: h.description,
      image_url: h.imageUrl?.trim() || null,
      external_link: h.externalLink?.trim() || null,
      created_by: req.user!.userId,
    };

    let usedMediaFallback = false;
    let { data, error } = await supabaseAdmin.from('hackathons').insert(hackPayload).select('*').single();
    if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
      usedMediaFallback = true;
      const {
        start_time: _st,
        end_time: _et,
        auto_delete_on_close: _ad,
        image_url: _iu,
        external_link: _el,
        ...legacyHack
      } = hackPayload;
      ({ data, error } = await supabaseAdmin.from('hackathons').insert(legacyHack).select('*').single());
    }

    if (error || !data) throw badRequest(error?.message || 'Failed to create hackathon');
    if (usedMediaFallback && (h.imageUrl?.trim() || h.externalLink?.trim())) {
      await writeMediaFallbackEntry('media_fallback_hackathons', data.id, {
        imageUrl: h.imageUrl?.trim() || null,
        externalLink: h.externalLink?.trim() || null,
      });
    }
    const createdMapped = mapHackathon(
      usedMediaFallback
        ? {
            ...data,
            image_url: data.image_url ?? (h.imageUrl?.trim() || null),
            external_link: data.external_link ?? (h.externalLink?.trim() || null),
          }
        : data,
      0
    );
    await recordAuditLog(req.user, 'HACKATHON_CREATED', `hackathon:${data.title}`);
    publishRealtimeEvent('drives_changed', { resource: 'hackathons', action: 'created' });
    return sendCreated(res, createdMapped);
  })
);

hackathonsRouter.post(
  '/:id/register',
  requireAuth,
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      teamName: z.string().min(2).default('Solo Innovators'),
      track: z.string().optional(),
      memberEmails: z.array(z.string().email()).default([]),
    });

    const parsed = Schema.safeParse(req.body ?? {});
    if (!parsed.success) throw badRequest('Invalid hackathon registration payload');

    const hackathonId = String(req.params.id);
    const { data: hack } = await supabaseAdmin
      .from('hackathons')
      .select('*')
      .eq('id', hackathonId)
      .maybeSingle();

    if (!hack) throw notFound('Hackathon not found');
    if (['judging', 'completed'].includes(hack.status)) {
      throw badRequest('Registration is closed for this hackathon', 'REGISTRATION_CLOSED');
    }

    const { dateStr: todayInTz } = getNowInTimezone();
    if (hack.registration_deadline && todayInTz > String(hack.registration_deadline)) {
      throw badRequest('Hackathon registration deadline has passed', 'REGISTRATION_DEADLINE_PASSED');
    }
    if (hack.end_date && todayInTz > String(hack.end_date)) {
      throw badRequest('Hackathon has already ended', 'HACKATHON_ENDED');
    }

    const availableTracks = Array.isArray(hack.tracks) ? (hack.tracks as string[]) : [];
    const requestedTrack = parsed.data.track?.trim();
    if (requestedTrack && availableTracks.length > 0 && !availableTracks.includes(requestedTrack)) {
      throw badRequest(`Invalid hackathon track "${requestedTrack}"`, 'INVALID_TRACK');
    }

    const uniqueMemberEmails = Array.from(
      new Set(parsed.data.memberEmails.map((m) => m.trim().toLowerCase()).filter(Boolean))
    ).filter((m) => m !== req.user!.email.toLowerCase());
    const totalTeamSize = 1 + uniqueMemberEmails.length;
    if (hack.max_team_size && totalTeamSize > Number(hack.max_team_size)) {
      throw badRequest(
        `Maximum team size for this hackathon is ${hack.max_team_size} (including team leader)`,
        'TEAM_SIZE_EXCEEDED'
      );
    }

    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id, verification_status')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (!student) throw notFound('Student profile not found');
    if (req.user!.role === 'student' && student.verification_status !== 'verified') {
      throw forbidden(
        'Your enrollment request is awaiting Placement Cell Admin approval.',
        'PENDING_ADMIN_APPROVAL'
      );
    }

    const { data: existingRegs } = await supabaseAdmin
      .from('hackathon_registrations')
      .select('id, leader_student_id, member_emails')
      .eq('hackathon_id', hackathonId);

    const dupLeader = (existingRegs ?? []).some((r: any) => r.leader_student_id === student.id);
    if (dupLeader) throw conflict('Already registered for this hackathon', 'ALREADY_REGISTERED');

    const alreadyInOtherTeam = (existingRegs ?? []).some((r: any) => {
      const members = Array.isArray(r.member_emails) ? (r.member_emails as string[]) : [];
      return (
        members.includes(req.user!.email.toLowerCase()) ||
        uniqueMemberEmails.some((m) => members.includes(m))
      );
    });
    if (alreadyInOtherTeam) {
      throw conflict(
        'One or more team members are already listed on another registration for this hackathon',
        'DUPLICATE_TEAM_MEMBER'
      );
    }

    const { data, error } = await supabaseAdmin
      .from('hackathon_registrations')
      .insert({
        hackathon_id: hackathonId,
        leader_student_id: student.id,
        team_name: parsed.data.teamName.trim(),
        track: requestedTrack ?? null,
        member_emails: uniqueMemberEmails,
      })
      .select('*')
      .single();

    if (error || !data) {
      if (error?.code === '23505') {
        throw conflict('Already registered for this hackathon', 'ALREADY_REGISTERED');
      }
      throw badRequest(error?.message || 'Hackathon registration failed');
    }
    return sendCreated(res, mapHackathonRegistration(data), 'Registered for hackathon');
  })
);

hackathonsRouter.patch(
  '/:id',
  requireAuth,
  requirePermission('hackathons:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      title: z.string().min(2).optional(),
      organizer: z.string().min(2).optional(),
      sponsorCompanyName: z.string().nullable().optional(),
      mode: z.enum(['online', 'offline', 'hybrid']).optional(),
      status: z.enum(['upcoming', 'registration_open', 'live', 'judging', 'completed']).optional(),
      startDate: z.string().optional(),
      startTime: z.string().optional(),
      endDate: z.string().optional(),
      endTime: z.string().optional(),
      registrationDeadline: z.string().optional(),
      maxTeamSize: z.coerce.number().int().min(1).optional(),
      prizePool: z.string().optional(),
      ppoOpportunity: z.boolean().optional(),
      autoDeleteOnClose: z.boolean().optional(),
      tracks: z.array(z.string()).optional(),
      description: z.string().optional(),
      imageUrl: SafeMediaUriSchema.nullable(),
      externalLink: SafeExternalLinkSchema.nullable(),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message || 'Invalid hackathon update payload');

    const p = parsed.data;
    const patch: Record<string, unknown> = {};
    if (p.title !== undefined) patch.title = p.title.trim();
    if (p.organizer !== undefined) patch.organizer = p.organizer.trim();
    if (p.sponsorCompanyName !== undefined) patch.sponsor_company_name = p.sponsorCompanyName;
    if (p.mode !== undefined) patch.mode = p.mode;
    if (p.status !== undefined) patch.status = p.status;
    if (p.startDate !== undefined) patch.start_date = p.startDate;
    if (p.startTime !== undefined) patch.start_time = p.startTime;
    if (p.endDate !== undefined) patch.end_date = p.endDate;
    if (p.endTime !== undefined) patch.end_time = p.endTime;
    if (p.registrationDeadline !== undefined) patch.registration_deadline = p.registrationDeadline;
    if (p.maxTeamSize !== undefined) patch.max_team_size = p.maxTeamSize;
    if (p.prizePool !== undefined) patch.prize_pool = p.prizePool;
    if (p.ppoOpportunity !== undefined) patch.ppo_opportunity = p.ppoOpportunity;
    if (p.autoDeleteOnClose !== undefined) patch.auto_delete_on_close = p.autoDeleteOnClose;
    if (p.tracks !== undefined) patch.tracks = p.tracks;
    if (p.description !== undefined) patch.description = p.description;
    if (p.imageUrl !== undefined) patch.image_url = p.imageUrl?.trim() || null;
    if (p.externalLink !== undefined) patch.external_link = p.externalLink?.trim() || null;

    let usedMediaFallback = false;
    let { data, error } = await supabaseAdmin
      .from('hackathons')
      .update(patch)
      .eq('id', String(req.params.id))
      .select('*')
      .maybeSingle();

    if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
      usedMediaFallback = true;
      const {
        start_time: _st,
        end_time: _et,
        auto_delete_on_close: _ad,
        image_url: _iu,
        external_link: _el,
        ...legacyPatch
      } = patch;
      ({ data, error } = await supabaseAdmin
        .from('hackathons')
        .update(legacyPatch)
        .eq('id', String(req.params.id))
        .select('*')
        .maybeSingle());
    }

    if (error || !data) throw notFound('Hackathon not found');

    if (usedMediaFallback && (p.imageUrl !== undefined || p.externalLink !== undefined)) {
      await writeMediaFallbackEntry('media_fallback_hackathons', data.id, {
        ...(p.imageUrl !== undefined ? { imageUrl: p.imageUrl?.trim() || null } : {}),
        ...(p.externalLink !== undefined ? { externalLink: p.externalLink?.trim() || null } : {}),
      });
    }
    const fb = usedMediaFallback ? (await readMediaFallbackMap('media_fallback_hackathons'))[data.id] : undefined;

    const { count } = await supabaseAdmin
      .from('hackathon_registrations')
      .select('*', { count: 'exact', head: true })
      .eq('hackathon_id', data.id);

    publishRealtimeEvent('drives_changed', { resource: 'hackathons', action: 'updated' });
    return sendSuccess(
      res,
      mapHackathon(
        fb
          ? {
              ...data,
              image_url: data.image_url ?? fb.imageUrl ?? null,
              external_link: data.external_link ?? fb.externalLink ?? null,
            }
          : data,
        count ?? 0
      )
    );
  })
);

hackathonsRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('hackathons:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const { error } = await supabaseAdmin.from('hackathons').delete().eq('id', id);
    if (error) throw badRequest(error.message);
    await writeMediaFallbackEntry('media_fallback_hackathons', id, null);
    publishRealtimeEvent('drives_changed', { resource: 'hackathons', action: 'deleted' });
    return res.status(204).send();
  })
);

// ---------------------------------------------------------------------------
// ACHIEVEMENTS (Permanent Showcase — zero expiry timer or auto-deletion)
// ---------------------------------------------------------------------------
const memoryAchievements: Array<Record<string, any>> = [];

function isMissingAchievementsTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === '42P01' || err.code === 'PGRST205';
}

achievementsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const [{ data, error }, mediaFallback] = await Promise.all([
      supabaseAdmin.from('achievements').select('*').order('awarded_date', { ascending: false }),
      readMediaFallbackMap('media_fallback_achievements'),
    ]);

    if (error) {
      if (isMissingAchievementsTable(error)) {
        return sendSuccess(res, memoryAchievements.map(mapAchievement));
      }
      throw badRequest(error.message);
    }

    return sendSuccess(
      res,
      (data ?? []).map((a) => {
        const fb = mediaFallback[a.id];
        return mapAchievement(fb ? { ...a, image_url: a.image_url ?? fb.imageUrl ?? null } : a);
      })
    );
  })
);

achievementsRouter.post(
  '/',
  requireAuth,
  requirePermission('hackathons:write'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      title: z.string().min(2),
      studentName: z.string().optional().default(''),
      studentRollNumber: z.string().optional().default(''),
      batch: z.string().optional().default(''),
      category: z.string().optional().default('placement'),
      badgeLabel: z.string().optional().default('Achiever'),
      description: z.string().optional().default(''),
      imageUrl: SafeMediaUriSchema,
      awardedDate: z.string().optional(),
      isFeatured: z.boolean().optional().default(true),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message || 'Invalid achievement payload');

    const a = parsed.data;
    const rowPayload: Record<string, unknown> = {
      title: a.title.trim(),
      student_name: a.studentName.trim(),
      student_roll_number: a.studentRollNumber.trim().toUpperCase(),
      batch: a.batch.trim(),
      category: a.category.trim(),
      badge_label: a.badgeLabel.trim(),
      description: a.description.trim(),
      image_url: a.imageUrl?.trim() || null,
      awarded_date: a.awardedDate || new Date().toISOString().slice(0, 10),
      is_featured: a.isFeatured,
      created_by: req.user!.userId,
    };

    let usedMediaFallback = false;
    let { data, error } = await supabaseAdmin
      .from('achievements')
      .insert(rowPayload)
      .select('*')
      .single();

    if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
      usedMediaFallback = true;
      const { image_url: _iu, ...legacyAchievement } = rowPayload;
      ({ data, error } = await supabaseAdmin
        .from('achievements')
        .insert(legacyAchievement)
        .select('*')
        .single());
    }

    if (error) {
      if (isMissingAchievementsTable(error)) {
        const memRow = {
          id: crypto.randomUUID(),
          ...rowPayload,
          created_at: new Date().toISOString(),
        };
        memoryAchievements.unshift(memRow);
        publishRealtimeEvent('drives_changed', { resource: 'achievements', action: 'created' });
        return sendCreated(res, mapAchievement(memRow));
      }
      throw badRequest(error.message);
    }

    if (usedMediaFallback && a.imageUrl?.trim()) {
      await writeMediaFallbackEntry('media_fallback_achievements', data.id, {
        imageUrl: a.imageUrl.trim(),
      });
    }
    const createdAch = mapAchievement(
      usedMediaFallback ? { ...data, image_url: data.image_url ?? (a.imageUrl?.trim() || null) } : data
    );
    await recordAuditLog(req.user, 'ACHIEVEMENT_CREATED', `achievement:${data.title}`);
    publishRealtimeEvent('drives_changed', { resource: 'achievements', action: 'created' });
    return sendCreated(res, createdAch);
  })
);

achievementsRouter.patch(
  '/:id',
  requireAuth,
  requirePermission('hackathons:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      title: z.string().min(2).optional(),
      studentName: z.string().optional(),
      studentRollNumber: z.string().optional(),
      batch: z.string().optional(),
      category: z.string().optional(),
      badgeLabel: z.string().optional(),
      description: z.string().optional(),
      imageUrl: SafeMediaUriSchema.nullable(),
      awardedDate: z.string().optional(),
      isFeatured: z.boolean().optional(),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message || 'Invalid achievement update payload');

    const id = String(req.params.id);
    const p = parsed.data;
    const patch: Record<string, unknown> = {};
    if (p.title !== undefined) patch.title = p.title.trim();
    if (p.studentName !== undefined) patch.student_name = p.studentName.trim();
    if (p.studentRollNumber !== undefined) patch.student_roll_number = p.studentRollNumber.trim().toUpperCase();
    if (p.batch !== undefined) patch.batch = p.batch.trim();
    if (p.category !== undefined) patch.category = p.category.trim();
    if (p.badgeLabel !== undefined) patch.badge_label = p.badgeLabel.trim();
    if (p.description !== undefined) patch.description = p.description.trim();
    if (p.imageUrl !== undefined) patch.image_url = p.imageUrl?.trim() || null;
    if (p.awardedDate !== undefined) patch.awarded_date = p.awardedDate;
    if (p.isFeatured !== undefined) patch.is_featured = p.isFeatured;

    if (Object.keys(patch).length === 0) {
      throw badRequest('No achievement fields provided to update');
    }

    let usedMediaFallback = false;
    let { data, error } = await supabaseAdmin
      .from('achievements')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
      usedMediaFallback = true;
      const { image_url: _iu, ...legacyPatch } = patch;
      ({ data, error } = await supabaseAdmin
        .from('achievements')
        .update(legacyPatch)
        .eq('id', id)
        .select('*')
        .maybeSingle());
    }

    if (error) {
      if (isMissingAchievementsTable(error)) {
        const idx = memoryAchievements.findIndex((m) => m.id === id);
        if (idx < 0) throw notFound('Achievement not found');
        memoryAchievements[idx] = { ...memoryAchievements[idx], ...patch };
        publishRealtimeEvent('drives_changed', { resource: 'achievements', action: 'updated' });
        return sendSuccess(res, mapAchievement(memoryAchievements[idx]));
      }
      throw badRequest(error.message);
    }

    if (!data) throw notFound('Achievement not found');
    if (usedMediaFallback && p.imageUrl !== undefined) {
      await writeMediaFallbackEntry('media_fallback_achievements', id, {
        imageUrl: p.imageUrl?.trim() || null,
      });
    }
    const fb = usedMediaFallback ? (await readMediaFallbackMap('media_fallback_achievements'))[id] : undefined;
    publishRealtimeEvent('drives_changed', { resource: 'achievements', action: 'updated' });
    return sendSuccess(res, mapAchievement(fb ? { ...data, image_url: data.image_url ?? fb.imageUrl ?? null } : data));
  })
);

achievementsRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('hackathons:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const { data, error } = await supabaseAdmin.from('achievements').delete().eq('id', id).select('id');
    if (error) {
      if (isMissingAchievementsTable(error)) {
        const idx = memoryAchievements.findIndex((m) => m.id === id);
        if (idx < 0) throw notFound('Achievement not found');
        memoryAchievements.splice(idx, 1);
        publishRealtimeEvent('drives_changed', { resource: 'achievements', action: 'deleted' });
        return res.status(204).send();
      }
      throw badRequest(error.message);
    }
    if (!data || data.length === 0) throw notFound('Achievement not found');
    await writeMediaFallbackEntry('media_fallback_achievements', id, null);
    publishRealtimeEvent('drives_changed', { resource: 'achievements', action: 'deleted' });
    return res.status(204).send();
  })
);

// ---------------------------------------------------------------------------
// PLACEMENT GUIDELINES (Supports real PDF attachments + signed inline URLs)
// ---------------------------------------------------------------------------
const GuidBool = z.preprocess((v) => {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.toLowerCase() === 'true' || v === '1';
  return false;
}, z.boolean());

async function uploadGuidelinePdf(guidelineId: string, file: Express.Multer.File) {
  assertPdfBuffer(file);
  const safeBase = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.pdf$/i, '');
  const storagePath = `${guidelineId}/${Date.now()}_${safeBase || 'guideline'}.pdf`;
  const { error: uploadErr } = await supabaseAdmin.storage
    .from('guideline-attachments')
    .upload(storagePath, file.buffer, {
      contentType: 'application/pdf',
      upsert: true,
    });
  if (uploadErr) {
    throw badRequest(`Guideline PDF upload failed: ${uploadErr.message}`, 'STORAGE_UPLOAD_FAILED');
  }
  return {
    storagePath,
    fileName: file.originalname.replace(/[^\w.\- ()]/g, '_'),
    updatedAt: new Date().toISOString(),
  };
}

async function attachGuidelinePdfMetadata(
  guidelineId: string,
  meta: { storagePath: string; fileName: string; updatedAt: string }
): Promise<Record<string, any> | null> {
  const fullUpdate = await supabaseAdmin
    .from('placement_guidelines')
    .update({
      attachment_file_name: meta.fileName,
      attachment_storage_path: meta.storagePath,
      attachment_updated_at: meta.updatedAt,
    })
    .eq('id', guidelineId)
    .select('*')
    .maybeSingle();

  if (!fullUpdate.error && fullUpdate.data) {
    return fullUpdate.data;
  }

  // Fallback if live Supabase hasn't added attachment_storage_path yet
  const minimalUpdate = await supabaseAdmin
    .from('placement_guidelines')
    .update({ attachment_file_name: meta.fileName })
    .eq('id', guidelineId)
    .select('*')
    .maybeSingle();
  await writeMediaFallbackEntry('media_fallback_guidelines', guidelineId, {
    attachmentStoragePath: meta.storagePath,
    attachmentUpdatedAt: meta.updatedAt,
  });
  return minimalUpdate.data ?? null;
}

guidelinesRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    let query = supabaseAdmin
      .from('placement_guidelines')
      .select('*, user_profiles(full_name)')
      .order('updated_at', { ascending: false });

    if (req.user!.role === 'student') {
      query = query.eq('is_published_to_students', true);
    }

    const [{ data, error }, fallbackMap] = await Promise.all([
      query,
      readMediaFallbackMap('media_fallback_guidelines'),
    ]);
    if (error) throw badRequest(error.message);

    const rows = data ?? [];
    const storagePaths = rows.map(
      (g: any) => g.attachment_storage_path || fallbackMap[g.id]?.attachmentStoragePath || null
    );
    const signedMap = await signGuidelineMap(storagePaths);

    return sendSuccess(
      res,
      rows.map((g: any, idx: number) => {
        const sp = storagePaths[idx];
        const fb = fallbackMap[g.id];
        return mapGuideline(
          {
            ...g,
            attachment_updated_at: g.attachment_updated_at ?? fb?.attachmentUpdatedAt,
          },
          g.user_profiles?.full_name ?? 'Placement Cell',
          sp ? signedMap.get(sp) ?? null : null,
          sp
        );
      })
    );
  })
);

guidelinesRouter.get(
  '/:id/attachment',
  requireAuth,
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [{ data: existing }, fallbackMap] = await Promise.all([
      supabaseAdmin.from('placement_guidelines').select('*').eq('id', id).maybeSingle(),
      readMediaFallbackMap('media_fallback_guidelines'),
    ]);
    if (!existing) throw notFound('Guideline not found');
    if (req.user!.role === 'student' && !existing.is_published_to_students) {
      throw forbidden('Guideline is not published to students', 'FORBIDDEN');
    }
    const storagePath = existing.attachment_storage_path || fallbackMap[id]?.attachmentStoragePath;
    if (!storagePath) throw notFound('No PDF attachment exists for this guideline');
    const signedUrl = await signGuidelineUrl(storagePath);
    if (!signedUrl) throw badRequest('Unable to sign guideline PDF attachment');
    return sendSuccess(res, {
      fileName: existing.attachment_file_name ?? 'guideline.pdf',
      url: signedUrl,
    });
  })
);

guidelinesRouter.post(
  '/',
  requireAuth,
  requirePermission('guidelines:write'),
  pdfUpload.single('attachment'),
  asyncHandler(async (req, res) => {
    if (req.file) {
      assertPdfBuffer(req.file);
    }
    const Schema = z.object({
      title: z.string().min(2),
      category: z.enum([
        'eligibility_policy',
        'offer_rules',
        'code_of_conduct',
        'internship_policy',
        'interview_etiquette',
      ]),
      version: z.string().default('v1.0'),
      summary: z.string().min(2),
      content: z.string().min(2),
      isPublishedToStudents: GuidBool.default(false),
      attachmentFileName: z.string().optional(),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid guideline payload');

    const g = parsed.data;
    const { data, error } = await supabaseAdmin
      .from('placement_guidelines')
      .insert({
        title: g.title.trim(),
        category: g.category,
        version: g.version,
        summary: g.summary,
        content: g.content,
        is_published_to_students: g.isPublishedToStudents,
        indexed_in_rag: false,
        attachment_file_name: req.file ? req.file.originalname : g.attachmentFileName ?? null,
        updated_by: req.user!.userId,
      })
      .select('*')
      .single();

    if (error || !data) throw badRequest(error?.message || 'Failed to create guideline');

    let finalRow = data;
    let signedUrl: string | null = null;
    let sp: string | null = null;
    if (req.file) {
      const meta = await uploadGuidelinePdf(data.id, req.file);
      const updatedWithPdf = await attachGuidelinePdfMetadata(data.id, meta);
      if (updatedWithPdf) finalRow = updatedWithPdf;
      sp = meta.storagePath;
      signedUrl = await signGuidelineUrl(meta.storagePath);
    }

    await recordAuditLog(req.user, 'GUIDELINE_CREATED', `guideline:${data.title}`, {
      hasPdf: Boolean(req.file),
    });
    publishRealtimeEvent('guidelines_changed', { id: data.id });
    return sendCreated(
      res,
      mapGuideline(finalRow, req.user!.fullName, signedUrl, sp)
    );
  })
);

guidelinesRouter.patch(
  '/:id',
  requireAuth,
  requirePermission('guidelines:write'),
  validateUuidParam('id'),
  pdfUpload.single('attachment'),
  asyncHandler(async (req, res) => {
    if (req.file) {
      assertPdfBuffer(req.file);
    }
    const id = String(req.params.id);
    const Schema = z.object({
      title: z.string().min(2).optional(),
      category: z
        .enum(['eligibility_policy', 'offer_rules', 'code_of_conduct', 'internship_policy', 'interview_etiquette'])
        .optional(),
      version: z.string().optional(),
      summary: z.string().optional(),
      content: z.string().optional(),
      isPublishedToStudents: GuidBool.optional(),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid guideline update payload');

    const [{ data: existing }, fallbackMap] = await Promise.all([
      supabaseAdmin.from('placement_guidelines').select('*').eq('id', id).maybeSingle(),
      readMediaFallbackMap('media_fallback_guidelines'),
    ]);
    if (!existing) throw notFound('Guideline not found');

    const oldStoragePath = existing.attachment_storage_path || fallbackMap[id]?.attachmentStoragePath || null;

    const p = parsed.data;
    const patch: Record<string, unknown> = { updated_by: req.user!.userId };
    if (p.title !== undefined) patch.title = p.title.trim();
    if (p.category !== undefined) patch.category = p.category;
    if (p.version !== undefined) patch.version = p.version;
    if (p.summary !== undefined) patch.summary = p.summary;
    if (p.content !== undefined) patch.content = p.content;
    if (p.isPublishedToStudents !== undefined) patch.is_published_to_students = p.isPublishedToStudents;

    const { data, error } = await supabaseAdmin
      .from('placement_guidelines')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error || !data) throw notFound('Guideline not found');

    let finalRow = data;
    let activeStoragePath: string | null = oldStoragePath;
    if (req.file) {
      const meta = await uploadGuidelinePdf(id, req.file);
      const updatedWithPdf = await attachGuidelinePdfMetadata(id, meta);
      if (updatedWithPdf) finalRow = updatedWithPdf;
      activeStoragePath = meta.storagePath;
      if (oldStoragePath && oldStoragePath !== meta.storagePath) {
        await supabaseAdmin.storage.from('guideline-attachments').remove([oldStoragePath]).catch(() => undefined);
      }
    }

    const signedUrl = activeStoragePath ? await signGuidelineUrl(activeStoragePath) : null;
    publishRealtimeEvent('guidelines_changed', { id });
    return sendSuccess(res, mapGuideline(finalRow, req.user!.fullName, signedUrl, activeStoragePath));
  })
);

guidelinesRouter.patch(
  '/:id/toggle-publish',
  requireAuth,
  requirePermission('guidelines:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [{ data: existing }, fallbackMap] = await Promise.all([
      supabaseAdmin.from('placement_guidelines').select('*').eq('id', id).maybeSingle(),
      readMediaFallbackMap('media_fallback_guidelines'),
    ]);

    if (!existing) throw notFound('Guideline not found');

    const { data, error } = await supabaseAdmin
      .from('placement_guidelines')
      .update({
        is_published_to_students: !existing.is_published_to_students,
        updated_by: req.user!.userId,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) throw badRequest(error?.message || 'Failed to update guideline');
    const sp = data.attachment_storage_path || fallbackMap[id]?.attachmentStoragePath || null;
    const signedUrl = sp ? await signGuidelineUrl(sp) : null;
    publishRealtimeEvent('guidelines_changed', { id });
    return sendSuccess(res, mapGuideline(data, req.user!.fullName, signedUrl, sp));
  })
);

guidelinesRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('guidelines:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [{ data: existing }, fallbackMap] = await Promise.all([
      supabaseAdmin.from('placement_guidelines').select('id, attachment_storage_path').eq('id', id).maybeSingle(),
      readMediaFallbackMap('media_fallback_guidelines'),
    ]);
    const storagePath = existing?.attachment_storage_path || fallbackMap[id]?.attachmentStoragePath || null;
    const { error } = await supabaseAdmin.from('placement_guidelines').delete().eq('id', id);
    if (error) throw badRequest(error.message);
    if (storagePath) {
      await supabaseAdmin.storage.from('guideline-attachments').remove([storagePath]).catch(() => undefined);
    }
    await writeMediaFallbackEntry('media_fallback_guidelines', id, null);
    publishRealtimeEvent('guidelines_changed', { id });
    return res.status(204).send();
  })
);

// ---------------------------------------------------------------------------
// CALENDAR & INTERVIEW SCHEDULING
// ---------------------------------------------------------------------------
calendarRouter.get(
  '/events',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { data, error } = await supabaseAdmin
      .from('calendar_events')
      .select('*, placement_drives(id, status, companies(name))')
      .order('event_date', { ascending: true });

    if (error) throw badRequest(error.message);

    let rows = data ?? [];
    if (req.user!.role === 'student') {
      rows = rows.filter(
        (e: any) =>
          !e.drive_id || ['open', 'ongoing', 'closed'].includes(e.placement_drives?.status)
      );
    }

    return sendSuccess(
      res,
      rows.map((e: any) => {
        const mapped = mapCalendarEvent(e);
        if (req.user!.role === 'student') {
          mapped.panelMembers = [];
        }
        return mapped;
      })
    );
  })
);

calendarRouter.post(
  '/events',
  requireAuth,
  requirePermission('calendar:write'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      title: z.string().min(2),
      eventType: z.enum([
        'pre_placement_talk',
        'online_test',
        'technical_interview',
        'hr_interview',
        'hackathon',
        'deadline',
      ]),
      driveId: z.string().uuid().optional(),
      stageId: z.string().uuid().optional(),
      companyName: z.string().optional(),
      date: z.string().min(4),
      startTime: z.string().min(1),
      endTime: z.string().min(1),
      locationOrLink: z.string().min(1),
      panelMembers: z.array(z.string()).default([]),
      assignedStudentsCount: z.coerce.number().int().min(0).default(0),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid calendar event payload');

    const ev = parsed.data;
    const { data, error } = await supabaseAdmin
      .from('calendar_events')
      .insert({
        title: ev.title.trim(),
        event_type: ev.eventType,
        drive_id: ev.driveId ?? null,
        stage_id: ev.stageId ?? null,
        event_date: ev.date,
        start_time: ev.startTime,
        end_time: ev.endTime,
        location_or_link: ev.locationOrLink,
        panel_members: ev.panelMembers,
        assigned_students_count: ev.assignedStudentsCount,
        status: 'scheduled',
        created_by: req.user!.userId,
      })
      .select('*, placement_drives(id, title, companies(name))')
      .single();

    if (error || !data) throw badRequest(error?.message || 'Failed to schedule event');

    if (ev.driveId && ['online_test', 'technical_interview', 'hr_interview'].includes(ev.eventType)) {
      const { data: apps } = await supabaseAdmin
        .from('applications')
        .select('id, student_id, students(user_profiles!students_user_id_fkey(email, full_name))')
        .eq('drive_id', ev.driveId)
        .in('status', ['shortlisted', 'in_process']);

      const companyName = data.placement_drives?.companies?.name ?? ev.companyName ?? 'Recruiting Partner';
      const driveTitle = data.placement_drives?.title ?? ev.title;

      for (const app of apps ?? []) {
        const up: any = (app as any).students?.user_profiles;
        if (up?.email) {
          await dispatchLifecycleEmail({
            triggerEvent: 'interview_scheduled',
            recipientEmail: up.email,
            recipientName: up.full_name,
            companyName,
            driveTitle,
            roundName: ev.title,
            driveId: ev.driveId,
            applicationId: app.id,
            studentId: app.student_id,
            variables: {
              student_name: up.full_name,
              company_name: companyName,
              drive_title: driveTitle,
              round_name: ev.title,
              schedule_time: `${ev.date} ${ev.startTime} - ${ev.endTime}`,
              venue_or_link: ev.locationOrLink,
            },
          });
        }
      }
    }

    await recordAuditLog(req.user, 'CALENDAR_EVENT_CREATED', `event:${data.title}`);
    return sendCreated(res, mapCalendarEvent(data, ev.companyName));
  })
);

calendarRouter.patch(
  '/events/:id',
  requireAuth,
  requirePermission('calendar:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      title: z.string().min(2).optional(),
      eventType: z
        .enum(['pre_placement_talk', 'online_test', 'technical_interview', 'hr_interview', 'hackathon', 'deadline'])
        .optional(),
      driveId: z.string().uuid().nullable().optional(),
      stageId: z.string().uuid().nullable().optional(),
      date: z.string().optional(),
      startTime: z.string().optional(),
      endTime: z.string().optional(),
      locationOrLink: z.string().optional(),
      panelMembers: z.array(z.string()).optional(),
      assignedStudentsCount: z.coerce.number().int().min(0).optional(),
      status: z.enum(['scheduled', 'completed', 'rescheduled', 'cancelled']).optional(),
      rescheduleReason: z.string().max(400).optional(),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid calendar event update');

    const p = parsed.data;
    const patch: Record<string, unknown> = {};
    if (p.title !== undefined) patch.title = p.title.trim();
    if (p.eventType !== undefined) patch.event_type = p.eventType;
    if (p.driveId !== undefined) patch.drive_id = p.driveId;
    if (p.stageId !== undefined) patch.stage_id = p.stageId;
    if (p.date !== undefined) patch.event_date = p.date;
    if (p.startTime !== undefined) patch.start_time = p.startTime;
    if (p.endTime !== undefined) patch.end_time = p.endTime;
    if (p.locationOrLink !== undefined) patch.location_or_link = p.locationOrLink.trim();
    if (p.panelMembers !== undefined) patch.panel_members = p.panelMembers;
    if (p.assignedStudentsCount !== undefined) patch.assigned_students_count = p.assignedStudentsCount;
    if (p.status !== undefined) patch.status = p.status;

    if (Object.keys(patch).length === 0) {
      throw badRequest('No calendar fields provided for update');
    }

    const { data, error } = await supabaseAdmin
      .from('calendar_events')
      .update(patch)
      .eq('id', String(req.params.id))
      .select('*, placement_drives(id, title, companies(name))')
      .maybeSingle();

    if (error || !data) throw notFound('Calendar event not found');

    if (p.status === 'rescheduled' && data.drive_id) {
      const { data: apps } = await supabaseAdmin
        .from('applications')
        .select('id, student_id, students(user_profiles!students_user_id_fkey(email, full_name))')
        .eq('drive_id', data.drive_id)
        .in('status', ['shortlisted', 'in_process']);

      const companyName = data.placement_drives?.companies?.name ?? 'Recruiting Partner';
      const driveTitle = data.placement_drives?.title ?? data.title;
      const newSlot = `${data.event_date} ${data.start_time} - ${data.end_time}`;

      const notificationsToInsert = (apps ?? []).map((app: any) => ({
        student_id: app.student_id,
        title: `Rescheduled: ${data.title}`,
        message: `${data.title} (${companyName}) has been rescheduled to ${newSlot} at ${data.location_or_link}.${p.rescheduleReason ? ` Note: ${p.rescheduleReason}` : ''}`,
        category: 'Schedule Update',
        drive_id: data.drive_id,
      }));
      if (notificationsToInsert.length > 0) {
        await supabaseAdmin.from('student_notifications').insert(notificationsToInsert);
      }

      for (const app of apps ?? []) {
        const up: any = (app as any).students?.user_profiles;
        if (up?.email) {
          await dispatchLifecycleEmail({
            triggerEvent: 'round_scheduled',
            recipientEmail: up.email,
            recipientName: up.full_name,
            companyName,
            driveTitle,
            roundName: `${data.title} (Rescheduled)`,
            driveId: data.drive_id,
            applicationId: app.id,
            studentId: app.student_id,
            variables: {
              student_name: up.full_name,
              company_name: companyName,
              drive_title: driveTitle,
              round_name: `${data.title} (Rescheduled)`,
              schedule_time: newSlot,
              venue_or_link: data.location_or_link,
              remarks: p.rescheduleReason ?? 'Schedule updated by Placement Cell.',
            },
          });
        }
      }
    }

    await recordAuditLog(
      req.user,
      p.status === 'rescheduled' ? 'CALENDAR_EVENT_RESCHEDULED' : 'CALENDAR_EVENT_UPDATED',
      `event:${data.title}`
    );
    return sendSuccess(res, mapCalendarEvent(data));
  })
);

calendarRouter.delete(
  '/events/:id',
  requireAuth,
  requirePermission('calendar:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: existing } = await supabaseAdmin
      .from('calendar_events')
      .select('id, title')
      .eq('id', String(req.params.id))
      .maybeSingle();
    const { error } = await supabaseAdmin.from('calendar_events').delete().eq('id', String(req.params.id));
    if (error) throw badRequest(error.message);
    if (existing) {
      await recordAuditLog(req.user, 'CALENDAR_EVENT_DELETED', `event:${existing.title}`);
    }
    return res.status(204).send();
  })
);

// ---------------------------------------------------------------------------
// ANALYTICS OVERVIEW (100% live from PostgreSQL)
// ---------------------------------------------------------------------------
analyticsRouter.get(
  '/overview',
  requireAuth,
  requirePermission('analytics:read'),
  asyncHandler(async (_req, res) => {
    const [
      { data: students, error: sErr },
      { data: companies, error: cErr },
      { data: drives, error: dErr },
      { data: pipeline, error: pErr },
      { data: batchMetrics, error: bErr },
      { data: apps, error: aErr },
    ] = await Promise.all([
      supabaseAdmin.from('students').select('id, verification_status, placement_status, placed_package_lpa'),
      supabaseAdmin.from('companies').select('id, name, tier, status'),
      supabaseAdmin.from('placement_drives').select('id, company_id, status, drive_date, created_at'),
      supabaseAdmin.from('recruitment_pipeline').select('application_id, overall_status, offer_ctc_lpa, offer_released_at, updated_at'),
      supabaseAdmin.from('analytics_batch_metrics').select('*'),
      supabaseAdmin.from('applications').select('id, drive_id'),
    ]);

    if (sErr || cErr || dErr || pErr || bErr || aErr) {
      throw badRequest(
        sErr?.message || cErr?.message || dErr?.message || pErr?.message || bErr?.message || aErr?.message || 'Analytics query failed'
      );
    }

    const totalRegisteredStudents = (students ?? []).length;
    const eligibleStudents = (students ?? []).filter((s) => s.verification_status === 'verified').length;
    const placedStudentsList = (students ?? []).filter(
      (s) => s.placement_status === 'placed_dream' || s.placement_status === 'placed_core'
    );
    const placedStudents = placedStudentsList.length;
    const placementRatePercent =
      eligibleStudents > 0 ? Number(((placedStudents / eligibleStudents) * 100).toFixed(1)) : 0;

    const activeDrivesCount = (drives ?? []).filter((d) =>
      ['open', 'ongoing'].includes(d.status)
    ).length;
    const partnerCompaniesCount = (companies ?? []).filter((c) => c.status !== 'archived').length;

    const packages = placedStudentsList
      .map((s) => Number(s.placed_package_lpa ?? 0))
      .filter((p) => p > 0)
      .sort((a, b) => a - b);
    const avgPackageLpa =
      packages.length > 0
        ? Number((packages.reduce((sum, p) => sum + p, 0) / packages.length).toFixed(2))
        : 0;
    const medianPackageLpa =
      packages.length === 0
        ? 0
        : packages.length % 2 === 1
        ? packages[Math.floor(packages.length / 2)]
        : Number(((packages[packages.length / 2 - 1] + packages[packages.length / 2]) / 2).toFixed(2));
    const highestPackageLpa = packages.length > 0 ? Math.max(...packages) : 0;

    // Company-wise hiring & NIRF conversion funnel
    const driveToCompany = new Map<string, string>();
    for (const d of drives ?? []) {
      driveToCompany.set(d.id, d.company_id);
    }
    const appToDrive = new Map<string, string>();
    for (const a of apps ?? []) {
      appToDrive.set(a.id, a.drive_id);
    }
    const companyStatsMap = new Map<
      string,
      { companyName: string; tier: string; drivesCount: number; applicantsCount: number; offersCount: number }
    >();
    for (const c of companies ?? []) {
      if (c.status === 'archived') continue;
      companyStatsMap.set(c.id, {
        companyName: c.name,
        tier: c.tier,
        drivesCount: 0,
        applicantsCount: 0,
        offersCount: 0,
      });
    }
    for (const d of drives ?? []) {
      const bucket = companyStatsMap.get(d.company_id);
      if (bucket) bucket.drivesCount += 1;
    }
    for (const a of apps ?? []) {
      const compId = driveToCompany.get(a.drive_id);
      const bucket = compId ? companyStatsMap.get(compId) : undefined;
      if (bucket) bucket.applicantsCount += 1;
    }
    for (const p of pipeline ?? []) {
      if (['selected', 'offer_released', 'offer_accepted'].includes(p.overall_status)) {
        const dId = appToDrive.get(p.application_id);
        const compId = dId ? driveToCompany.get(dId) : undefined;
        const bucket = compId ? companyStatsMap.get(compId) : undefined;
        if (bucket) bucket.offersCount += 1;
      }
    }
    const companyFunnel = Array.from(companyStatsMap.values())
      .filter((c) => c.drivesCount > 0 || c.offersCount > 0)
      .sort((a, b) => b.offersCount - a.offersCount || b.applicantsCount - a.applicantsCount)
      .slice(0, 12);

    const totalOffersReleased = (pipeline ?? []).filter((p) =>
      ['selected', 'offer_released', 'offer_accepted'].includes(p.overall_status)
    ).length;

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const trendMap = new Map<string, { sortKey: number; month: string; offersCount: number; drivesCount: number }>();

    for (const d of drives ?? []) {
      const dt = new Date(d.drive_date || d.created_at);
      if (!Number.isNaN(dt.getTime())) {
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const label = `${monthNames[dt.getMonth()]} ${String(dt.getFullYear()).slice(-2)}`;
        const entry = trendMap.get(key) ?? {
          sortKey: dt.getFullYear() * 100 + dt.getMonth(),
          month: label,
          offersCount: 0,
          drivesCount: 0,
        };
        entry.drivesCount += 1;
        trendMap.set(key, entry);
      }
    }
    for (const p of pipeline ?? []) {
      if (['selected', 'offer_released', 'offer_accepted'].includes(p.overall_status)) {
        const dt = new Date(p.offer_released_at || p.updated_at);
        if (!Number.isNaN(dt.getTime())) {
          const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
          const label = `${monthNames[dt.getMonth()]} ${String(dt.getFullYear()).slice(-2)}`;
          const entry = trendMap.get(key) ?? {
            sortKey: dt.getFullYear() * 100 + dt.getMonth(),
            month: label,
            offersCount: 0,
            drivesCount: 0,
          };
          entry.offersCount += 1;
          trendMap.set(key, entry);
        }
      }
    }

    const monthlyTrends = Array.from(trendMap.values())
      .sort((a, b) => a.sortKey - b.sortKey)
      .map(({ month, offersCount, drivesCount }) => ({ month, offersCount, drivesCount }));

    const ctcBands = [
      { range: '0–6 LPA', count: packages.filter((p) => p < 6).length },
      { range: '6–12 LPA', count: packages.filter((p) => p >= 6 && p < 12).length },
      { range: '12–18 LPA', count: packages.filter((p) => p >= 12 && p < 18).length },
      { range: '18+ LPA', count: packages.filter((p) => p >= 18).length },
    ];

    const structure = await getSystemStructureConfig();
    const metricsByBatch = new Map<string, any>();
    for (const b of batchMetrics ?? []) {
      metricsByBatch.set(b.batch, {
        batch: b.batch,
        eligibleStudents: Number(b.eligible_students ?? 0),
        placedStudents: Number(b.placed_students ?? 0),
        placementRatePercent: Number(b.placement_rate_percent ?? 0),
        avgCtcLpa: Number(b.avg_ctc_lpa ?? 0),
        highestCtcLpa: Number(b.highest_ctc_lpa ?? 0),
      });
    }
    const mergedBatchMetrics = [
      ...structure.batches.map(
        (batch) =>
          metricsByBatch.get(batch) ?? {
            batch,
            eligibleStudents: 0,
            placedStudents: 0,
            placementRatePercent: 0,
            avgCtcLpa: 0,
            highestCtcLpa: 0,
          }
      ),
      ...Array.from(metricsByBatch.values()).filter((m) => !structure.batches.includes(m.batch)),
    ];

    return sendSuccess(res, {
      totalRegisteredStudents,
      eligibleStudents,
      placedStudents,
      placementRatePercent,
      activeDrivesCount,
      partnerCompaniesCount,
      avgPackageLpa,
      medianPackageLpa,
      highestPackageLpa,
      totalOffersReleased,
      batchMetrics: mergedBatchMetrics,
      monthlyTrends,
      ctcDistribution: ctcBands,
      companyFunnel,
    });
  })
);

settingsRouter.get(
  '/public-config',
  asyncHandler(async (_req, res) => {
    const [structure, platformRes, regConfig] = await Promise.all([
      getSystemStructureConfig(),
      supabaseAdmin
        .from('platform_settings')
        .select(
          'academic_cycle, institution_name, placement_cell_email, max_offers_per_student, dream_tier_threshold_lpa, super_dream_threshold_lpa'
        )
        .eq('id', 1)
        .maybeSingle(),
      getRegistrationConfig(),
    ]);
    return sendSuccess(res, {
      batches: structure.batches,
      departments: structure.departments,
      studentProfileFields: structure.studentProfileFields,
      branding: structure.branding,
      academicCycle: platformRes.data?.academic_cycle ?? '2026-27',
      institutionName: platformRes.data?.institution_name ?? structure.branding.fullName,
      placementCellEmail: platformRes.data?.placement_cell_email ?? 'placements@universalai.in',
      maxOffersPerStudent: Number(platformRes.data?.max_offers_per_student ?? 2),
      dreamTierThresholdLpa: Number(platformRes.data?.dream_tier_threshold_lpa ?? 12),
      superDreamThresholdLpa: Number(platformRes.data?.super_dream_threshold_lpa ?? 18),
      registrationCodeRequired: Boolean(
        regConfig.enabled && (regConfig.keys.some((k) => k.active) || regConfig.secretCode.trim())
      ),
    });
  })
);

settingsRouter.get(
  '/settings/registration-code',
  requireAuth,
  requirePermission('settings:read'),
  asyncHandler(async (_req, res) => {
    const cfg = await getRegistrationConfig();
    return sendSuccess(res, cfg);
  })
);

settingsRouter.put(
  '/settings/registration-code',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const KeyRuleSchema = z.object({
      id: z.string().trim().min(1).max(60),
      code: z.string().trim().min(2, 'Each secret key must be at least 2 characters').max(80),
      label: z.string().trim().max(120).optional().default(''),
      batch: z.string().trim().min(1, 'Batch is required for each enrollment key').max(80),
      department: z.string().trim().min(1, 'Department is required for each enrollment key').max(120),
      degree: z.string().trim().max(60).optional().default('B.Tech'),
      university: z.string().trim().max(140).optional().default('Universal AI University'),
      section: z.string().trim().max(40).optional().default(''),
      active: z.boolean().optional().default(true),
      createdAt: z.string().optional(),
    });
    const Schema = z.object({
      enabled: z.boolean(),
      secretCode: z.string().trim().max(80).optional().default(''),
      keys: z.array(KeyRuleSchema).optional(),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(parsed.error.issues[0]?.message || 'Invalid registration key configuration');
    }

    const structure = await getSystemStructureConfig();
    const existingCfg = await getRegistrationConfig();
    const keys: typeof existingCfg.keys =
      parsed.data.keys && parsed.data.keys.length > 0
        ? parsed.data.keys.map((k) => ({
            ...k,
            label: k.label || `${k.batch} · ${k.department}`,
            degree: k.degree || 'B.Tech',
            university: k.university || 'Universal AI University',
            section: k.section || '',
            createdAt: k.createdAt || new Date().toISOString(),
          }))
        : parsed.data.secretCode
        ? [
            {
              id: existingCfg.keys[0]?.id || 'default-key',
              code: parsed.data.secretCode,
              label: existingCfg.keys[0]?.label || 'Default Enrollment Key',
              batch: existingCfg.keys[0]?.batch || structure.batches[0] || '1st Year',
              department: existingCfg.keys[0]?.department || structure.departments[0] || 'Computer Science & AI',
              degree: existingCfg.keys[0]?.degree || 'B.Tech',
              university: existingCfg.keys[0]?.university || 'Universal AI University',
              section: existingCfg.keys[0]?.section || '',
              active: true,
              createdAt: existingCfg.keys[0]?.createdAt || new Date().toISOString(),
            },
          ]
        : [];

    const activeCodes = new Set<string>();
    for (const k of keys) {
      const lower = k.code.trim().toLowerCase();
      if (k.active) {
        if (activeCodes.has(lower)) {
          throw badRequest(`Duplicate active enrollment key "${k.code}"`);
        }
        activeCodes.add(lower);
      }
    }

    if (parsed.data.enabled && activeCodes.size === 0) {
      throw badRequest('At least one active cohort registration key is required when key-gated registration is enabled');
    }

    const payloadToSave = {
      enabled: parsed.data.enabled,
      secretCode: keys.find((k) => k.active)?.code ?? keys[0]?.code ?? '',
      keys,
    };

    const saved = await setSystemSetting('registration_config', payloadToSave, req.user!.userId);
    await recordAuditLog(req.user, 'REGISTRATION_CODE_UPDATED', 'system_settings:registration_config', {
      enabled: saved.enabled,
      keysCount: saved.keys.length,
    });
    return sendSuccess(res, saved, 'Student cohort registration keys updated');
  })
);

const activeSseCleanups = new Set<() => void>();

export function closeAllSseStreams() {
  for (const cleanup of Array.from(activeSseCleanups)) {
    cleanup();
  }
}

settingsRouter.get(
  '/events/stream',
  requireAuth,
  (req, res) => {
    req.setTimeout(0);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (evt: { type: string; payload: Record<string, unknown>; timestamp: string }) => {
      if (res.writableEnded) return;
      res.write(`event: ${evt.type}\n`);
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
    };

    writeEvent({ type: 'connected', payload: { userId: req.user?.userId }, timestamp: new Date().toISOString() });
    const unsubscribe = subscribeRealtimeEvents(writeEvent);
    const keepAlive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 25_000);

    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      activeSseCleanups.delete(cleanup);
      clearInterval(keepAlive);
      unsubscribe();
      if (!res.writableEnded) {
        res.end();
      }
    };

    activeSseCleanups.add(cleanup);
    req.on('close', cleanup);
    res.on('error', cleanup);
  }
);

settingsRouter.get(
  '/settings/structure',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const structure = await getSystemStructureConfig();
    return sendSuccess(res, structure);
  })
);

settingsRouter.get(
  '/settings/batches',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const structure = await getSystemStructureConfig();
    return sendSuccess(res, { batches: structure.batches });
  })
);

settingsRouter.put(
  '/settings/batches',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const batches = cleanStringList(req.body?.batches);
    if (batches.length === 0) {
      throw badRequest('At least one batch / cohort is required');
    }
    const saved = await setSystemSetting('batches', batches, req.user!.userId);
    await recordAuditLog(req.user, 'BATCHES_UPDATED', 'system_settings:batches', { batches: saved });
    return sendSuccess(res, { batches: saved }, 'Batches / cohorts updated');
  })
);

settingsRouter.get(
  '/settings/departments',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const structure = await getSystemStructureConfig();
    return sendSuccess(res, { departments: structure.departments });
  })
);

settingsRouter.put(
  '/settings/departments',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const departments = cleanStringList(req.body?.departments);
    if (departments.length === 0) {
      throw badRequest('At least one department is required');
    }
    const saved = await setSystemSetting('departments', departments, req.user!.userId);
    await recordAuditLog(req.user, 'DEPARTMENTS_UPDATED', 'system_settings:departments', { departments: saved });
    return sendSuccess(res, { departments: saved }, 'Departments updated');
  })
);

settingsRouter.get(
  '/settings/designations',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const structure = await getSystemStructureConfig();
    return sendSuccess(res, { designations: structure.designations });
  })
);

settingsRouter.put(
  '/settings/designations',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const designations = cleanStringList(req.body?.designations);
    if (designations.length === 0) {
      throw badRequest('At least one designation is required');
    }
    const saved = await setSystemSetting('designations', designations, req.user!.userId);
    await recordAuditLog(req.user, 'DESIGNATIONS_UPDATED', 'system_settings:designations', { designations: saved });
    return sendSuccess(res, { designations: saved }, 'Designations updated');
  })
);

const ProfileFieldSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, 'Field key must start with a letter and be alphanumeric'),
  label: z.string().trim().min(2).max(80),
  section: z.string().trim().min(2).max(80).default('Coding & Developer Profiles'),
  fieldType: z.enum(['url', 'text', 'number']).default('url'),
  placeholder: z.string().max(140).optional(),
  required: z.boolean().default(false),
  enabled: z.boolean().default(true),
  isCore: z.boolean().optional(),
});

settingsRouter.get(
  '/settings/profile-fields',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const structure = await getSystemStructureConfig();
    return sendSuccess(res, { fields: structure.studentProfileFields });
  })
);

settingsRouter.put(
  '/settings/profile-fields',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      fields: z.array(ProfileFieldSchema).min(1),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid student profile fields configuration', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const seen = new Set<string>();
    const deduped: StudentProfileFieldDef[] = [];
    for (const f of parsed.data.fields) {
      const k = f.key.toLowerCase();
      if (seen.has(k)) {
        throw badRequest(`Duplicate profile field key: ${f.key}`);
      }
      seen.add(k);
      deduped.push(f);
    }

    const saved = await setSystemSetting('student_profile_fields', deduped, req.user!.userId);
    await recordAuditLog(req.user, 'PROFILE_FIELDS_UPDATED', 'system_settings:student_profile_fields', {
      count: saved.length,
    });
    return sendSuccess(res, { fields: saved }, 'Student profile fields updated');
  })
);

settingsRouter.get(
  '/settings/branding',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const structure = await getSystemStructureConfig();
    return sendSuccess(res, structure.branding);
  })
);

settingsRouter.put(
  '/settings/branding',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      shortName: z.string().trim().min(1).max(40),
      fullName: z.string().trim().min(2).max(120),
      subtitle: z.string().trim().min(1).max(120),
      logoUrl: z.string().trim().max(500000).default('/connectx-logo.jpeg'),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid branding payload');

    const saved = await setSystemSetting('branding', parsed.data, req.user!.userId);
    await supabaseAdmin
      .from('platform_settings')
      .update({ institution_name: parsed.data.fullName, updated_by: req.user!.userId })
      .eq('id', 1);
    publishRealtimeEvent('settings_changed', { key: 'branding' });
    await recordAuditLog(req.user, 'BRANDING_UPDATED', 'system_settings:branding');
    return sendSuccess(res, saved, 'Portal branding updated');
  })
);

settingsRouter.post(
  '/settings/structure/reset',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const target = String(req.body?.key ?? 'all');
    const defaults = getDefaultStructureConfig();
    if (target === 'batches' || target === 'all') {
      await setSystemSetting('batches', defaults.batches, req.user!.userId);
    }
    if (target === 'departments' || target === 'all') {
      await setSystemSetting('departments', defaults.departments, req.user!.userId);
    }
    if (target === 'designations' || target === 'all') {
      await setSystemSetting('designations', defaults.designations, req.user!.userId);
    }
    if (target === 'student_profile_fields' || target === 'all') {
      await setSystemSetting('student_profile_fields', defaults.studentProfileFields, req.user!.userId);
    }
    if (target === 'branding' || target === 'all') {
      await setSystemSetting('branding', defaults.branding, req.user!.userId);
    }
    const structure = await getSystemStructureConfig();
    publishRealtimeEvent('settings_changed', { key: target });
    await recordAuditLog(req.user, 'STRUCTURE_RESET_DEFAULTS', `system_settings:${target}`);
    return sendSuccess(res, structure, 'Reset to defaults');
  })
);

// ---------------------------------------------------------------------------
// STAFF & ROLE ACCESS MANAGEMENT (SUPER_ADMIN)
// ---------------------------------------------------------------------------
const StaffRoleSchema = z.enum(['super_admin', 'placement_officer', 'coordinator', 'faculty_viewer']);

settingsRouter.get(
  '/settings/users',
  requireAuth,
  requirePermission('settings:read'),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('user_profiles')
      .select('*')
      .neq('role', 'student')
      .order('created_at', { ascending: true });

    if (error) throw badRequest(error.message);
    return sendSuccess(res, (data ?? []).map(mapAuthUser));
  })
);

settingsRouter.post(
  '/settings/users',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      email: z.string().email(),
      prefix: z.string().max(20).optional().default(''),
      fullName: z.string().min(2).max(120),
      role: StaffRoleSchema,
      department: z.string().optional().default('Training & Placement Cell'),
      designation: z.string().optional().default('Placement Officer'),
      password: z.string().min(8, 'Temporary password must be at least 8 characters'),
      permissionOverrides: z
        .object({
          grant: PermissionOverrideListSchema,
          revoke: PermissionOverrideListSchema,
        })
        .optional()
        .default({}),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(parsed.error.issues[0]?.message || 'Invalid staff user payload');
    }

    const p = parsed.data;
    const normalizedEmail = p.email.trim().toLowerCase();
    const { data: existing } = await supabaseAdmin
      .from('user_profiles')
      .select('id')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (existing) {
      throw conflict(`An account with email ${normalizedEmail} already exists`, 'EMAIL_EXISTS');
    }

    const { data: createdAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail,
      password: p.password,
      email_confirm: true,
      user_metadata: { full_name: p.fullName.trim(), role: p.role },
      app_metadata: { token_version: 1 },
    });

    if (authErr || !createdAuth.user) {
      throw badRequest(authErr?.message || 'Failed to create staff auth account');
    }

    const userId = createdAuth.user.id;
    const payload: Record<string, unknown> = {
      id: userId,
      email: normalizedEmail,
      prefix: p.prefix.trim(),
      full_name: p.fullName.trim(),
      role: p.role,
      department: p.department.trim(),
      designation: p.designation.trim(),
      avatar_initials: computeInitials(p.fullName),
      is_active: true,
      token_version: 1,
      permission_overrides: p.permissionOverrides,
      created_by: req.user!.userId,
    };

    let { data: profile, error: profErr } = await supabaseAdmin
      .from('user_profiles')
      .insert(payload)
      .select('*')
      .single();

    if (profErr && (profErr.message.includes('column') || profErr.code === 'PGRST204')) {
      const { prefix: _pr, is_active: _ia, token_version: _tv, permission_overrides: _po, created_by: _cb, ...legacy } =
        payload;
      ({ data: profile, error: profErr } = await supabaseAdmin
        .from('user_profiles')
        .insert(legacy)
        .select('*')
        .single());
    }

    if (profErr || !profile) {
      await supabaseAdmin.auth.admin.deleteUser(userId).catch(() => {});
      throw badRequest(profErr?.message || 'Failed to save staff profile');
    }

    publishRealtimeEvent('staff_changed', { userId });
    await recordAuditLog(req.user, 'STAFF_USER_CREATED', `user:${normalizedEmail}`, { role: p.role });
    return sendCreated(res, mapAuthUser(profile), 'Staff account created');
  })
);

settingsRouter.patch(
  '/settings/users/:id',
  requireAuth,
  requirePermission('settings:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      prefix: z.string().max(20).optional(),
      fullName: z.string().min(2).max(120).optional(),
      role: StaffRoleSchema.optional(),
      department: z.string().optional(),
      designation: z.string().optional(),
      isActive: z.boolean().optional(),
      permissionOverrides: z
        .object({
          grant: PermissionOverrideListSchema,
          revoke: PermissionOverrideListSchema,
        })
        .optional(),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(parsed.error.issues[0]?.message || 'Invalid staff update payload');
    }

    const userId = String(req.params.id);
    if (userId === req.user!.userId && parsed.data.isActive === false) {
      throw badRequest('You cannot disable your own active Super Admin account');
    }

    const { data: existing } = await supabaseAdmin
      .from('user_profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!existing) throw notFound('Staff user not found');
    if (existing.role === 'student') {
      throw badRequest('Use the Student Directory to manage student accounts');
    }

    const p = parsed.data;
    const patch: Record<string, unknown> = {};
    if (p.prefix !== undefined) patch.prefix = p.prefix.trim();
    if (p.fullName !== undefined) {
      patch.full_name = p.fullName.trim();
      patch.avatar_initials = computeInitials(p.fullName);
    }
    if (p.role !== undefined) patch.role = p.role;
    if (p.department !== undefined) patch.department = p.department.trim();
    if (p.designation !== undefined) patch.designation = p.designation.trim();
    const nextTokenVersion =
      p.isActive !== undefined || p.permissionOverrides !== undefined || p.role !== undefined
        ? Number(existing.token_version ?? 1) + 1
        : Number(existing.token_version ?? 1);
    if (p.isActive !== undefined) {
      patch.is_active = p.isActive;
      patch.token_version = nextTokenVersion;
    } else if (p.permissionOverrides !== undefined || p.role !== undefined) {
      patch.token_version = nextTokenVersion;
    }
    if (p.permissionOverrides !== undefined) {
      patch.permission_overrides = p.permissionOverrides;
    }

    if (Object.keys(patch).length > 0) {
      let { error } = await supabaseAdmin.from('user_profiles').update(patch).eq('id', userId);
      if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
        const { prefix: _pr, is_active: _ia, token_version: _tv, permission_overrides: _po, ...legacy } = patch;
        if (Object.keys(legacy).length > 0) {
          ({ error } = await supabaseAdmin.from('user_profiles').update(legacy).eq('id', userId));
        } else {
          error = null;
        }
      }
      if (error) throw badRequest(error.message);
    }

    if (p.role !== undefined || p.fullName !== undefined || p.isActive !== undefined || p.permissionOverrides !== undefined) {
      await supabaseAdmin.auth.admin
        .updateUserById(userId, {
          ...(p.isActive !== undefined ? { ban_duration: p.isActive ? 'none' : '876000h' } : {}),
          app_metadata: { token_version: nextTokenVersion },
          user_metadata: {
            full_name: p.fullName ?? existing.full_name,
            role: p.role ?? existing.role,
          },
        })
        .catch(() => {});
    }

    const { data: updated } = await supabaseAdmin
      .from('user_profiles')
      .select('*')
      .eq('id', userId)
      .single();

    publishRealtimeEvent('staff_changed', { userId });
    await recordAuditLog(req.user, 'STAFF_USER_UPDATED', `user:${existing.email}`, patch);
    return sendSuccess(res, mapAuthUser(updated!), 'Staff access updated');
  })
);

settingsRouter.post(
  '/settings/users/:id/password',
  requireAuth,
  requirePermission('settings:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({ password: z.string().min(8, 'Password must be at least 8 characters') });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message || 'Valid password required');

    const userId = String(req.params.id);
    const { data: existing } = await supabaseAdmin
      .from('user_profiles')
      .select('id, email, token_version')
      .eq('id', userId)
      .maybeSingle();

    if (!existing) throw notFound('Staff user not found');

    const nextTokenVersion = Number(existing.token_version ?? 1) + 1;
    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: parsed.data.password,
      app_metadata: { token_version: nextTokenVersion },
    });
    if (error) throw badRequest(error.message);

    await supabaseAdmin
      .from('user_profiles')
      .update({ token_version: nextTokenVersion })
      .eq('id', userId)
      .then(() => undefined, () => undefined);

    await recordAuditLog(req.user, 'STAFF_PASSWORD_RESET', `user:${existing.email}`);
    return sendSuccess(res, { reset: true }, 'Staff password updated');
  })
);

settingsRouter.delete(
  '/settings/users/:id',
  requireAuth,
  requirePermission('settings:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const userId = String(req.params.id);
    if (userId === req.user!.userId) {
      throw badRequest('You cannot revoke your own active account');
    }

    const { data: existing } = await supabaseAdmin
      .from('user_profiles')
      .select('id, email, role')
      .eq('id', userId)
      .maybeSingle();

    if (!existing) throw notFound('Staff user not found');
    if (existing.role === 'student') {
      throw badRequest('Use the Student Directory to delete student accounts');
    }

    const { error } = await supabaseAdmin.from('user_profiles').delete().eq('id', userId);
    if (error) throw badRequest(error.message);

    await supabaseAdmin.auth.admin.deleteUser(userId).catch(() => {});
    publishRealtimeEvent('staff_changed', { userId });
    await recordAuditLog(req.user, 'STAFF_USER_REVOKED', `user:${existing.email}`);
    return res.status(204).send();
  })
);

// ---------------------------------------------------------------------------
// SETTINGS & AUDIT LOGS
// ---------------------------------------------------------------------------
settingsRouter.get(
  '/settings',
  requireAuth,
  requirePermission('settings:read'),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('platform_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) throw notFound('Platform settings not initialized');
    return sendSuccess(res, mapPlatformSettings(data));
  })
);

settingsRouter.patch(
  '/settings',
  requireAuth,
  requirePermission('settings:write'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      academicCycle: z.string().optional(),
      institutionName: z.string().optional(),
      placementCellEmail: z.string().email().optional(),
      maxOffersPerStudent: z.coerce.number().int().min(1).optional(),
      dreamTierThresholdLpa: z.coerce.number().min(0).optional(),
      superDreamThresholdLpa: z.coerce.number().min(0).optional(),
      autoVerifyCgpaFromErp: z.boolean().optional(),
      allowStudentSelfWithdrawBeforeShortlist: z.boolean().optional(),
      resendSenderDomain: z.string().optional(),
      ragModelName: z.string().optional(),
    });

    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid settings payload');

    const p = parsed.data;
    if (
      p.dreamTierThresholdLpa !== undefined &&
      p.superDreamThresholdLpa !== undefined &&
      p.superDreamThresholdLpa < p.dreamTierThresholdLpa
    ) {
      throw badRequest('Super Dream threshold (LPA) must be greater than or equal to Dream threshold (LPA).');
    }

    const patch: Record<string, unknown> = { updated_by: req.user!.userId };
    if (p.academicCycle !== undefined) patch.academic_cycle = p.academicCycle;
    if (p.institutionName !== undefined) patch.institution_name = p.institutionName;
    if (p.placementCellEmail !== undefined) patch.placement_cell_email = p.placementCellEmail;
    if (p.maxOffersPerStudent !== undefined) patch.max_offers_per_student = p.maxOffersPerStudent;
    if (p.dreamTierThresholdLpa !== undefined) patch.dream_tier_threshold_lpa = p.dreamTierThresholdLpa;
    if (p.superDreamThresholdLpa !== undefined) patch.super_dream_threshold_lpa = p.superDreamThresholdLpa;
    if (p.autoVerifyCgpaFromErp !== undefined) patch.auto_verify_cgpa_from_erp = p.autoVerifyCgpaFromErp;
    if (p.allowStudentSelfWithdrawBeforeShortlist !== undefined) {
      patch.allow_student_self_withdraw = p.allowStudentSelfWithdrawBeforeShortlist;
    }
    if (p.resendSenderDomain !== undefined) patch.resend_sender_domain = p.resendSenderDomain;
    if (p.ragModelName !== undefined) patch.rag_model_name = p.ragModelName;

    const { data, error } = await supabaseAdmin
      .from('platform_settings')
      .update(patch)
      .eq('id', 1)
      .select('*')
      .single();

    if (error || !data) throw badRequest(error?.message || 'Settings update failed');
    publishRealtimeEvent('settings_changed', { key: 'platform_settings' });
    await recordAuditLog(req.user, 'PLATFORM_SETTINGS_UPDATED', 'platform_settings:1');
    return sendSuccess(res, mapPlatformSettings(data));
  })
);

settingsRouter.get(
  '/audit-logs',
  requireAuth,
  requirePermission('settings:read'),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw badRequest(error.message);
    return sendSuccess(
      res,
      (data ?? []).map((row) => ({
        id: row.id,
        actorName: row.actor_name ?? 'System',
        actorRole: row.actor_role,
        action: row.action,
        targetResource: row.target_resource,
        timestamp: row.created_at,
      }))
    );
  })
);

// ---------------------------------------------------------------------------
// RAG PLACEHOLDER (Future Scope per user instructions)
// ---------------------------------------------------------------------------
ragRouter.get(
  '/documents',
  requireAuth,
  requirePermission('rag:query'),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('rag_documents')
      .select('*, user_profiles(full_name)')
      .order('last_indexed_at', { ascending: false });

    if (error) throw badRequest(error.message);
    return sendSuccess(
      res,
      (data ?? []).map((d) => ({
        id: d.id,
        title: d.title,
        sourceType: d.source_type,
        storagePath: d.storage_path,
        chunkCount: Number(d.chunk_count ?? 0),
        status: d.status,
        lastIndexedAt: d.last_indexed_at,
        uploadedBy: d.user_profiles?.full_name ?? 'Admin',
      }))
    );
  })
);

ragRouter.post(
  '/documents',
  requireAuth,
  requirePermission('rag:index'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      title: z.string().min(2),
      sourceType: z.enum(['guideline', 'company_jd', 'placement_policy', 'faq']),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid RAG document payload');

    const { data, error } = await supabaseAdmin
      .from('rag_documents')
      .insert({
        title: parsed.data.title.trim(),
        source_type: parsed.data.sourceType,
        storage_path: `future-scope/${Date.now()}_${parsed.data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        chunk_count: 0,
        status: 'processing',
        uploaded_by: req.user!.userId,
      })
      .select('*')
      .single();

    if (error || !data) throw badRequest(error?.message || 'Failed to register document');
    return sendCreated(res, {
      id: data.id,
      title: data.title,
      sourceType: data.source_type,
      storagePath: data.storage_path,
      chunkCount: data.chunk_count,
      status: data.status,
      lastIndexedAt: data.last_indexed_at,
      uploadedBy: req.user!.fullName,
    });
  })
);

ragRouter.delete(
  '/documents/:id',
  requireAuth,
  requirePermission('rag:index'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { error } = await supabaseAdmin.from('rag_documents').delete().eq('id', String(req.params.id));
    if (error) throw badRequest(error.message);
    return res.status(204).send();
  })
);

ragRouter.post(
  '/query',
  requireAuth,
  requirePermission('rag:query'),
  asyncHandler(async (_req, res) => {
    return sendSuccess(res, {
      id: `rag-msg-${Date.now()}`,
      role: 'assistant',
      content:
        'The ConnectX AI RAG Assistant is scoped for the next release phase. Core placement drives, slot management, student records, and SMTP email automation are active now.',
      citations: [],
      createdAt: new Date().toISOString(),
    });
  })
);
