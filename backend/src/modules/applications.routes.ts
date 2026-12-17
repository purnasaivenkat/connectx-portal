import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import { recordAuditLog, requireAuth, requirePermission } from '../middleware/auth.middleware.js';
import { validateUuidParam } from '../middleware/validateUuid.js';
import { evaluateStudentEligibility } from '../services/eligibilityService.js';
import { dispatchLifecycleEmail } from '../services/notificationService.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { mapApplication } from '../utils/mappers.js';
import { assertPdfBuffer, pdfUpload, signResumeMap, signResumeUrl } from '../utils/pdfUpload.js';
import { hasPermission } from '../utils/permissions.js';
import { asyncHandler, sendCreated, sendSuccess } from '../utils/response.js';
import { readMediaFallbackMap } from './operations.routes.js';

export const applicationsRouter = Router();

const CreateApplicationSchema = z.object({
  driveId: z.string().uuid(),
  studentId: z.string().uuid().optional(),
  studentRollNumber: z.string().optional(),
  currentRound: z.string().optional(),
});

const BulkStatusSchema = z.object({
  ids: z.array(z.string().uuid()).min(1),
  status: z.enum([
    'applied',
    'eligible',
    'ineligible',
    'shortlisted',
    'in_process',
    'offered',
    'rejected',
    'withdrawn',
  ]),
  currentRound: z.string().optional(),
});

async function hydrateApplications(rows: Record<string, any>[]) {
  const [signedMap, companyFallback] = await Promise.all([
    signResumeMap(rows.map((r) => r.resume_version_url ?? r.students?.resume_storage_path)),
    readMediaFallbackMap('media_fallback_companies'),
  ]);
  return rows.map((row) => {
    const rawPath = row.resume_version_url ?? row.students?.resume_storage_path;
    const signed = rawPath ? signedMap.get(rawPath) ?? rawPath : null;
    const companyId = row.placement_drives?.company_id;
    return mapApplication(row, signed, companyId ? companyFallback[companyId]?.imageUrl : null);
  });
}

applicationsRouter.get(
  '/',
  requireAuth,
  requirePermission('applications:read'),
  asyncHandler(async (req, res) => {
    const driveId = typeof req.query.driveId === 'string' ? req.query.driveId : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const batch = typeof req.query.batch === 'string' ? req.query.batch : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let query = supabaseAdmin
      .from('applications')
      .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))')
      .order('applied_at', { ascending: false });

    if (driveId && driveId !== 'ALL') query = query.eq('drive_id', driveId);
    if (status && status !== 'ALL') query = query.eq('status', status);

    const { data, error } = await query;
    if (error) throw badRequest(error.message);

    let items = await hydrateApplications(data ?? []);
    if (batch && batch !== 'ALL') {
      items = items.filter((a) => a.studentBatch === batch);
    }
    if (search) {
      items = items.filter(
        (a) =>
          a.studentName.toLowerCase().includes(search) ||
          a.studentRollNumber.toLowerCase().includes(search) ||
          a.companyName.toLowerCase().includes(search) ||
          a.driveTitle.toLowerCase().includes(search)
      );
    }

    return sendSuccess(res, items);
  })
);

applicationsRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (!student) return sendSuccess(res, []);

    const { data, error } = await supabaseAdmin
      .from('applications')
      .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))')
      .eq('student_id', student.id)
      .order('applied_at', { ascending: false });

    if (error) throw badRequest(error.message);
    return sendSuccess(res, await hydrateApplications(data ?? []));
  })
);

// Supports both JSON and multipart/form-data (with optional slot-specific PDF resume)
applicationsRouter.post(
  '/',
  requireAuth,
  pdfUpload.single('resume'),
  asyncHandler(async (req, res) => {
    if (req.user!.role !== 'student' && !hasPermission(req.user!.role, 'applications:moderate')) {
      throw forbidden('Missing permission: applications:moderate', 'FORBIDDEN');
    }

    const parsed = CreateApplicationSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid application payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const { driveId, studentId, studentRollNumber, currentRound } = parsed.data;

    let student: any = null;
    if (req.user!.role === 'student') {
      const { data } = await supabaseAdmin
        .from('students')
        .select('*, user_profiles!students_user_id_fkey(*)')
        .eq('user_id', req.user!.userId)
        .maybeSingle();
      student = data;
    } else if (studentId) {
      const { data } = await supabaseAdmin
        .from('students')
        .select('*, user_profiles!students_user_id_fkey(*)')
        .eq('id', studentId)
        .maybeSingle();
      student = data;
    } else if (studentRollNumber) {
      const { data } = await supabaseAdmin
        .from('students')
        .select('*, user_profiles!students_user_id_fkey(*)')
        .eq('roll_number', studentRollNumber.trim().toUpperCase())
        .maybeSingle();
      student = data;
    }

    if (!student) throw notFound('Student record not found');
    if (req.user!.role === 'student' && student.verification_status !== 'verified') {
      throw forbidden(
        'Your enrollment request is awaiting Placement Cell Admin approval. Access unlocks automatically once approved.',
        'PENDING_ADMIN_APPROVAL'
      );
    }

    const { data: drive } = await supabaseAdmin
      .from('placement_drives')
      .select('*, companies(name)')
      .eq('id', driveId)
      .maybeSingle();

    if (!drive) throw notFound('Placement drive slot not found');

    if (req.user!.role === 'student') {
      if (!['open', 'ongoing'].includes(drive.status)) {
        throw badRequest('This placement drive is not currently accepting applications', 'DRIVE_CLOSED');
      }
      const todayInTz = new Intl.DateTimeFormat('en-CA', { timeZone: env.appTimezone }).format(new Date());
      if (drive.application_deadline && todayInTz > String(drive.application_deadline)) {
        throw badRequest('The application deadline for this placement drive has passed', 'APPLICATION_DEADLINE_PASSED');
      }
    }

    const { data: existingApp } = await supabaseAdmin
      .from('applications')
      .select('id, status')
      .eq('drive_id', driveId)
      .eq('student_id', student.id)
      .maybeSingle();

    if (existingApp && existingApp.status !== 'withdrawn') {
      throw conflict('Already applied to this placement drive', 'ALREADY_APPLIED');
    }

    // Superset-style institutional max-offers-per-student policy enforcement
    if (req.user!.role === 'student') {
      const [{ data: policy }, { data: existingOffers }] = await Promise.all([
        supabaseAdmin.from('platform_settings').select('max_offers_per_student').eq('id', 1).maybeSingle(),
        supabaseAdmin
          .from('applications')
          .select('id, recruitment_pipeline(overall_status)')
          .eq('student_id', student.id),
      ]);
      const maxOffers = Number(policy?.max_offers_per_student ?? 2);
      const acceptedOffersCount = (existingOffers ?? []).filter((a: any) => {
        const pipe = Array.isArray(a.recruitment_pipeline) ? a.recruitment_pipeline[0] : a.recruitment_pipeline;
        return ['selected', 'offer_accepted'].includes(pipe?.overall_status ?? '');
      }).length;
      if (maxOffers > 0 && acceptedOffersCount >= maxOffers) {
        throw badRequest(
          `Offer cap reached: university placement policy limits accepted offers to ${maxOffers} per student.`,
          'OFFER_CAP_REACHED'
        );
      }
    }

    // Slot-specific PDF upload OR automatic fallback to student's default profile resume
    let resumePath: string | null = student.resume_storage_path ?? null;
    let resumeSource: 'default_profile' | 'slot_custom' = 'default_profile';

    if (req.file) {
      assertPdfBuffer(req.file);
      const baseName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.pdf$/i, '');
      const slotPath = `${student.user_id}/slot_${driveId}_${Date.now()}_${baseName}.pdf`;
      const { error: uploadErr } = await supabaseAdmin.storage
        .from('student-resumes')
        .upload(slotPath, req.file.buffer, {
          contentType: 'application/pdf',
          upsert: true,
        });
      if (uploadErr) {
        throw badRequest(`Slot resume upload failed: ${uploadErr.message}`, 'STORAGE_UPLOAD_FAILED');
      }
      resumePath = slotPath;
      resumeSource = 'slot_custom';
    }

    const check = evaluateStudentEligibility(student, drive);
    const status = check.eligible ? 'eligible' : 'ineligible';

    const { data: stages } = await supabaseAdmin
      .from('recruitment_stages')
      .select('stage_name')
      .eq('drive_id', driveId)
      .eq('is_active', true)
      .order('stage_order');

    const firstRound =
      (req.user!.role !== 'student' ? currentRound : undefined) ||
      stages?.[0]?.stage_name ||
      'Application Submitted';

    const applicationFields = {
      status,
      current_round: firstRound,
      eligibility_passed: check.eligible,
      eligibility_fail_reason: check.reasons.join('; ') || null,
      resume_version_url: resumePath,
      resume_source: resumeSource,
    };

    const { data: created, error } = existingApp?.status === 'withdrawn'
      ? await supabaseAdmin
          .from('applications')
          .update({ ...applicationFields, applied_at: new Date().toISOString() })
          .eq('id', existingApp.id)
          .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))')
          .single()
      : await supabaseAdmin
          .from('applications')
          .insert({
            drive_id: driveId,
            student_id: student.id,
            ...applicationFields,
          })
          .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))')
          .single();

    if (error || !created) {
      if (error?.code === '23505') {
        throw conflict('Student has already applied to this company slot', 'ALREADY_APPLIED');
      }
      throw badRequest(error?.message || 'Failed to create application');
    }

    const studentEmail = student.user_profiles?.email;
    const studentName = student.user_profiles?.full_name || 'Student';
    const companyName = drive.companies?.name || '';

    if (studentEmail) {
      await dispatchLifecycleEmail({
        triggerEvent: 'application_submitted',
        recipientEmail: studentEmail,
        recipientName: studentName,
        companyName,
        driveTitle: drive.title,
        roundName: firstRound,
        driveId: drive.id,
        applicationId: created.id,
        studentId: student.id,
        variables: {
          student_name: studentName,
          roll_number: student.roll_number,
          company_name: companyName,
          drive_title: drive.title,
          role_name: drive.role_name,
          drive_type: String(drive.drive_type).replace('_', ' '),
          round_name: firstRound,
        },
      });

      await dispatchLifecycleEmail({
        triggerEvent: 'eligibility_evaluated',
        recipientEmail: studentEmail,
        recipientName: studentName,
        companyName,
        driveTitle: drive.title,
        roundName: firstRound,
        driveId: drive.id,
        applicationId: created.id,
        studentId: student.id,
        variables: {
          student_name: studentName,
          company_name: companyName,
          drive_title: drive.title,
          eligibility_status: check.eligible ? 'Eligible' : 'Ineligible',
          remarks: check.eligible ? 'All slot criteria satisfied.' : check.reasons.join('; '),
        },
      });
    }

    await recordAuditLog(req.user, 'APPLICATION_CREATED', `application:${created.id}`);
    const [hydrated] = await hydrateApplications([created]);
    return sendCreated(res, hydrated, 'Application recorded');
  })
);

// Upload/replace a slot-specific tailored PDF resume for an existing application
applicationsRouter.post(
  '/:id/resume',
  requireAuth,
  validateUuidParam('id'),
  pdfUpload.single('resume'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw badRequest('A PDF resume file is required', 'FILE_REQUIRED');
    assertPdfBuffer(req.file);

    const appId = String(req.params.id);
    const { data: app, error: appErr } = await supabaseAdmin
      .from('applications')
      .select('*, students!inner(id, user_id)')
      .eq('id', appId)
      .maybeSingle();

    if (appErr || !app) throw notFound('Application not found');

    const isOwner = app.students?.user_id === req.user!.userId;
    if (!isOwner && !hasPermission(req.user!.role, 'applications:moderate')) {
      throw forbidden('Not authorized to update this application resume', 'FORBIDDEN');
    }

    const baseName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.pdf$/i, '');
    const slotPath = `${app.students.user_id}/slot_${app.drive_id}_${Date.now()}_${baseName}.pdf`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from('student-resumes')
      .upload(slotPath, req.file.buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadErr) {
      throw badRequest(`Slot resume upload failed: ${uploadErr.message}`, 'STORAGE_UPLOAD_FAILED');
    }

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('applications')
      .update({
        resume_version_url: slotPath,
        resume_source: 'slot_custom',
      })
      .eq('id', appId)
      .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))')
      .single();

    if (updateErr || !updated) throw badRequest(updateErr?.message || 'Failed to update slot resume');

    const [signed, companyFallback] = await Promise.all([
      signResumeUrl(slotPath),
      readMediaFallbackMap('media_fallback_companies'),
    ]);
    const cid = updated.placement_drives?.company_id;
    return sendSuccess(
      res,
      mapApplication(updated, signed, cid ? companyFallback[cid]?.imageUrl : null),
      'Slot-specific PDF resume uploaded'
    );
  })
);

applicationsRouter.patch(
  '/bulk-status',
  requireAuth,
  requirePermission('applications:moderate'),
  asyncHandler(async (req, res) => {
    const parsed = BulkStatusSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid bulk status payload');

    const { ids, status, currentRound } = parsed.data;
    const patch: Record<string, unknown> = { status };
    if (currentRound) patch.current_round = currentRound;

    const { data: updatedApps, error } = await supabaseAdmin
      .from('applications')
      .update(patch)
      .in('id', ids)
      .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))');

    if (error) throw badRequest(error.message);

    for (const app of updatedApps ?? []) {
      const driveId = app.drive_id;
      const companyName = app.placement_drives?.companies?.name ?? '';
      const driveTitle = app.placement_drives?.title ?? '';
      const studentName = app.students?.user_profiles?.full_name ?? 'Student';
      const studentEmail = app.students?.user_profiles?.email;
      let resolvedRoundName = currentRound ?? app.current_round;

      if (status === 'shortlisted') {
        const { data: stages } = await supabaseAdmin
          .from('recruitment_stages')
          .select('*')
          .eq('drive_id', driveId)
          .eq('is_active', true)
          .order('stage_order');

        const firstStage = stages?.[0];
        if (firstStage) {
          resolvedRoundName = firstStage.stage_name;
          const { data: existingPipe } = await supabaseAdmin
            .from('recruitment_pipeline')
            .select('id')
            .eq('application_id', app.id)
            .maybeSingle();

          if (!existingPipe) {
            await supabaseAdmin.from('recruitment_pipeline').insert({
              application_id: app.id,
              current_stage_id: firstStage.stage_id,
              stage_status: 'scheduled',
              overall_status: 'active',
              updated_by: req.user!.userId,
            });
            await supabaseAdmin.from('candidate_stage_history').insert({
              application_id: app.id,
              stage_id: firstStage.stage_id,
              stage_name: firstStage.stage_name,
              status: 'scheduled',
              feedback: 'Shortlisted from applications',
              updated_by: req.user!.userId,
            });
          }
          await supabaseAdmin
            .from('applications')
            .update({ current_round: firstStage.stage_name })
            .eq('id', app.id);
        }
      } else if (status === 'rejected') {
        await supabaseAdmin
          .from('recruitment_pipeline')
          .update({ stage_status: 'rejected', overall_status: 'rejected', updated_by: req.user!.userId })
          .eq('application_id', app.id);
      }

      if (studentEmail && (status === 'shortlisted' || status === 'rejected')) {
        void dispatchLifecycleEmail({
          triggerEvent: status === 'shortlisted' ? 'shortlisted' : 'round_failed',
          recipientEmail: studentEmail,
          recipientName: studentName,
          companyName,
          driveTitle,
          roundName: resolvedRoundName,
          driveId,
          applicationId: app.id,
          studentId: app.student_id,
          variables: {
            student_name: studentName,
            company_name: companyName,
            drive_title: driveTitle,
            round_name: resolvedRoundName,
            remarks: status === 'rejected' ? 'Application not shortlisted for next stage.' : '',
          },
        }).catch((err) => {
          console.warn('[Applications] Background bulk status email failed:', err);
        });
      }
    }

    const { data: refreshed } = await supabaseAdmin
      .from('applications')
      .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))')
      .in('id', ids);

    await recordAuditLog(req.user, `APPLICATIONS_BULK_${status.toUpperCase()}`, `applications:${ids.length}`);
    return sendSuccess(res, await hydrateApplications(refreshed ?? updatedApps ?? []), 'Applications updated');
  })
);

applicationsRouter.patch(
  '/:id/withdraw',
  requireAuth,
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: settings } = await supabaseAdmin
      .from('platform_settings')
      .select('allow_student_self_withdraw')
      .eq('id', 1)
      .maybeSingle();

    if (settings && !settings.allow_student_self_withdraw) {
      throw forbidden('Self-withdrawal is disabled by placement cell settings', 'WITHDRAW_DISABLED');
    }

    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (!student) throw notFound('Student profile not found');

    const { data: app } = await supabaseAdmin
      .from('applications')
      .select('*')
      .eq('id', String(req.params.id))
      .eq('student_id', student.id)
      .maybeSingle();

    if (!app) throw notFound('Application not found');

    if (app.status === 'withdrawn') {
      throw badRequest('Application is already withdrawn', 'ALREADY_WITHDRAWN');
    }
    if (app.status === 'rejected') {
      throw badRequest('Cannot withdraw a rejected application', 'WITHDRAW_NOT_ALLOWED');
    }
    if (['shortlisted', 'in_process', 'offered'].includes(app.status)) {
      throw badRequest('Cannot withdraw after shortlisting', 'WITHDRAW_NOT_ALLOWED');
    }

    const { data: updated, error } = await supabaseAdmin
      .from('applications')
      .update({ status: 'withdrawn' })
      .eq('id', app.id)
      .select('*, placement_drives(id, title, company_id, companies(*)), students(*, user_profiles!students_user_id_fkey(*))')
      .single();

    if (error || !updated) throw badRequest(error?.message || 'Withdrawal failed');
    const [hydrated] = await hydrateApplications([updated]);
    return sendSuccess(res, hydrated, 'Application withdrawn');
  })
);

applicationsRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('applications:moderate'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const appId = String(req.params.id);
    const { data: existing } = await supabaseAdmin
      .from('applications')
      .select('id')
      .eq('id', appId)
      .maybeSingle();

    if (!existing) throw notFound('Application not found');

    const { error } = await supabaseAdmin.from('applications').delete().eq('id', appId);
    if (error) throw badRequest(error.message);

    await recordAuditLog(req.user, 'APPLICATION_DELETED', `application:${appId}`);
    return res.status(204).send();
  })
);
