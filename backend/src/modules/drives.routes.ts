import { Router } from 'express';
import JSZip from 'jszip';
import { z } from 'zod';
import { supabaseAdmin } from '../config/supabase.js';
import { recordAuditLog, requireAuth, requirePermission } from '../middleware/auth.middleware.js';
import { validateUuidParam } from '../middleware/validateUuid.js';
import { evaluateStudentEligibility } from '../services/eligibilityService.js';
import {
  dispatchLifecycleEmail,
  notifyEligibleStudentsOfNewDrive,
} from '../services/notificationService.js';
import {
  getSystemStructureConfig,
  publishRealtimeEvent,
} from '../services/systemSettingsService.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import {
  mapApplication,
  mapCalendarEvent,
  mapPipelineItem,
  mapPlacementDrive,
  mapStudentRecord,
} from '../utils/mappers.js';
import { signResumeMap } from '../utils/pdfUpload.js';
import { hasPermission } from '../utils/permissions.js';
import { asyncHandler, sendCreated, sendSuccess } from '../utils/response.js';
import { readMediaFallbackMap } from './operations.routes.js';

export const drivesRouter = Router();

const StageInputSchema = z.object({
  stageId: z.string().optional(),
  driveId: z.string().optional(),
  stageName: z.string().min(1),
  stageOrder: z.coerce.number().int().min(1),
  stageType: z.string().min(1),
  isActive: z.boolean().default(true),
});

const EligibilitySchema = z.object({
  minCgpa: z.coerce.number().min(0).max(10).default(0),
  maxBacklogs: z.coerce.number().int().min(0).default(0),
  minTenthPercent: z.coerce.number().min(0).max(100).optional(),
  minTwelfthPercent: z.coerce.number().min(0).max(100).optional(),
  allowedBatches: z.array(z.string()).default([]),
  targetDepartment: z.string().optional().default('ALL'),
  autoEnrollEligible: z.boolean().optional().default(false),
  allowAlreadyPlaced: z.boolean().default(false),
});

const CreateDriveSchema = z.object({
  companyId: z.string().uuid(),
  companyName: z.string().optional(),
  title: z.string().min(2),
  roleName: z.string().min(2),
  driveType: z.enum(['full_time', 'internship', 'ppo_internship']),
  ctcDisplay: z.string().min(1),
  ctcNumericLpa: z.coerce.number().min(0),
  stipendDisplay: z.string().optional(),
  location: z.string().min(1),
  workMode: z.enum(['onsite', 'hybrid', 'remote']),
  status: z.enum(['draft', 'open', 'ongoing', 'closed', 'cancelled']).default('draft'),
  applicationDeadline: z.string().min(4),
  driveDate: z.string().min(4),
  eligibility: EligibilitySchema,
  recruitmentStages: z.array(StageInputSchema).min(1),
  description: z.string().default(''),
});

const UpdateDriveSchema = CreateDriveSchema.partial().extend({
  eligibility: EligibilitySchema.partial().optional(),
});

const DEFAULT_STAGES = [
  { stageName: 'Resume Shortlisting', stageOrder: 1, stageType: 'resume_shortlisting', isActive: true },
  { stageName: 'Online Assessment', stageOrder: 2, stageType: 'online_assessment', isActive: true },
  { stageName: 'Technical Interview', stageOrder: 3, stageType: 'technical_interview', isActive: true },
  { stageName: 'HR Interview', stageOrder: 4, stageType: 'hr_interview', isActive: true },
  { stageName: 'Offer Released', stageOrder: 5, stageType: 'offer_released', isActive: true },
];

async function hydrateDrive(driveId: string) {
  const { data: drive, error } = await supabaseAdmin
    .from('placement_drives')
    .select('*, companies(*), user_profiles(full_name)')
    .eq('id', driveId)
    .maybeSingle();

  if (error || !drive) return null;

  const [{ data: stages }, { data: stats }, companyFallback] = await Promise.all([
    supabaseAdmin.from('recruitment_stages').select('*').eq('drive_id', driveId).order('stage_order'),
    supabaseAdmin.from('drive_summary_stats').select('*').eq('drive_id', driveId).maybeSingle(),
    readMediaFallbackMap('media_fallback_companies'),
  ]);

  return mapPlacementDrive(
    drive,
    drive.companies?.name ?? '',
    stages ?? [],
    stats,
    drive.user_profiles?.full_name ?? 'Placement Cell',
    drive.companies?.logo_url ?? companyFallback[drive.company_id]?.imageUrl ?? undefined
  );
}

drivesRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    let query = supabaseAdmin
      .from('placement_drives')
      .select('*, companies(*), user_profiles(full_name)')
      .order('created_at', { ascending: false });

    if (req.user!.role === 'student') {
      query = query.in('status', ['open', 'ongoing', 'closed']);
    }

    const [{ data: drives, error }, { data: allStages }, { data: statsRows }, companyFallback] = await Promise.all([
      query,
      supabaseAdmin.from('recruitment_stages').select('*').order('stage_order'),
      supabaseAdmin.from('drive_summary_stats').select('*'),
      readMediaFallbackMap('media_fallback_companies'),
    ]);

    if (error) throw badRequest(error.message);

    const stagesByDrive = new Map<string, Record<string, any>[]>();
    for (const st of allStages ?? []) {
      const list = stagesByDrive.get(st.drive_id) ?? [];
      list.push(st);
      stagesByDrive.set(st.drive_id, list);
    }

    const statsByDrive = new Map<string, any>();
    for (const s of statsRows ?? []) {
      statsByDrive.set(s.drive_id, s);
    }

    const mapped = (drives ?? []).map((d) =>
      mapPlacementDrive(
        d,
        d.companies?.name ?? '',
        stagesByDrive.get(d.id) ?? [],
        statsByDrive.get(d.id),
        d.user_profiles?.full_name ?? 'Placement Cell',
        d.companies?.logo_url ?? companyFallback[d.company_id]?.imageUrl ?? undefined
      )
    );

    return sendSuccess(res, mapped);
  })
);

drivesRouter.get(
  '/:id',
  requireAuth,
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const drive = await hydrateDrive(String(req.params.id));
    if (!drive) throw notFound('Placement drive slot not found');

    if (req.user!.role === 'student' && !['open', 'ongoing', 'closed'].includes(drive.status)) {
      throw forbidden('This placement drive is not published yet', 'DRIVE_NOT_PUBLISHED');
    }

    return sendSuccess(res, drive);
  })
);

drivesRouter.post(
  '/',
  requireAuth,
  requirePermission('drives:write'),
  asyncHandler(async (req, res) => {
    const parsed = CreateDriveSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid drive slot payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const d = parsed.data;
    if (d.status !== 'draft' && !hasPermission(req.user!.role, 'drives:publish')) {
      throw forbidden('Missing permission: drives:publish', 'FORBIDDEN');
    }

    const { data: company } = await supabaseAdmin
      .from('companies')
      .select('id, name')
      .eq('id', d.companyId)
      .maybeSingle();

    if (!company) throw notFound('Company not found');

    const resolvedBatches = d.eligibility.allowedBatches;

    const drivePayload: Record<string, unknown> = {
      company_id: d.companyId,
      title: d.title.trim(),
      role_name: d.roleName.trim(),
      drive_type: d.driveType,
      ctc_display: d.ctcDisplay,
      ctc_numeric_lpa: d.ctcNumericLpa,
      stipend_display: d.stipendDisplay ?? null,
      location: d.location,
      work_mode: d.workMode,
      status: d.status,
      application_deadline: d.applicationDeadline,
      drive_date: d.driveDate,
      min_cgpa: d.eligibility.minCgpa,
      max_backlogs: d.eligibility.maxBacklogs,
      min_tenth_percent: d.eligibility.minTenthPercent ?? null,
      min_twelfth_percent: d.eligibility.minTwelfthPercent ?? null,
      allowed_batches: resolvedBatches,
      target_department: d.eligibility.targetDepartment ?? 'ALL',
      auto_enroll_eligible: Boolean(d.eligibility.autoEnrollEligible),
      allow_already_placed: d.eligibility.allowAlreadyPlaced,
      description: d.description,
      created_by: req.user!.userId,
    };

    let { data: created, error } = await supabaseAdmin
      .from('placement_drives')
      .insert(drivePayload)
      .select('*')
      .single();

    if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
      const { target_department: _td, auto_enroll_eligible: _ae, ...legacyPayload } = drivePayload;
      ({ data: created, error } = await supabaseAdmin
        .from('placement_drives')
        .insert(legacyPayload)
        .select('*')
        .single());
    }

    if (error || !created) throw badRequest(error?.message || 'Failed to create drive slot');

    const stagesToInsert = (d.recruitmentStages.length > 0 ? d.recruitmentStages : DEFAULT_STAGES).map(
      (s, idx) => ({
        drive_id: created.id,
        stage_name: s.stageName.trim(),
        stage_order: idx + 1,
        stage_type: s.stageType,
        is_active: s.isActive ?? true,
      })
    );

    const { error: stageErr } = await supabaseAdmin.from('recruitment_stages').insert(stagesToInsert);
    if (stageErr) {
      await supabaseAdmin.from('placement_drives').delete().eq('id', created.id);
      throw badRequest(`Failed to create recruitment rounds: ${stageErr.message}`);
    }

    if (d.eligibility.autoEnrollEligible && ['open', 'ongoing'].includes(d.status)) {
      await enrollMatchingEligibleStudents(created.id, {
        actorId: req.user!.userId,
        sendNotification: true,
      });
    } else if (d.status === 'open') {
      void notifyEligibleStudentsOfNewDrive(created.id).catch((err) => {
        console.warn('[Drives] Background new-drive notification failed:', err);
      });
    }

    publishRealtimeEvent('drives_changed', { driveId: created.id });
    await recordAuditLog(req.user, 'DRIVE_SLOT_CREATED', `drive:${created.title}`);
    const hydrated = await hydrateDrive(created.id);
    return sendCreated(res, hydrated, 'Company slot created');
  })
);

drivesRouter.patch(
  '/:id',
  requireAuth,
  requirePermission('drives:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const parsed = UpdateDriveSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid drive update payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const driveId = String(req.params.id);
    const p = parsed.data;
    if (p.status !== undefined && p.status !== 'draft' && !hasPermission(req.user!.role, 'drives:publish')) {
      throw forbidden('Missing permission: drives:publish', 'FORBIDDEN');
    }

    const { data: beforeDrive } = await supabaseAdmin
      .from('placement_drives')
      .select('id, title, status, auto_enroll_eligible')
      .eq('id', driveId)
      .maybeSingle();

    if (!beforeDrive) throw notFound('Placement drive slot not found');

    const patch: Record<string, unknown> = {};
    if (p.companyId !== undefined) patch.company_id = p.companyId;
    if (p.title !== undefined) patch.title = p.title.trim();
    if (p.roleName !== undefined) patch.role_name = p.roleName.trim();
    if (p.driveType !== undefined) patch.drive_type = p.driveType;
    if (p.ctcDisplay !== undefined) patch.ctc_display = p.ctcDisplay;
    if (p.ctcNumericLpa !== undefined) patch.ctc_numeric_lpa = p.ctcNumericLpa;
    if (p.stipendDisplay !== undefined) patch.stipend_display = p.stipendDisplay;
    if (p.location !== undefined) patch.location = p.location;
    if (p.workMode !== undefined) patch.work_mode = p.workMode;
    if (p.status !== undefined) patch.status = p.status;
    if (p.applicationDeadline !== undefined) patch.application_deadline = p.applicationDeadline;
    if (p.driveDate !== undefined) patch.drive_date = p.driveDate;
    if (p.description !== undefined) patch.description = p.description;
    if (p.eligibility) {
      if (p.eligibility.minCgpa !== undefined) patch.min_cgpa = p.eligibility.minCgpa;
      if (p.eligibility.maxBacklogs !== undefined) patch.max_backlogs = p.eligibility.maxBacklogs;
      if (p.eligibility.minTenthPercent !== undefined) {
        patch.min_tenth_percent = p.eligibility.minTenthPercent ?? null;
      }
      if (p.eligibility.minTwelfthPercent !== undefined) {
        patch.min_twelfth_percent = p.eligibility.minTwelfthPercent ?? null;
      }
      if (p.eligibility.allowedBatches !== undefined) {
        patch.allowed_batches = p.eligibility.allowedBatches;
      }
      if (p.eligibility.targetDepartment !== undefined) {
        patch.target_department = p.eligibility.targetDepartment;
      }
      if (p.eligibility.autoEnrollEligible !== undefined) {
        patch.auto_enroll_eligible = p.eligibility.autoEnrollEligible;
      }
      if (p.eligibility.allowAlreadyPlaced !== undefined) {
        patch.allow_already_placed = p.eligibility.allowAlreadyPlaced;
      }
    }

    let driveTitle = beforeDrive.title;
    if (Object.keys(patch).length > 0) {
      let { data, error } = await supabaseAdmin
        .from('placement_drives')
        .update(patch)
        .eq('id', driveId)
        .select('id, title')
        .maybeSingle();
      if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
        const { target_department: _td, auto_enroll_eligible: _ae, ...legacyPatch } = patch;
        if (Object.keys(legacyPatch).length > 0) {
          ({ data, error } = await supabaseAdmin
            .from('placement_drives')
            .update(legacyPatch)
            .eq('id', driveId)
            .select('id, title')
            .maybeSingle());
        } else {
          error = null;
        }
      }
      if (error) throw badRequest(error.message);
      if (data) driveTitle = data.title;
    }

    if (p.recruitmentStages && p.recruitmentStages.length > 0) {
      await syncDriveStages(driveId, p.recruitmentStages);
    }

    const effectiveAutoEnroll = p.eligibility?.autoEnrollEligible ?? Boolean(beforeDrive.auto_enroll_eligible);
    if (p.status === 'open' && beforeDrive.status !== 'open') {
      if (effectiveAutoEnroll) {
        await enrollMatchingEligibleStudents(driveId, {
          actorId: req.user!.userId,
          sendNotification: true,
        });
      } else {
        void notifyEligibleStudentsOfNewDrive(driveId).catch((err) => {
          console.warn('[Drives] Background new-drive notification failed:', err);
        });
      }
    }

    publishRealtimeEvent('drives_changed', { driveId });
    await recordAuditLog(req.user, 'DRIVE_SLOT_UPDATED', `drive:${driveTitle}`);
    const hydrated = await hydrateDrive(driveId);
    return sendSuccess(res, hydrated, 'Company slot updated');
  })
);

async function syncDriveStages(
  driveId: string,
  incoming: Array<{ stageId?: string; stageName: string; stageOrder: number; stageType: string; isActive: boolean }>
) {
  const rpcRes = await supabaseAdmin.rpc('sync_drive_stages', {
    p_drive_id: driveId,
    p_stages: incoming,
  });
  if (!rpcRes.error) {
    return;
  }

  const { data: existingStages, error: fetchErr } = await supabaseAdmin
    .from('recruitment_stages')
    .select('*')
    .eq('drive_id', driveId);

  if (fetchErr) throw badRequest(fetchErr.message);

  const existingIds = new Set((existingStages ?? []).map((s) => s.stage_id));
  const incomingIds = new Set(
    incoming.map((s) => s.stageId).filter((id): id is string => Boolean(id && existingIds.has(id)))
  );

  // Shift stage_order temporarily to avoid unique constraint collisions during reorder
  for (const st of existingStages ?? []) {
    const { error } = await supabaseAdmin
      .from('recruitment_stages')
      .update({ stage_order: st.stage_order + 1000 })
      .eq('stage_id', st.stage_id);
    if (error) throw badRequest(error.message);
  }

  for (let i = 0; i < incoming.length; i++) {
    const s = incoming[i];
    if (s.stageId && existingIds.has(s.stageId)) {
      const { error } = await supabaseAdmin
        .from('recruitment_stages')
        .update({
          stage_name: s.stageName.trim(),
          stage_order: i + 1,
          stage_type: s.stageType,
          is_active: s.isActive,
        })
        .eq('stage_id', s.stageId);
      if (error) throw badRequest(error.message);
    } else {
      const { error } = await supabaseAdmin.from('recruitment_stages').insert({
        drive_id: driveId,
        stage_name: s.stageName.trim(),
        stage_order: i + 1,
        stage_type: s.stageType,
        is_active: s.isActive,
      });
      if (error) throw badRequest(error.message);
    }
  }

  // Soft-deactivate removed stages when any history or pipeline references them, preserving audit trail
  const toRemove = (existingStages ?? []).filter((s) => !incomingIds.has(s.stage_id));
  for (let idx = 0; idx < toRemove.length; idx++) {
    const oldStage = toRemove[idx];
    const [{ count: pipeCount }, { count: histCount }] = await Promise.all([
      supabaseAdmin
        .from('recruitment_pipeline')
        .select('*', { count: 'exact', head: true })
        .eq('current_stage_id', oldStage.stage_id),
      supabaseAdmin
        .from('candidate_stage_history')
        .select('*', { count: 'exact', head: true })
        .eq('stage_id', oldStage.stage_id),
    ]);

    if ((pipeCount ?? 0) === 0 && (histCount ?? 0) === 0) {
      await supabaseAdmin.from('recruitment_stages').delete().eq('stage_id', oldStage.stage_id);
    } else {
      await supabaseAdmin
        .from('recruitment_stages')
        .update({ is_active: false, stage_order: 900 + idx })
        .eq('stage_id', oldStage.stage_id);
    }
  }
}

drivesRouter.put(
  '/:id/stages',
  requireAuth,
  requirePermission('drives:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({ recruitmentStages: z.array(StageInputSchema).min(1) });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid recruitmentStages payload');

    const driveId = String(req.params.id);
    const { data: drive } = await supabaseAdmin
      .from('placement_drives')
      .select('id, title')
      .eq('id', driveId)
      .maybeSingle();

    if (!drive) throw notFound('Placement drive slot not found');

    await syncDriveStages(driveId, parsed.data.recruitmentStages);
    await recordAuditLog(req.user, 'DRIVE_STAGES_UPDATED', `drive:${drive.title}`);

    const hydrated = await hydrateDrive(driveId);
    return sendSuccess(res, hydrated, 'Recruitment rounds updated');
  })
);

drivesRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('drives:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const driveId = String(req.params.id);
    const { data: existing } = await supabaseAdmin
      .from('placement_drives')
      .select('id, title')
      .eq('id', driveId)
      .maybeSingle();

    if (!existing) throw notFound('Placement drive slot not found');

    await supabaseAdmin.from('applications').delete().eq('drive_id', driveId);
    const { error } = await supabaseAdmin.from('placement_drives').delete().eq('id', driveId);
    if (error) throw badRequest(error.message);

    publishRealtimeEvent('drives_changed', { driveId, action: 'deleted' });
    await recordAuditLog(req.user, 'DRIVE_SLOT_DELETED', `drive:${existing.title}`);
    return res.status(204).send();
  })
);

drivesRouter.post(
  '/:id/check-eligibility',
  requireAuth,
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const driveId = String(req.params.id);
    const { data: drive, error } = await supabaseAdmin
      .from('placement_drives')
      .select('*')
      .eq('id', driveId)
      .maybeSingle();

    if (error || !drive) throw notFound('Placement drive slot not found');
    if (req.user!.role === 'student' && !['open', 'ongoing', 'closed'].includes(drive.status)) {
      throw notFound('Placement drive slot not found');
    }

    let candidate: any = null;
    if (req.user!.role === 'student') {
      const { data: student } = await supabaseAdmin
        .from('students')
        .select('*')
        .eq('user_id', req.user!.userId)
        .maybeSingle();
      candidate = student;
    } else if (req.body?.studentId) {
      const { data: student } = await supabaseAdmin
        .from('students')
        .select('*')
        .eq('id', req.body.studentId)
        .maybeSingle();
      candidate = student;
    }

    if (!candidate && req.body) {
      const structure = await getSystemStructureConfig();
      candidate = {
        batch: String(req.body.batch ?? structure.batches[0] ?? '1st Year'),
        department: req.body.department ? String(req.body.department) : undefined,
        cgpa: Number(req.body.cgpa ?? 0),
        active_backlogs: Number(req.body.activeBacklogs ?? 0),
        tenth_percent: req.body.tenthPercent !== undefined ? Number(req.body.tenthPercent) : undefined,
        twelfth_percent: req.body.twelfthPercent !== undefined ? Number(req.body.twelfthPercent) : undefined,
        placement_status: String(req.body.placementStatus ?? 'unplaced'),
      };
    }

    if (!candidate) throw badRequest('Student criteria or student profile required');

    const result = evaluateStudentEligibility(candidate, drive);
    return sendSuccess(res, result);
  })
);

drivesRouter.get(
  '/:id/eligible-students',
  requireAuth,
  requirePermission('drives:read'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const driveId = String(req.params.id);
    const { data: drive, error } = await supabaseAdmin
      .from('placement_drives')
      .select('*')
      .eq('id', driveId)
      .maybeSingle();

    if (error || !drive) throw notFound('Company slot not found');

    const [{ data: students }, { data: applications }] = await Promise.all([
      supabaseAdmin
        .from('students')
        .select('*, user_profiles!students_user_id_fkey(*)')
        .order('cgpa', { ascending: false }),
      supabaseAdmin.from('applications').select('*').eq('drive_id', drive.id),
    ]);

    const appIds = (applications ?? []).map((a) => a.id);
    const { data: pipelineRows } =
      appIds.length > 0
        ? await supabaseAdmin
            .from('recruitment_pipeline')
            .select('id, application_id, current_stage_id, stage_status, overall_status, recruitment_stages(stage_name)')
            .in('application_id', appIds)
        : { data: [] as any[] };

    const signedMap = await signResumeMap([
      ...(students ?? []).map((s) => s.resume_storage_path),
      ...(applications ?? []).map((a) => a.resume_version_url),
    ]);

    const appByStudent = new Map<string, any>();
    for (const a of applications ?? []) appByStudent.set(a.student_id, a);

    const pipeByApp = new Map<string, any>();
    for (const p of pipelineRows ?? []) pipeByApp.set(p.application_id, p);

    const evaluated = (students ?? []).map((s) => {
      const check = evaluateStudentEligibility(s, drive);
      const app = appByStudent.get(s.id);
      const pipe = app ? pipeByApp.get(app.id) : null;
      const defaultSigned = s.resume_storage_path
        ? signedMap.get(s.resume_storage_path) ?? s.resume_storage_path
        : null;
      const slotRawPath = app?.resume_version_url ?? s.resume_storage_path;
      const slotSigned = slotRawPath ? signedMap.get(slotRawPath) ?? slotRawPath : null;

      return {
        student: mapStudentRecord(s, s.user_profiles, 0, defaultSigned),
        eligible: check.eligible,
        failReasons: check.reasons,
        applicationId: app?.id ?? null,
        applicationStatus: app?.status ?? null,
        resumeVersionUrl: slotSigned,
        resumeSource: app?.resume_source ?? 'default_profile',
        inPipeline: Boolean(pipe),
        pipelineId: pipe?.id ?? null,
        currentStageName: pipe?.recruitment_stages?.stage_name ?? app?.current_round ?? null,
        stageStatus: pipe?.stage_status ?? null,
        overallStatus: pipe?.overall_status ?? null,
      };
    });

    return sendSuccess(res, evaluated);
  })
);

async function enrollMatchingEligibleStudents(
  driveId: string,
  options: {
    studentIds?: string[];
    stageId?: string;
    actorId: string;
    sendNotification: boolean;
  }
): Promise<string[]> {
  const { data: drive } = await supabaseAdmin
    .from('placement_drives')
    .select('*, companies(*)')
    .eq('id', driveId)
    .maybeSingle();

  if (!drive) throw notFound('Company slot not found');

  const { data: stages } = await supabaseAdmin
    .from('recruitment_stages')
    .select('*')
    .eq('drive_id', drive.id)
    .eq('is_active', true)
    .order('stage_order');

  if (!stages || stages.length === 0) {
    throw badRequest('Configure at least one active recruitment round for this slot first');
  }

  const targetStage = options.stageId
    ? stages.find((s) => s.stage_id === options.stageId) ?? stages[0]
    : stages[0];

  let stuQuery = supabaseAdmin
    .from('students')
    .select('*, user_profiles!students_user_id_fkey(*)');
  if (options.studentIds && options.studentIds.length > 0) {
    stuQuery = stuQuery.in('id', options.studentIds);
  }
  const { data: students } = await stuQuery;

  const enrolledPipelineIds: string[] = [];

  for (const s of students ?? []) {
    const check = evaluateStudentEligibility(s, drive);
    if (!options.studentIds && !check.eligible) {
      continue;
    }

    let { data: app } = await supabaseAdmin
      .from('applications')
      .select('*')
      .eq('drive_id', drive.id)
      .eq('student_id', s.id)
      .maybeSingle();

    if (!app) {
      const { data: createdApp, error: appErr } = await supabaseAdmin
        .from('applications')
        .insert({
          drive_id: drive.id,
          student_id: s.id,
          status: 'shortlisted',
          current_round: targetStage.stage_name,
          eligibility_passed: check.eligible,
          eligibility_fail_reason: check.reasons.join('; ') || null,
          resume_version_url: s.resume_storage_path ?? null,
          resume_source: 'default_profile',
        })
        .select('*')
        .single();
      if (appErr || !createdApp) continue;
      app = createdApp;
    } else {
      await supabaseAdmin
        .from('applications')
        .update({
          status: 'shortlisted',
          current_round: targetStage.stage_name,
          ...(app.resume_version_url
            ? {}
            : { resume_version_url: s.resume_storage_path ?? null, resume_source: 'default_profile' }),
        })
        .eq('id', app.id);
    }

    const { data: existingPipe } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('id')
      .eq('application_id', app.id)
      .maybeSingle();

    if (!existingPipe) {
      const { data: createdPipe } = await supabaseAdmin
        .from('recruitment_pipeline')
        .insert({
          application_id: app.id,
          current_stage_id: targetStage.stage_id,
          stage_status: 'scheduled',
          overall_status: 'active',
          updated_by: options.actorId,
        })
        .select('id')
        .single();

      if (createdPipe) {
        enrolledPipelineIds.push(createdPipe.id);
        await supabaseAdmin.from('candidate_stage_history').insert({
          application_id: app.id,
          stage_id: targetStage.stage_id,
          stage_name: targetStage.stage_name,
          status: 'scheduled',
          feedback: 'Enrolled into company slot',
          updated_by: options.actorId,
        });
      }
    }

    if (options.sendNotification && s.user_profiles?.email) {
      void dispatchLifecycleEmail({
        triggerEvent: 'shortlisted',
        recipientEmail: s.user_profiles.email,
        recipientName: s.user_profiles.full_name,
        companyName: drive.companies?.name ?? '',
        driveTitle: drive.title,
        roundName: targetStage.stage_name,
        driveId: drive.id,
        applicationId: app.id,
        studentId: s.id,
        variables: {
          student_name: s.user_profiles.full_name,
          roll_number: s.roll_number,
          company_name: drive.companies?.name ?? '',
          drive_title: drive.title,
          round_name: targetStage.stage_name,
        },
      }).catch((err) => {
        console.warn('[Drives] Background enroll email failed:', err);
      });
    }
  }

  return enrolledPipelineIds;
}

drivesRouter.post(
  '/:id/enroll-students',
  requireAuth,
  requirePermission('recruitment:advance'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      studentIds: z.array(z.string().uuid()).optional(),
      enrollAllEligible: z.boolean().optional().default(false),
      stageId: z.string().uuid().optional(),
      sendNotification: z.boolean().default(true),
    });

    const parsed = Schema.safeParse(req.body);
    if (
      !parsed.success ||
      (!parsed.data.enrollAllEligible && (!parsed.data.studentIds || parsed.data.studentIds.length === 0))
    ) {
      throw badRequest('Provide studentIds array or set enrollAllEligible=true');
    }

    const driveId = String(req.params.id);
    const enrolledPipelineIds = await enrollMatchingEligibleStudents(driveId, {
      studentIds: parsed.data.enrollAllEligible ? undefined : parsed.data.studentIds,
      stageId: parsed.data.stageId,
      actorId: req.user!.userId,
      sendNotification: parsed.data.sendNotification,
    });

    publishRealtimeEvent('drives_changed', { driveId });
    await recordAuditLog(req.user, 'SLOT_STUDENTS_ENROLLED', `drive:${driveId}`, {
      count: enrolledPipelineIds.length,
      enrollAllEligible: parsed.data.enrollAllEligible,
    });

    return sendSuccess(res, { enrolledCount: enrolledPipelineIds.length, pipelineIds: enrolledPipelineIds });
  })
);

drivesRouter.get(
  '/:id/workspace',
  requireAuth,
  requirePermission('drives:read'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const driveId = String(req.params.id);
    const drive = await hydrateDrive(driveId);
    if (!drive) throw notFound('Company slot not found');

    const { data: driveRaw } = await supabaseAdmin
      .from('placement_drives')
      .select('*')
      .eq('id', driveId)
      .single();

    const [{ data: students }, { data: applications }, { data: events }] = await Promise.all([
      supabaseAdmin
        .from('students')
        .select('*, user_profiles!students_user_id_fkey(*)')
        .order('cgpa', { ascending: false }),
      supabaseAdmin
        .from('applications')
        .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))')
        .eq('drive_id', drive.id)
        .order('applied_at', { ascending: false }),
      supabaseAdmin
        .from('calendar_events')
        .select('*, placement_drives(id, company_id, companies(*))')
        .eq('drive_id', drive.id)
        .order('event_date', { ascending: true }),
    ]);

    const appIds = (applications ?? []).map((a) => a.id);
    const [{ data: pipelineRows }, { data: historyRows }] =
      appIds.length > 0
        ? await Promise.all([
            supabaseAdmin
              .from('recruitment_pipeline')
              .select('*, recruitment_stages(*), applications(*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*)))')
              .in('application_id', appIds)
              .order('updated_at', { ascending: false }),
            supabaseAdmin
              .from('candidate_stage_history')
              .select('*')
              .in('application_id', appIds),
          ])
        : [{ data: [] as any[] }, { data: [] as any[] }];

    const signedMap = await signResumeMap([
      ...(students ?? []).map((s) => s.resume_storage_path),
      ...(applications ?? []).map((a) => a.resume_version_url),
    ]);

    const historyByApp = new Map<string, any[]>();
    for (const h of historyRows ?? []) {
      const arr = historyByApp.get(h.application_id) ?? [];
      arr.push(h);
      historyByApp.set(h.application_id, arr);
    }

    const appByStudent = new Map<string, any>();
    for (const a of applications ?? []) appByStudent.set(a.student_id, a);

    const pipeByApp = new Map<string, any>();
    for (const p of pipelineRows ?? []) pipeByApp.set(p.application_id, p);

    const eligibleStudents = (students ?? []).map((s) => {
      const check = evaluateStudentEligibility(s, driveRaw);
      const app = appByStudent.get(s.id);
      const pipe = app ? pipeByApp.get(app.id) : null;
      const defaultSigned = s.resume_storage_path
        ? signedMap.get(s.resume_storage_path) ?? s.resume_storage_path
        : null;
      const slotRawPath = app?.resume_version_url ?? s.resume_storage_path;
      const slotSigned = slotRawPath ? signedMap.get(slotRawPath) ?? slotRawPath : null;

      return {
        student: mapStudentRecord(s, s.user_profiles, 0, defaultSigned),
        eligible: check.eligible,
        failReasons: check.reasons,
        applicationId: app?.id ?? null,
        applicationStatus: app?.status ?? null,
        resumeVersionUrl: slotSigned,
        resumeSource: app?.resume_source ?? 'default_profile',
        inPipeline: Boolean(pipe),
        pipelineId: pipe?.id ?? null,
        currentStageName: pipe?.recruitment_stages?.stage_name ?? app?.current_round ?? null,
        stageStatus: pipe?.stage_status ?? null,
        overallStatus: pipe?.overall_status ?? null,
      };
    });

    const mappedApplications = (applications ?? []).map((a) => {
      const rawPath = a.resume_version_url ?? a.students?.resume_storage_path;
      const signed = rawPath ? signedMap.get(rawPath) ?? rawPath : null;
      return mapApplication(a, signed, drive.companyLogoUrl);
    });

    return sendSuccess(res, {
      drive,
      eligibleStudents,
      applications: mappedApplications,
      pipeline: (pipelineRows ?? []).map((p) =>
        mapPipelineItem(p, historyByApp.get(p.application_id) ?? [], drive.companyLogoUrl)
      ),
      events: (events ?? []).map((e) => mapCalendarEvent(e, drive.companyName)),
    });
  })
);

function sanitizeZipPart(raw: string, fallback = 'student'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

drivesRouter.get(
  '/:id/resumes-zip',
  requireAuth,
  requirePermission('applications:read'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const driveId = String(req.params.id);
    const { data: driveRow, error: driveErr } = await supabaseAdmin
      .from('placement_drives')
      .select('id, title, role_name, companies(name)')
      .eq('id', driveId)
      .maybeSingle();

    if (driveErr || !driveRow) {
      throw notFound('Placement drive slot not found');
    }

    const { data: apps, error: appsErr } = await supabaseAdmin
      .from('applications')
      .select(
        'id, student_id, status, resume_version_url, students(id, roll_number, resume_storage_path, user_profiles!students_user_id_fkey(full_name))'
      )
      .eq('drive_id', driveId)
      .neq('status', 'withdrawn');

    if (appsErr) throw badRequest(appsErr.message);

    const zip = new JSZip();
    const usedNames = new Map<string, number>();
    let addedCount = 0;

    for (const app of apps ?? []) {
      const stu: any = Array.isArray((app as any).students)
        ? (app as any).students[0]
        : (app as any).students;
      const profile: any = stu?.user_profiles;
      const rawPath = (app as any).resume_version_url || stu?.resume_storage_path;
      if (!rawPath || typeof rawPath !== 'string') continue;

      let fileBuffer: Buffer | null = null;
      if (/^https?:\/\//i.test(rawPath)) {
        try {
          const resp = await fetch(rawPath);
          if (resp.ok) {
            fileBuffer = Buffer.from(await resp.arrayBuffer());
          }
        } catch {
          fileBuffer = null;
        }
      } else {
        const { data: blob, error: dlErr } = await supabaseAdmin.storage
          .from('student-resumes')
          .download(rawPath);
        if (!dlErr && blob) {
          fileBuffer = Buffer.from(await blob.arrayBuffer());
        }
      }

      if (!fileBuffer || fileBuffer.length === 0) continue;

      const rollPart = sanitizeZipPart(String(stu?.roll_number ?? ''), 'STUDENT');
      const namePart = sanitizeZipPart(String(profile?.full_name ?? ''), 'Candidate');
      const baseName = `${rollPart}_${namePart}`;
      const seenCount = usedNames.get(baseName) ?? 0;
      usedNames.set(baseName, seenCount + 1);
      const finalFileName = seenCount === 0 ? `${baseName}.pdf` : `${baseName}_${seenCount + 1}.pdf`;

      zip.file(finalFileName, fileBuffer);
      addedCount += 1;
    }

    if (addedCount === 0) {
      throw badRequest(
        'No uploaded PDF resumes were found for applicants in this placement slot yet.',
        'NO_RESUMES_FOUND'
      );
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const compObj: any = Array.isArray((driveRow as any).companies)
      ? (driveRow as any).companies[0]
      : (driveRow as any).companies;
    const zipBaseName = sanitizeZipPart(
      `${compObj?.name ?? 'Company'}_${(driveRow as any).title ?? 'Slot'}_resumes`,
      'slot_resumes'
    );

    await recordAuditLog(req.user, 'DRIVE_RESUMES_ZIP_DOWNLOADED', `drive:${driveId}`, {
      driveTitle: (driveRow as any).title,
      resumesCount: addedCount,
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipBaseName}.zip"`);
    return res.send(zipBuffer);
  })
);
