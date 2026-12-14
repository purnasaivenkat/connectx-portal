import { Router } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../config/supabase.js';
import { recordAuditLog, requireAuth, requirePermission } from '../middleware/auth.middleware.js';
import { validateUuidParam } from '../middleware/validateUuid.js';
import { dispatchLifecycleEmail, mapStageStatusToTrigger } from '../services/notificationService.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { mapPipelineItem, mapStageHistory } from '../utils/mappers.js';
import { hasPermission } from '../utils/permissions.js';
import { asyncHandler, sendCreated, sendSuccess } from '../utils/response.js';
import { readMediaFallbackMap } from './operations.routes.js';

export const recruitmentRouter = Router();

const ScoreSchema = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null || (typeof val === 'string' && val.trim() === '')) return null;
    if (typeof val === 'boolean') return Number.NaN;
    return val;
  },
  z
    .union([
      z.null(),
      z.coerce
        .number()
        .min(0, 'Score must be at least 0')
        .max(100, 'Score cannot exceed 100')
        .transform((n) => Math.round(n)),
    ])
    .optional()
);

const AddCandidateSchema = z.object({
  applicationId: z.string().uuid().optional(),
  driveId: z.string().uuid(),
  studentId: z.string().uuid().optional(),
  studentRollNumber: z.string().optional(),
  currentStageId: z.string().uuid(),
  currentStageName: z.string().optional(),
  stageStatus: z
    .enum([
      'pending',
      'scheduled',
      'in_progress',
      'passed',
      'failed',
      'on_hold',
      'selected',
      'rejected',
      'offer_released',
      'offer_accepted',
      'offer_declined',
    ])
    .default('scheduled'),
  score: ScoreSchema,
  interviewerNotes: z.string().optional(),
});

const AdvanceStageSchema = z.object({
  targetStageId: z.string().uuid(),
  targetStageName: z.string().optional(),
  stageStatus: z.enum([
    'pending',
    'scheduled',
    'in_progress',
    'passed',
    'failed',
    'on_hold',
    'selected',
    'rejected',
    'offer_released',
    'offer_accepted',
    'offer_declined',
  ]),
  score: ScoreSchema,
  interviewerNotes: z.string().optional(),
  offerCtcLpa: z.coerce.number().min(0).optional(),
});

function deriveOverallStatus(stageStatus: string): string {
  switch (stageStatus) {
    case 'failed':
    case 'rejected':
      return 'rejected';
    case 'on_hold':
      return 'on_hold';
    case 'selected':
      return 'selected';
    case 'offer_released':
      return 'offer_released';
    case 'offer_accepted':
      return 'offer_accepted';
    case 'offer_declined':
      return 'offer_declined';
    default:
      return 'active';
  }
}

async function hydratePipelineRows(rows: Record<string, any>[]) {
  if (rows.length === 0) return [];
  const appIds = rows.map((r) => r.application_id);
  const [{ data: histories }, companyFallback] = await Promise.all([
    supabaseAdmin
      .from('candidate_stage_history')
      .select('*')
      .in('application_id', appIds),
    readMediaFallbackMap('media_fallback_companies'),
  ]);

  const histByApp = new Map<string, any[]>();
  for (const h of histories ?? []) {
    const arr = histByApp.get(h.application_id) ?? [];
    arr.push(h);
    histByApp.set(h.application_id, arr);
  }
  return rows.map((r) => {
    const cid = r.applications?.placement_drives?.company_id;
    return mapPipelineItem(r, histByApp.get(r.application_id) ?? [], cid ? companyFallback[cid]?.imageUrl : null);
  });
}

async function recalculateStudentPlacementStatus(studentId: string) {
  const [{ data: stu }, { data: settings }, { data: offerRows }] = await Promise.all([
    supabaseAdmin.from('students').select('placement_status').eq('id', studentId).maybeSingle(),
    supabaseAdmin.from('platform_settings').select('dream_tier_threshold_lpa').eq('id', 1).maybeSingle(),
    supabaseAdmin
      .from('recruitment_pipeline')
      .select(
        'overall_status, offer_ctc_lpa, applications!inner(student_id, placement_drives(drive_type, ctc_numeric_lpa, companies(name)))'
      )
      .eq('applications.student_id', studentId)
      .in('overall_status', ['selected', 'offer_accepted']),
  ]);

  const fullTimeOffers = (offerRows ?? []).filter((r: any) => {
    const app = Array.isArray(r.applications) ? r.applications[0] : r.applications;
    const drive = Array.isArray(app?.placement_drives) ? app.placement_drives[0] : app?.placement_drives;
    return drive?.drive_type !== 'internship';
  });

  if (fullTimeOffers.length === 0) {
    const fallbackStatus = stu?.placement_status === 'opted_out' ? 'opted_out' : 'unplaced';
    const { error: resetErr } = await supabaseAdmin
      .from('students')
      .update({
        placement_status: fallbackStatus,
        placed_company_name: null,
        placed_package_lpa: null,
      })
      .eq('id', studentId);
    if (resetErr) console.warn('[Recruitment] Failed to reset student placement status:', resetErr.message);
    return;
  }

  const unwrapOffer = (r: any) => {
    const app = Array.isArray(r.applications) ? r.applications[0] : r.applications;
    const drive = Array.isArray(app?.placement_drives) ? app.placement_drives[0] : app?.placement_drives;
    const company = Array.isArray(drive?.companies) ? drive.companies[0] : drive?.companies;
    return {
      ctc: Number(r.offer_ctc_lpa ?? drive?.ctc_numeric_lpa ?? 0),
      companyName: String(company?.name ?? ''),
    };
  };

  let best = unwrapOffer(fullTimeOffers[0]);
  for (const r of fullTimeOffers.slice(1)) {
    const candidate = unwrapOffer(r);
    if (candidate.ctc > best.ctc) {
      best = candidate;
    }
  }

  const threshold = Number(settings?.dream_tier_threshold_lpa ?? 12);
  const placementStatus = best.ctc >= threshold ? 'placed_dream' : 'placed_core';

  const { error: placedErr } = await supabaseAdmin
    .from('students')
    .update({
      placement_status: placementStatus,
      placed_company_name: best.companyName || null,
      placed_package_lpa: best.ctc,
    })
    .eq('id', studentId);
  if (placedErr) {
    console.warn('[Recruitment] Failed to update placed student status:', placedErr.message);
    return;
  }

  // Flag pending/applied applications on drives that disallow already-placed candidates
  const { data: openApps } = await supabaseAdmin
    .from('applications')
    .select('id, status, placement_drives(allow_already_placed)')
    .eq('student_id', studentId)
    .in('status', ['applied', 'eligible']);

  const toFlagIds = (openApps ?? [])
    .filter((a: any) => {
      const drv = Array.isArray(a.placement_drives) ? a.placement_drives[0] : a.placement_drives;
      return drv && drv.allow_already_placed === false;
    })
    .map((a: any) => a.id);

  if (toFlagIds.length > 0) {
    await supabaseAdmin
      .from('applications')
      .update({
        status: 'ineligible',
        eligibility_passed: false,
        eligibility_fail_reason: `Already placed at ${best.companyName || 'partner company'} (${best.ctc} LPA)`,
      })
      .in('id', toFlagIds);
  }
}

recruitmentRouter.get(
  '/pipeline',
  requireAuth,
  requirePermission('recruitment:read'),
  asyncHandler(async (req, res) => {
    const driveId = typeof req.query.driveId === 'string' ? req.query.driveId : '';

    let appIds: string[] | null = null;
    if (driveId && driveId !== 'ALL') {
      const { data: apps } = await supabaseAdmin
        .from('applications')
        .select('id')
        .eq('drive_id', driveId);
      appIds = (apps ?? []).map((a) => a.id);
      if (appIds.length === 0) return sendSuccess(res, []);
    }

    let query = supabaseAdmin
      .from('recruitment_pipeline')
      .select('*, recruitment_stages(*), applications(*, placement_drives(id, title, company_id, ctc_numeric_lpa, companies(*)), students(*, user_profiles!students_user_id_fkey(*)))')
      .order('updated_at', { ascending: false });

    if (appIds) {
      query = query.in('application_id', appIds);
    }

    const { data, error } = await query;
    if (error) throw badRequest(error.message);

    return sendSuccess(res, await hydratePipelineRows(data ?? []));
  })
);

recruitmentRouter.get(
  '/my-pipeline',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (!student) return sendSuccess(res, []);

    const { data: apps } = await supabaseAdmin
      .from('applications')
      .select('id')
      .eq('student_id', student.id);

    const appIds = (apps ?? []).map((a) => a.id);
    if (appIds.length === 0) return sendSuccess(res, []);

    const { data, error } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('*, recruitment_stages(*), applications(*, placement_drives(id, title, company_id, ctc_numeric_lpa, companies(*)), students(*, user_profiles!students_user_id_fkey(*)))')
      .in('application_id', appIds)
      .order('updated_at', { ascending: false });

    if (error) throw badRequest(error.message);
    return sendSuccess(res, await hydratePipelineRows(data ?? []));
  })
);

recruitmentRouter.get(
  '/interviews/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (!student) return sendSuccess(res, []);

    const { data: apps, error: appsErr } = await supabaseAdmin
      .from('applications')
      .select('id, drive_id, status, current_round, updated_at, placement_drives(id, title, role_name, location, work_mode, drive_date, company_id, companies(name, logo_url))')
      .eq('student_id', student.id)
      .neq('status', 'withdrawn');

    if (appsErr) throw badRequest(appsErr.message);
    if (!apps || apps.length === 0) return sendSuccess(res, []);

    const appIds = apps.map((a) => a.id);
    const driveIds = Array.from(new Set(apps.map((a) => a.drive_id).filter(Boolean)));

    const [{ data: pipes }, { data: stagesRows }, { data: calRows }, companyFallback] = await Promise.all([
      supabaseAdmin
        .from('recruitment_pipeline')
        .select('*, recruitment_stages(*)')
        .in('application_id', appIds)
        .order('updated_at', { ascending: false }),
      driveIds.length > 0
        ? supabaseAdmin
            .from('recruitment_stages')
            .select('*')
            .in('drive_id', driveIds)
            .eq('is_active', true)
            .order('stage_order', { ascending: true })
        : Promise.resolve({ data: [] as any[] }),
      driveIds.length > 0
        ? supabaseAdmin
            .from('calendar_events')
            .select('*')
            .in('drive_id', driveIds)
            .neq('status', 'cancelled')
            .order('event_date', { ascending: true })
        : Promise.resolve({ data: [] as any[] }),
      readMediaFallbackMap('media_fallback_companies'),
    ]);

    const pipeByApp = new Map<string, any>();
    for (const p of pipes ?? []) pipeByApp.set(p.application_id, p);

    const stagesByDrive = new Map<string, any[]>();
    for (const st of stagesRows ?? []) {
      const list = stagesByDrive.get(st.drive_id) ?? [];
      list.push(st);
      stagesByDrive.set(st.drive_id, list);
    }

    const items = apps
      .filter((app: any) => {
        const pipe = pipeByApp.get(app.id);
        return Boolean(pipe) || ['shortlisted', 'in_process', 'offered'].includes(app.status);
      })
      .map((app: any) => {
        const drive = Array.isArray(app.placement_drives) ? app.placement_drives[0] : app.placement_drives ?? {};
        const company = Array.isArray(drive.companies) ? drive.companies[0] : drive.companies ?? {};
        const pipe = pipeByApp.get(app.id);
        const driveStages = stagesByDrive.get(app.drive_id) ?? [];
        const currentStage = pipe?.recruitment_stages ?? driveStages.find((s) => s.stage_name === app.current_round) ?? driveStages[0];

        const driveEvents = (calRows ?? []).filter((e: any) => e.drive_id === app.drive_id);
        const currentNameLower = String(currentStage?.stage_name ?? app.current_round ?? '').toLowerCase();
        const matchedEvent =
          driveEvents.find((e: any) => currentStage?.stage_id && e.stage_id === currentStage.stage_id) ??
          driveEvents.find((e: any) => {
            const t = String(e.title ?? '').toLowerCase();
            return currentNameLower && (t.includes(currentNameLower) || currentNameLower.includes(t));
          }) ??
          driveEvents.find((e: any) => ['technical_interview', 'hr_interview', 'online_test'].includes(e.event_type)) ??
          driveEvents[0];

        const logoUrl = company.logo_url ?? (drive.company_id ? companyFallback[drive.company_id]?.imageUrl : undefined);

        return {
          id: pipe?.id ?? app.id,
          pipelineId: pipe?.id,
          applicationId: app.id,
          driveId: app.drive_id,
          driveTitle: drive.title ?? '',
          roleName: drive.role_name ?? drive.title ?? '',
          companyName: company.name ?? '',
          companyLogoUrl: logoUrl ?? undefined,
          currentStageId: pipe?.current_stage_id ?? currentStage?.stage_id,
          currentStageName: currentStage?.stage_name ?? app.current_round ?? 'Interview Round',
          stageOrder: Number(currentStage?.stage_order ?? 1),
          stageType: currentStage?.stage_type ?? 'technical_interview',
          stageStatus: pipe?.stage_status ?? 'scheduled',
          overallStatus: pipe?.overall_status ?? 'active',
          score: pipe?.score !== null && pipe?.score !== undefined ? Number(pipe.score) : undefined,
          interviewerNotes: pipe?.interviewer_notes ?? undefined,
          scheduleDate: matchedEvent?.event_date ?? drive.drive_date ?? undefined,
          startTime: matchedEvent?.start_time ?? undefined,
          endTime: matchedEvent?.end_time ?? undefined,
          venueOrLink: matchedEvent?.location_or_link ?? drive.location ?? undefined,
          calendarEventTitle: matchedEvent?.title ?? undefined,
          calendarStatus: matchedEvent?.status ?? undefined,
          stages: driveStages.map((s: any) => ({
            stageId: s.stage_id,
            stageName: s.stage_name,
            stageOrder: Number(s.stage_order),
            stageType: s.stage_type,
          })),
          updatedAt: pipe?.updated_at ?? app.updated_at,
        };
      })
      .sort((a: any, b: any) => String(a.scheduleDate ?? '9999').localeCompare(String(b.scheduleDate ?? '9999')));

    return sendSuccess(res, items);
  })
);

recruitmentRouter.post(
  '/pipeline',
  requireAuth,
  requirePermission('recruitment:advance'),
  asyncHandler(async (req, res) => {
    const parsed = AddCandidateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid pipeline candidate payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const input = parsed.data;
    const { data: stage } = await supabaseAdmin
      .from('recruitment_stages')
      .select('*')
      .eq('stage_id', input.currentStageId)
      .eq('drive_id', input.driveId)
      .maybeSingle();

    if (!stage) throw notFound('Recruitment stage not found for this drive');

    const { data: drive } = await supabaseAdmin
      .from('placement_drives')
      .select('*, companies(name)')
      .eq('id', input.driveId)
      .maybeSingle();
    if (!drive) throw notFound('Placement drive slot not found');

    let applicationId = input.applicationId;
    if (!applicationId) {
      let studentRecord: { id: string; resume_storage_path: string | null } | null = null;
      if (input.studentId) {
        const { data: stu } = await supabaseAdmin
          .from('students')
          .select('id, resume_storage_path')
          .eq('id', input.studentId)
          .maybeSingle();
        studentRecord = stu;
      } else if (input.studentRollNumber) {
        const { data: stu } = await supabaseAdmin
          .from('students')
          .select('id, resume_storage_path')
          .eq('roll_number', input.studentRollNumber.trim().toUpperCase())
          .maybeSingle();
        studentRecord = stu;
      }
      if (!studentRecord) throw badRequest('applicationId, studentId, or valid studentRollNumber is required');

      const { data: existingApp } = await supabaseAdmin
        .from('applications')
        .select('id')
        .eq('drive_id', input.driveId)
        .eq('student_id', studentRecord.id)
        .maybeSingle();

      if (existingApp) {
        applicationId = existingApp.id;
        await supabaseAdmin
          .from('applications')
          .update({ status: 'shortlisted', current_round: stage.stage_name })
          .eq('id', applicationId);
      } else {
        const { data: createdApp, error: appErr } = await supabaseAdmin
          .from('applications')
          .insert({
            drive_id: input.driveId,
            student_id: studentRecord.id,
            status: 'shortlisted',
            current_round: stage.stage_name,
            eligibility_passed: true,
            resume_version_url: studentRecord.resume_storage_path ?? null,
            resume_source: 'default_profile',
          })
          .select('id')
          .single();
        if (appErr || !createdApp) throw badRequest(appErr?.message || 'Could not create application');
        applicationId = createdApp.id;
      }
    }

    const { data: existingPipe } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('id')
      .eq('application_id', applicationId)
      .maybeSingle();

    let pipeId = existingPipe?.id;
    if (pipeId) {
      await supabaseAdmin
        .from('recruitment_pipeline')
        .update({
          current_stage_id: stage.stage_id,
          stage_status: input.stageStatus,
          overall_status: deriveOverallStatus(input.stageStatus),
          score: input.score ?? null,
          interviewer_notes: input.interviewerNotes ?? null,
          updated_by: req.user!.userId,
        })
        .eq('id', pipeId);
    } else {
      const { data: createdPipe, error: pipeErr } = await supabaseAdmin
        .from('recruitment_pipeline')
        .insert({
          application_id: applicationId,
          current_stage_id: stage.stage_id,
          stage_status: input.stageStatus,
          overall_status: deriveOverallStatus(input.stageStatus),
          score: input.score ?? null,
          interviewer_notes: input.interviewerNotes ?? null,
          updated_by: req.user!.userId,
        })
        .select('id')
        .single();
      if (pipeErr || !createdPipe) throw badRequest(pipeErr?.message || 'Failed to add candidate to pipeline');
      pipeId = createdPipe.id;
    }

    await supabaseAdmin.from('candidate_stage_history').insert({
      application_id: applicationId,
      stage_id: stage.stage_id,
      stage_name: stage.stage_name,
      status: input.stageStatus,
      score: input.score ?? null,
      feedback: input.interviewerNotes ?? null,
      updated_by: req.user!.userId,
    });

    const { data: hydrated } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('*, recruitment_stages(*), applications(*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*)))')
      .eq('id', pipeId)
      .single();

    const [item] = await hydratePipelineRows(hydrated ? [hydrated] : []);

    const studentEmail = hydrated?.applications?.students?.user_profiles?.email;
    const studentName = hydrated?.applications?.students?.user_profiles?.full_name ?? 'Candidate';
    if (studentEmail) {
      await dispatchLifecycleEmail({
        triggerEvent: 'shortlisted',
        recipientEmail: studentEmail,
        recipientName: studentName,
        companyName: drive.companies?.name ?? '',
        driveTitle: drive.title,
        roundName: stage.stage_name,
        driveId: drive.id,
        applicationId,
        studentId: hydrated?.applications?.student_id,
        variables: {
          student_name: studentName,
          company_name: drive.companies?.name ?? '',
          drive_title: drive.title,
          round_name: stage.stage_name,
        },
      });
    }

    await recordAuditLog(req.user, 'CANDIDATE_ADDED_TO_SLOT_PIPELINE', `pipeline:${pipeId}`);
    return sendCreated(res, item, 'Candidate added to recruitment slot');
  })
);

recruitmentRouter.patch(
  '/pipeline/:id/stage',
  requireAuth,
  requirePermission('recruitment:advance'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const parsed = AdvanceStageSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid stage update payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const patch = parsed.data;
    const pipeId = String(req.params.id);
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('*, recruitment_stages(*), applications(*, placement_drives(id, title, company_id, ctc_numeric_lpa, companies(*)), students(*, user_profiles!students_user_id_fkey(*)))')
      .eq('id', pipeId)
      .maybeSingle();

    if (fetchErr || !existing) throw notFound('Pipeline candidate not found');

    const { data: targetStage } = await supabaseAdmin
      .from('recruitment_stages')
      .select('*')
      .eq('stage_id', patch.targetStageId)
      .maybeSingle();

    if (!targetStage) throw notFound('Target recruitment stage not found');
    if (targetStage.drive_id !== existing.applications.drive_id) {
      throw badRequest('Target recruitment stage does not belong to this drive slot', 'STAGE_DRIVE_MISMATCH');
    }

    const prevStage = existing.recruitment_stages;
    const app = existing.applications;
    const drive = app.placement_drives;
    const companyName = drive?.companies?.name ?? '';
    const student = app.students;
    const studentName = student?.user_profiles?.full_name ?? 'Candidate';
    const studentEmail = student?.user_profiles?.email;

    const movedToNewStage = prevStage && prevStage.stage_id !== targetStage.stage_id;
    const targetEntryStatus =
      movedToNewStage && patch.stageStatus === 'passed' ? 'scheduled' : patch.stageStatus;

    if (movedToNewStage && ['scheduled', 'in_progress', 'passed'].includes(patch.stageStatus)) {
      await supabaseAdmin.from('candidate_stage_history').insert({
        application_id: existing.application_id,
        stage_id: prevStage.stage_id,
        stage_name: prevStage.stage_name,
        status: 'passed',
        score: patch.score ?? existing.score ?? null,
        feedback: patch.interviewerNotes ?? 'Cleared round and advanced',
        updated_by: req.user!.userId,
      });

      if (studentEmail) {
        await dispatchLifecycleEmail({
          triggerEvent: 'round_passed',
          recipientEmail: studentEmail,
          recipientName: studentName,
          companyName,
          driveTitle: drive?.title ?? '',
          roundName: prevStage.stage_name,
          driveId: drive?.id,
          applicationId: existing.application_id,
          studentId: student?.id,
          variables: {
            student_name: studentName,
            company_name: companyName,
            drive_title: drive?.title ?? '',
            round_name: prevStage.stage_name,
            next_round_name: targetStage.stage_name,
            remarks: patch.interviewerNotes ?? '',
          },
        });
      }
    }

    const overallStatus = deriveOverallStatus(targetEntryStatus);

    if (
      ['selected', 'offer_accepted'].includes(overallStatus) &&
      !['selected', 'offer_accepted'].includes(existing.overall_status) &&
      student?.id
    ) {
      const [{ data: policy }, { data: stuApps }] = await Promise.all([
        supabaseAdmin.from('platform_settings').select('max_offers_per_student').eq('id', 1).maybeSingle(),
        supabaseAdmin.from('applications').select('id').eq('student_id', student.id),
      ]);
      const maxOffers = Number(policy?.max_offers_per_student ?? 2);
      const stuAppIds = (stuApps ?? []).map((a: any) => a.id);
      if (maxOffers > 0 && stuAppIds.length > 0) {
        const { count: acceptedCount } = await supabaseAdmin
          .from('recruitment_pipeline')
          .select('*', { count: 'exact', head: true })
          .in('application_id', stuAppIds)
          .in('overall_status', ['selected', 'offer_accepted']);
        if ((acceptedCount ?? 0) >= maxOffers) {
          throw badRequest(
            `Student already reached maximum offer cap (${maxOffers}).`,
            'MAX_OFFERS_REACHED'
          );
        }
      }
    }

    const offerCtc =
      patch.offerCtcLpa ??
      (['selected', 'offer_released', 'offer_accepted'].includes(targetEntryStatus)
        ? existing.offer_ctc_lpa ?? drive?.ctc_numeric_lpa
        : existing.offer_ctc_lpa);

    const { error: updateErr } = await supabaseAdmin
      .from('recruitment_pipeline')
      .update({
        current_stage_id: targetStage.stage_id,
        stage_status: targetEntryStatus,
        overall_status: overallStatus,
        score: patch.score !== undefined ? patch.score : existing.score,
        interviewer_notes:
          patch.interviewerNotes !== undefined ? patch.interviewerNotes : existing.interviewer_notes,
        offer_ctc_lpa: offerCtc ?? null,
        offer_released_at:
          targetEntryStatus === 'offer_released' && !existing.offer_released_at
            ? new Date().toISOString()
            : existing.offer_released_at,
        updated_by: req.user!.userId,
      })
      .eq('id', existing.id);

    if (updateErr) throw badRequest(updateErr.message);

    await supabaseAdmin.from('candidate_stage_history').insert({
      application_id: existing.application_id,
      stage_id: targetStage.stage_id,
      stage_name: targetStage.stage_name,
      status: targetEntryStatus,
      score: patch.score ?? null,
      feedback: patch.interviewerNotes ?? null,
      updated_by: req.user!.userId,
    });

    const appStatus =
      overallStatus === 'rejected' || overallStatus === 'offer_declined'
        ? 'rejected'
        : overallStatus === 'selected' || overallStatus === 'offer_released' || overallStatus === 'offer_accepted'
        ? 'offered'
        : 'in_process';

    await supabaseAdmin
      .from('applications')
      .update({
        status: appStatus,
        current_round: targetStage.stage_name,
      })
      .eq('id', existing.application_id);

    if (
      student?.id &&
      (['selected', 'offer_accepted', 'rejected', 'offer_declined'].includes(targetEntryStatus) ||
        ['selected', 'offer_accepted'].includes(existing.overall_status))
    ) {
      await recalculateStudentPlacementStatus(student.id);
    }

    const trigger = mapStageStatusToTrigger(targetEntryStatus);
    if (trigger && studentEmail && !(movedToNewStage && trigger === 'round_passed')) {
      let scheduleTimeLabel = 'See Portal Calendar';
      let venueOrLinkLabel = 'Check Student Portal';
      if (drive?.id) {
        try {
          const { data: calMatches } = await supabaseAdmin
            .from('calendar_events')
            .select('*')
            .eq('drive_id', drive.id)
            .neq('status', 'cancelled')
            .order('event_date', { ascending: true });
          const stageLower = String(targetStage.stage_name ?? '').toLowerCase();
          const matchedCal =
            (calMatches ?? []).find((e: any) => e.stage_id && e.stage_id === targetStage.stage_id) ??
            (calMatches ?? []).find((e: any) => {
              const titleLower = String(e.title ?? '').toLowerCase();
              return stageLower && (titleLower.includes(stageLower) || stageLower.includes(titleLower));
            }) ??
            (calMatches ?? [])[0];
          if (matchedCal) {
            scheduleTimeLabel = `${matchedCal.event_date} ${matchedCal.start_time} - ${matchedCal.end_time}`;
            venueOrLinkLabel = matchedCal.location_or_link || venueOrLinkLabel;
          }
        } catch {
          // Fallback cleanly to Portal Calendar links if schedule lookup fails
        }
      }

      await dispatchLifecycleEmail({
        triggerEvent: trigger,
        recipientEmail: studentEmail,
        recipientName: studentName,
        companyName,
        driveTitle: drive?.title ?? '',
        roundName: targetStage.stage_name,
        driveId: drive?.id,
        applicationId: existing.application_id,
        studentId: student?.id,
        variables: {
          student_name: studentName,
          company_name: companyName,
          drive_title: drive?.title ?? '',
          round_name: targetStage.stage_name,
          next_round_name: targetStage.stage_name,
          schedule_time: scheduleTimeLabel,
          venue_or_link: venueOrLinkLabel,
          offer_ctc: offerCtc ? `${offerCtc} LPA` : 'As per offer letter',
          remarks: patch.interviewerNotes ?? '',
        },
      });
    }

    const { data: refreshed } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('*, recruitment_stages(*), applications(*, placement_drives(id, title, company_id, ctc_numeric_lpa, companies(*)), students(*, user_profiles!students_user_id_fkey(*)))')
      .eq('id', existing.id)
      .single();

    const [item] = await hydratePipelineRows(refreshed ? [refreshed] : []);
    await recordAuditLog(
      req.user,
      'PIPELINE_STAGE_UPDATED',
      `pipeline:${existing.id}`,
      { stage: targetStage.stage_name, status: targetEntryStatus }
    );
    return sendSuccess(res, item, 'Candidate progression updated');
  })
);

recruitmentRouter.post(
  '/pipeline/:id/respond-offer',
  requireAuth,
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({ action: z.enum(['offer_accepted', 'offer_declined']) });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('action must be offer_accepted or offer_declined');

    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id, user_profiles!students_user_id_fkey(*)')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (!student) throw notFound('Student profile not found');

    const { data: pipe } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('*, recruitment_stages(*), applications!inner(*, placement_drives(id, title, ctc_numeric_lpa, companies(name)))')
      .eq('id', String(req.params.id))
      .eq('applications.student_id', student.id)
      .maybeSingle();

    if (!pipe) throw notFound('Offer pipeline record not found');
    if (pipe.overall_status !== 'offer_released') {
      throw badRequest('No released offer is awaiting response for this pipeline record', 'NO_ACTIVE_OFFER');
    }

    const action = parsed.data.action;
    if (action === 'offer_accepted') {
      const { data: settings } = await supabaseAdmin
        .from('platform_settings')
        .select('max_offers_per_student')
        .eq('id', 1)
        .maybeSingle();
      const maxOffers = Number(settings?.max_offers_per_student ?? 2);

      const { data: studentApps } = await supabaseAdmin
        .from('applications')
        .select('id')
        .eq('student_id', student.id);
      const studentAppIds = (studentApps ?? []).map((a) => a.id);
      if (studentAppIds.length > 0) {
        const { count: acceptedCount } = await supabaseAdmin
          .from('recruitment_pipeline')
          .select('*', { count: 'exact', head: true })
          .in('application_id', studentAppIds)
          .in('overall_status', ['selected', 'offer_accepted']);
        if ((acceptedCount ?? 0) >= maxOffers) {
          throw badRequest(`Maximum allowed accepted offers (${maxOffers}) reached`, 'MAX_OFFERS_REACHED');
        }
      }
    }

    const companyName = pipe.applications?.placement_drives?.companies?.name ?? '';
    const driveTitle = pipe.applications?.placement_drives?.title ?? '';
    const offerCtc = pipe.offer_ctc_lpa ?? pipe.applications?.placement_drives?.ctc_numeric_lpa;

    const { error: pipeErr } = await supabaseAdmin
      .from('recruitment_pipeline')
      .update({
        stage_status: action,
        overall_status: action,
        offer_responded_at: new Date().toISOString(),
        updated_by: req.user!.userId,
      })
      .eq('id', pipe.id);
    if (pipeErr) throw badRequest(pipeErr.message);

    await supabaseAdmin.from('candidate_stage_history').insert({
      application_id: pipe.application_id,
      stage_id: pipe.current_stage_id,
      stage_name: pipe.recruitment_stages?.stage_name ?? 'Offer',
      status: action,
      feedback: action === 'offer_accepted' ? 'Student accepted offer' : 'Student declined offer',
      updated_by: req.user!.userId,
    });

    if (action === 'offer_declined') {
      await supabaseAdmin
        .from('applications')
        .update({ status: 'rejected' })
        .eq('id', pipe.application_id);
    }
    await recalculateStudentPlacementStatus(student.id);

    await dispatchLifecycleEmail({
      triggerEvent: action,
      recipientEmail: req.user!.email,
      recipientName: req.user!.fullName,
      companyName,
      driveTitle,
      roundName: pipe.recruitment_stages?.stage_name,
      driveId: pipe.applications?.drive_id,
      applicationId: pipe.application_id,
      studentId: student.id,
      variables: {
        student_name: req.user!.fullName,
        company_name: companyName,
        drive_title: driveTitle,
        offer_ctc: offerCtc ? `${offerCtc} LPA` : 'As per offer letter',
      },
    });

    return sendSuccess(res, { id: pipe.id, overallStatus: action }, 'Offer response recorded');
  })
);

recruitmentRouter.get(
  '/pipeline/:id/history',
  requireAuth,
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: pipe } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('application_id, applications!inner(student_id, students!inner(user_id))')
      .eq('id', String(req.params.id))
      .maybeSingle();

    if (!pipe) throw notFound('Pipeline entry not found');

    const ownerUserId = (pipe as any).applications?.students?.user_id;
    const isAdmin = hasPermission(req.user!.role, 'recruitment:read');
    if (!isAdmin && ownerUserId !== req.user!.userId) {
      throw forbidden('Not authorized to view this candidate history', 'FORBIDDEN');
    }

    const { data: history, error } = await supabaseAdmin
      .from('candidate_stage_history')
      .select('*')
      .eq('application_id', pipe.application_id)
      .order('updated_at', { ascending: true });

    if (error) throw badRequest(error.message);
    return sendSuccess(res, (history ?? []).map(mapStageHistory));
  })
);

recruitmentRouter.delete(
  '/pipeline/:id',
  requireAuth,
  requirePermission('recruitment:advance'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const pipeId = String(req.params.id);
    const { data: existing } = await supabaseAdmin
      .from('recruitment_pipeline')
      .select('id, applications(student_id)')
      .eq('id', pipeId)
      .maybeSingle();

    if (!existing) throw notFound('Pipeline entry not found');

    const { error } = await supabaseAdmin.from('recruitment_pipeline').delete().eq('id', pipeId);
    if (error) throw badRequest(error.message);

    const affectedStudentId = (existing as any).applications?.student_id;
    if (affectedStudentId) {
      await recalculateStudentPlacementStatus(affectedStudentId);
    }

    await recordAuditLog(req.user, 'PIPELINE_ENTRY_DELETED', `pipeline:${pipeId}`);
    return res.status(204).send();
  })
);
