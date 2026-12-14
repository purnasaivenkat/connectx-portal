import { randomBytes } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../config/supabase.js';
import {
  computeInitials,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.middleware.js';
import { validateUuidParam } from '../middleware/validateUuid.js';
import {
  getSystemStructureConfig,
  normalizeBatchCohort,
  publishRealtimeEvent,
} from '../services/systemSettingsService.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import {
  generateStudentTemplateWorkbook,
  parseSpreadsheetToStudentRows,
  spreadsheetUpload,
} from '../utils/excelUpload.js';
import { mapStudentRecord } from '../utils/mappers.js';
import { assertPdfBuffer, pdfUpload, signResumeMap, signResumeUrl } from '../utils/pdfUpload.js';
import { hasPermission } from '../utils/permissions.js';
import { asyncHandler, sendCreated, sendSuccess } from '../utils/response.js';

export const studentsRouter = Router();

const SafeAvatarUrlSchema = z
  .string()
  .max(500000)
  .refine(
    (v) => v === '' || /^(\/|https:\/\/|data:image\/(png|jpeg|jpg|webp);base64,)/i.test(v),
    'Avatar image must be a relative path, HTTPS URL, or safe PNG/JPEG/WEBP data URI'
  );

const SafeHttpUrlSchema = z
  .string()
  .max(2000)
  .refine((v) => v.trim() === '' || /^https?:\/\//i.test(v.trim()), 'URL must start with http:// or https://');

function generateTempPassword(): string {
  return `Cx#${randomBytes(10).toString('base64url')}`;
}

function escapeCsvCell(val: unknown): string {
  let str = val === undefined || val === null ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(str.trimStart())) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function processWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let nextIdx = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = nextIdx;
        nextIdx += 1;
        if (idx >= items.length) break;
        await worker(items[idx], idx);
      }
    })
  );
}

const CreateStudentSchema = z.object({
  rollNumber: z.string().min(2),
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional().default(''),
  batch: z.string().min(1),
  department: z.string().optional(),
  branch: z.string().optional(),
  section: z.string().optional().default(''),
  degree: z.string().optional().default('B.Tech'),
  university: z.string().optional().default('Universal AI University'),
  cgpa: z.coerce.number().min(0).max(10).default(0),
  activeBacklogs: z.coerce.number().int().min(0).default(0),
  tenthPercent: z.coerce.number().min(0).max(100).default(0),
  twelfthPercent: z.coerce.number().min(0).max(100).default(0),
  skills: z.array(z.string()).default([]),
  projectsCount: z.coerce.number().int().min(0).optional().default(0),
  certificationsCount: z.coerce.number().int().min(0).optional().default(0),
  linkedinUrl: SafeHttpUrlSchema.optional(),
  githubUrl: SafeHttpUrlSchema.optional(),
  customFields: z.record(z.string(), z.unknown()).optional(),
  profilePicUrl: SafeAvatarUrlSchema.nullable().optional(),
  resumeUrl: z.string().optional(),
  verificationStatus: z.enum(['verified', 'pending', 'flagged']).default('pending'),
  placementStatus: z.enum(['unplaced', 'placed_dream', 'placed_core', 'opted_out']).default('unplaced'),
  placedCompanyName: z.string().optional(),
  placedPackageLpa: z.coerce.number().optional(),
  password: z.string().min(6).optional(),
});

const UpdateStudentSchema = z.object({
  fullName: z.string().min(2).optional(),
  phone: z.string().optional(),
  batch: z.string().min(1).optional(),
  department: z.string().optional(),
  branch: z.string().optional(),
  section: z.string().optional(),
  degree: z.string().optional(),
  university: z.string().optional(),
  cgpa: z.coerce.number().min(0).max(10).optional(),
  activeBacklogs: z.coerce.number().int().min(0).optional(),
  tenthPercent: z.coerce.number().min(0).max(100).optional(),
  twelfthPercent: z.coerce.number().min(0).max(100).optional(),
  skills: z.array(z.string()).optional(),
  projectsCount: z.coerce.number().int().min(0).optional(),
  certificationsCount: z.coerce.number().int().min(0).optional(),
  linkedinUrl: SafeHttpUrlSchema.nullable().optional(),
  githubUrl: SafeHttpUrlSchema.nullable().optional(),
  customFields: z.record(z.string(), z.unknown()).optional(),
  profilePicUrl: SafeAvatarUrlSchema.nullable().optional(),
  resumeUrl: z.string().optional(),
  verificationStatus: z.enum(['verified', 'pending', 'flagged']).optional(),
  placementStatus: z.enum(['unplaced', 'placed_dream', 'placed_core', 'opted_out']).optional(),
  placedCompanyName: z.string().nullable().optional(),
  placedPackageLpa: z.coerce.number().nullable().optional(),
});

async function updateStudentSchemaResilient(studentId: string, patch: Record<string, unknown>) {
  const { data, error } = await supabaseAdmin
    .from('students')
    .update(patch)
    .eq('id', studentId)
    .select('*, user_profiles!students_user_id_fkey(*)')
    .single();

  if (!error && data) return data;

  if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
    const {
      department: _d,
      section: _s,
      custom_fields: _cf,
      profile_pic_url: _pp,
      ...legacyPatch
    } = patch;
    if (Object.keys(legacyPatch).length === 0) {
      const { data: unchanged } = await supabaseAdmin
        .from('students')
        .select('*, user_profiles!students_user_id_fkey(*)')
        .eq('id', studentId)
        .single();
      return unchanged;
    }
    const { data: legacyData, error: legacyErr } = await supabaseAdmin
      .from('students')
      .update(legacyPatch)
      .eq('id', studentId)
      .select('*, user_profiles!students_user_id_fkey(*)')
      .single();
    if (legacyErr || !legacyData) throw badRequest(legacyErr?.message || 'Student update failed');
    return legacyData;
  }

  throw badRequest(error?.message || 'Student update failed');
}

async function insertStudentSchemaResilient(payload: Record<string, unknown>) {
  const { data, error } = await supabaseAdmin.from('students').insert(payload).select('*').single();
  if (!error && data) return { data, error: null };

  if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
    const { department: _d, section: _s, custom_fields: _cf, profile_pic_url: _pp, ...legacy } = payload;
    return supabaseAdmin.from('students').insert(legacy).select('*').single();
  }
  return { data, error };
}

async function getAppCountMap(): Promise<Map<string, number>> {
  const { data } = await supabaseAdmin.from('applications').select('student_id');
  const map = new Map<string, number>();
  for (const row of data ?? []) {
    map.set(row.student_id, (map.get(row.student_id) ?? 0) + 1);
  }
  return map;
}

async function getStudentAppCount(studentId: string): Promise<number> {
  const { count } = await supabaseAdmin
    .from('applications')
    .select('*', { count: 'exact', head: true })
    .eq('student_id', studentId);
  return count ?? 0;
}

async function signStudentCertUrls(customFields: unknown) {
  const cf = customFields && typeof customFields === 'object' ? (customFields as Record<string, unknown>) : {};
  const tenthPath = typeof cf.tenthCertificateStoragePath === 'string' ? cf.tenthCertificateStoragePath : null;
  const twelfthPath = typeof cf.twelfthCertificateStoragePath === 'string' ? cf.twelfthCertificateStoragePath : null;
  const [tenthCertificateUrl, twelfthCertificateUrl] = await Promise.all([
    tenthPath ? signResumeUrl(tenthPath) : Promise.resolve(null),
    twelfthPath ? signResumeUrl(twelfthPath) : Promise.resolve(null),
  ]);
  return { tenthCertificateUrl, twelfthCertificateUrl };
}

// Student self-service endpoints
studentsRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { data: student, error } = await supabaseAdmin
      .from('students')
      .select('*, user_profiles!students_user_id_fkey(*)')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (error || !student) {
      throw notFound('Student profile not found');
    }

    const [count, signedResume, certUrls] = await Promise.all([
      getStudentAppCount(student.id),
      signResumeUrl(student.resume_storage_path),
      signStudentCertUrls(student.custom_fields),
    ]);

    return sendSuccess(res, mapStudentRecord(student, student.user_profiles, count, signedResume, certUrls));
  })
);

studentsRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = UpdateStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid profile update', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const { data: existing, error: findErr } = await supabaseAdmin
      .from('students')
      .select('*, user_profiles!students_user_id_fkey(full_name)')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (findErr || !existing) {
      throw notFound('Student profile not found');
    }

    const payload = parsed.data;
    const rawBody = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    if (req.user!.role === 'student') {
      const existingFullName = String((existing as any).user_profiles?.full_name ?? '');
      if (
        payload.fullName !== undefined &&
        payload.fullName.trim().toLowerCase() !== existingFullName.trim().toLowerCase()
      ) {
        throw forbidden(
          'Full name is set by the Placement Cell Admin and cannot be modified by students.',
          'FULLNAME_ADMIN_LOCKED'
        );
      }
      if (
        typeof rawBody.rollNumber === 'string' &&
        rawBody.rollNumber.trim().toUpperCase() !== String(existing.roll_number ?? '').trim().toUpperCase()
      ) {
        throw forbidden(
          'UAI ID / Roll Number is set by the Placement Cell Admin and cannot be modified by students.',
          'ROLL_NUMBER_ADMIN_LOCKED'
        );
      }
      if (
        payload.batch !== undefined &&
        payload.batch.trim().toLowerCase() !== String(existing.batch ?? '').trim().toLowerCase()
      ) {
        throw forbidden(
          'Academic batch / cohort is assigned by the Placement Cell Admin and cannot be modified by students.',
          'BATCH_ADMIN_LOCKED'
        );
      }
      const requestedDept = payload.department ?? payload.branch;
      const existingDept = String(existing.department || existing.branch || '');
      if (
        requestedDept !== undefined &&
        requestedDept.trim().toLowerCase() !== existingDept.trim().toLowerCase()
      ) {
        throw forbidden(
          'Department / stream is assigned by the Placement Cell Admin and cannot be modified by students.',
          'DEPARTMENT_ADMIN_LOCKED'
        );
      }
      if (
        payload.cgpa !== undefined &&
        Math.abs(Number(payload.cgpa) - Number(existing.cgpa ?? 0)) > 0.001
      ) {
        throw forbidden(
          'CGPA is maintained and updated exclusively by the Placement Cell Admin.',
          'CGPA_ADMIN_LOCKED'
        );
      }
      if (
        (payload.activeBacklogs !== undefined &&
          Number(payload.activeBacklogs) !== Number(existing.active_backlogs ?? 0)) ||
        (payload.tenthPercent !== undefined &&
          Math.abs(Number(payload.tenthPercent) - Number(existing.tenth_percent ?? 0)) > 0.01) ||
        (payload.twelfthPercent !== undefined &&
          Math.abs(Number(payload.twelfthPercent) - Number(existing.twelfth_percent ?? 0)) > 0.01)
      ) {
        throw forbidden(
          'Active backlogs, 10th %, and 12th % are maintained exclusively by the Placement Cell Admin.',
          'ACADEMICS_ADMIN_LOCKED'
        );
      }
    }

    const profilePatch: Record<string, unknown> = {};
    if (req.user!.role !== 'student' && payload.fullName) {
      profilePatch.full_name = payload.fullName.trim();
      profilePatch.avatar_initials = computeInitials(payload.fullName);
    }
    if (Object.keys(profilePatch).length > 0) {
      const { error: profErr } = await supabaseAdmin
        .from('user_profiles')
        .update(profilePatch)
        .eq('id', req.user!.userId);
      if (profErr) throw badRequest(profErr.message);
    }

    const studentPatch: Record<string, unknown> = {};
    if (payload.phone !== undefined) studentPatch.phone = payload.phone;
    if (payload.section !== undefined) studentPatch.section = payload.section.trim();
    if (payload.degree !== undefined) studentPatch.degree = payload.degree;
    if (payload.university !== undefined) studentPatch.university = payload.university;
    if (req.user!.role !== 'student' && payload.cgpa !== undefined) studentPatch.cgpa = payload.cgpa;
    if (req.user!.role !== 'student' && payload.activeBacklogs !== undefined) {
      studentPatch.active_backlogs = payload.activeBacklogs;
    }
    if (req.user!.role !== 'student' && payload.tenthPercent !== undefined) {
      studentPatch.tenth_percent = payload.tenthPercent;
    }
    if (req.user!.role !== 'student' && payload.twelfthPercent !== undefined) {
      studentPatch.twelfth_percent = payload.twelfthPercent;
    }
    if (payload.skills !== undefined) studentPatch.skills = payload.skills;
    if (payload.projectsCount !== undefined) studentPatch.projects_count = payload.projectsCount;
    if (payload.certificationsCount !== undefined) studentPatch.certifications_count = payload.certificationsCount;
    if (payload.linkedinUrl !== undefined) studentPatch.linkedin_url = payload.linkedinUrl;
    if (payload.githubUrl !== undefined) studentPatch.github_url = payload.githubUrl;
    if (payload.customFields !== undefined) {
      const sanitizedCustom = { ...payload.customFields };
      if (req.user!.role === 'student') {
        delete sanitizedCustom.tenthCertificateStoragePath;
        delete sanitizedCustom.tenthCertificateUpdatedAt;
        delete sanitizedCustom.twelfthCertificateStoragePath;
        delete sanitizedCustom.twelfthCertificateUpdatedAt;
      }
      studentPatch.custom_fields = {
        ...(existing.custom_fields && typeof existing.custom_fields === 'object' ? existing.custom_fields : {}),
        ...sanitizedCustom,
      };
    }
    if (payload.profilePicUrl !== undefined) studentPatch.profile_pic_url = payload.profilePicUrl;

    // Preserve verified onboarding status when an already-approved student fills in
    // or updates academic scores; log an audit event + realtime notification for transparency.
    const academicChanged =
      existing.verification_status === 'verified' &&
      ((studentPatch.batch !== undefined && studentPatch.batch !== existing.batch) ||
        (studentPatch.cgpa !== undefined && Number(studentPatch.cgpa) !== Number(existing.cgpa)) ||
        (studentPatch.active_backlogs !== undefined &&
          Number(studentPatch.active_backlogs) !== Number(existing.active_backlogs)) ||
        (studentPatch.tenth_percent !== undefined &&
          Number(studentPatch.tenth_percent) !== Number(existing.tenth_percent)) ||
        (studentPatch.twelfth_percent !== undefined &&
          Number(studentPatch.twelfth_percent) !== Number(existing.twelfth_percent)));

    let updated: any = null;
    if (Object.keys(studentPatch).length > 0) {
      updated = await updateStudentSchemaResilient(existing.id, studentPatch);
    } else {
      const { data } = await supabaseAdmin
        .from('students')
        .select('*, user_profiles!students_user_id_fkey(*)')
        .eq('id', existing.id)
        .single();
      updated = data;
    }

    if (academicChanged) {
      await recordAuditLog(req.user, 'STUDENT_ACADEMICS_UPDATED', `student:${existing.roll_number ?? existing.id}`, {
        cgpa: updated?.cgpa,
        activeBacklogs: updated?.active_backlogs,
        tenthPercent: updated?.tenth_percent,
        twelfthPercent: updated?.twelfth_percent,
      });
      publishRealtimeEvent('directory_changed', { studentId: existing.id });
    }

    const [count, signedResume, certUrls] = await Promise.all([
      getStudentAppCount(existing.id),
      signResumeUrl(updated.resume_storage_path),
      signStudentCertUrls(updated.custom_fields),
    ]);

    return sendSuccess(
      res,
      mapStudentRecord(updated, updated.user_profiles, count, signedResume, certUrls),
      'Profile updated'
    );
  })
);

studentsRouter.post(
  '/me/resume',
  requireAuth,
  pdfUpload.single('resume'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw badRequest('A PDF resume file is required', 'FILE_REQUIRED');
    }
    assertPdfBuffer(req.file);

    const { data: student, error: findErr } = await supabaseAdmin
      .from('students')
      .select('id, resume_storage_path')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (findErr || !student) {
      throw notFound('Student profile not found');
    }

    const baseName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.pdf$/i, '');
    const storagePath = `${req.user!.userId}/default_${Date.now()}_${baseName}.pdf`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from('student-resumes')
      .upload(storagePath, req.file.buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadErr) {
      throw badRequest(`Resume upload failed: ${uploadErr.message}`, 'STORAGE_UPLOAD_FAILED');
    }

    if (student.resume_storage_path && student.resume_storage_path !== storagePath) {
      const { count: appRefCount } = await supabaseAdmin
        .from('applications')
        .select('id', { count: 'exact', head: true })
        .eq('student_id', student.id)
        .eq('resume_version_url', student.resume_storage_path);
      if ((appRefCount ?? 0) === 0) {
        await supabaseAdmin.storage.from('student-resumes').remove([student.resume_storage_path]).catch(() => {});
      }
    }

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('students')
      .update({
        resume_storage_path: storagePath,
        resume_updated_at: new Date().toISOString(),
      })
      .eq('id', student.id)
      .select('*, user_profiles!students_user_id_fkey(*)')
      .single();

    if (updateErr || !updated) {
      throw badRequest(updateErr?.message || 'Failed to save resume path');
    }

    const [count, signedResume, certUrls] = await Promise.all([
      getStudentAppCount(student.id),
      signResumeUrl(storagePath),
      signStudentCertUrls(updated.custom_fields),
    ]);

    return sendSuccess(
      res,
      mapStudentRecord(updated, updated.user_profiles, count, signedResume, certUrls),
      'Default PDF resume uploaded'
    );
  })
);

studentsRouter.post(
  '/me/certificate/:kind',
  requireAuth,
  pdfUpload.single('certificate'),
  asyncHandler(async (req, res) => {
    const kind = String(req.params.kind ?? '').toLowerCase();
    if (kind !== 'tenth' && kind !== 'twelfth') {
      throw badRequest('Certificate kind must be "tenth" or "twelfth"', 'INVALID_CERTIFICATE_KIND');
    }
    if (!req.file) {
      throw badRequest('A PDF certificate file is required', 'FILE_REQUIRED');
    }
    assertPdfBuffer(req.file);

    const { data: student, error: findErr } = await supabaseAdmin
      .from('students')
      .select('id, custom_fields, resume_storage_path')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (findErr || !student) {
      throw notFound('Student profile not found');
    }

    const baseName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.pdf$/i, '');
    const storagePath = `${req.user!.userId}/cert_${kind}_${Date.now()}_${baseName}.pdf`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from('student-resumes')
      .upload(storagePath, req.file.buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadErr) {
      throw badRequest(`Certificate upload failed: ${uploadErr.message}`, 'STORAGE_UPLOAD_FAILED');
    }

    const prevCustom =
      student.custom_fields && typeof student.custom_fields === 'object'
        ? { ...(student.custom_fields as Record<string, unknown>) }
        : {};
    const pathKey = kind === 'tenth' ? 'tenthCertificateStoragePath' : 'twelfthCertificateStoragePath';
    const timeKey = kind === 'tenth' ? 'tenthCertificateUpdatedAt' : 'twelfthCertificateUpdatedAt';
    const prevPath = typeof prevCustom[pathKey] === 'string' ? prevCustom[pathKey] : null;
    if (prevPath && prevPath !== storagePath) {
      await supabaseAdmin.storage.from('student-resumes').remove([prevPath]).catch(() => {});
    }

    const updatedCustom = {
      ...prevCustom,
      [pathKey]: storagePath,
      [timeKey]: new Date().toISOString(),
    };

    const updated = await updateStudentSchemaResilient(student.id, {
      custom_fields: updatedCustom,
    });

    const [count, signedResume, certUrls] = await Promise.all([
      getStudentAppCount(student.id),
      signResumeUrl(updated.resume_storage_path),
      signStudentCertUrls(updated.custom_fields),
    ]);

    return sendSuccess(
      res,
      mapStudentRecord(updated, updated.user_profiles, count, signedResume, certUrls),
      `${kind === 'tenth' ? '10th' : '12th'} certificate PDF uploaded`
    );
  })
);

studentsRouter.get(
  '/me/notifications',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (!student) return sendSuccess(res, []);

    const { data, error } = await supabaseAdmin
      .from('student_notifications')
      .select('*')
      .eq('student_id', student.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw badRequest(error.message);

    return sendSuccess(
      res,
      (data ?? []).map((n) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        category: n.category,
        driveId: n.drive_id ?? undefined,
        isRead: Boolean(n.is_read),
        createdAt: n.created_at,
      }))
    );
  })
);

studentsRouter.patch(
  '/me/notifications/:id/read',
  requireAuth,
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: student } = await supabaseAdmin
      .from('students')
      .select('id')
      .eq('user_id', req.user!.userId)
      .maybeSingle();

    if (!student) throw notFound('Student not found');

    const { data, error } = await supabaseAdmin
      .from('student_notifications')
      .update({ is_read: true })
      .eq('id', String(req.params.id))
      .eq('student_id', student.id)
      .select('*')
      .maybeSingle();

    if (error || !data) throw notFound('Notification not found');
    return sendSuccess(res, { id: data.id, isRead: true });
  })
);

// Admin student endpoints — Excel template, upload & bulk MUST be defined before /:id
studentsRouter.get(
  '/template',
  requireAuth,
  requirePermission('students:read'),
  asyncHandler(async (_req, res) => {
    const structure = await getSystemStructureConfig();
    const workbookBuffer = await generateStudentTemplateWorkbook({
      batches: structure.batches,
      departments: structure.departments,
      customFields: structure.studentProfileFields,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="connectx-student-directory-template.xlsx"');
    return res.send(workbookBuffer);
  })
);

async function upsertDirectoryStudent(
  rowInput: {
    rollNumber: string;
    fullName: string;
    email?: string;
    batch?: string;
    department?: string;
    section?: string;
    phone?: string;
    cgpa?: number;
    activeBacklogs?: number;
    tenthPercent?: number;
    twelfthPercent?: number;
    skills?: string[];
    githubUrl?: string;
    linkedinUrl?: string;
    customFields?: Record<string, unknown>;
    password?: string;
  },
  options: {
    validBatches: string[];
    defaultBatch: string;
    defaultDepartment: string;
    overrideBatch: boolean;
    actorId: string;
    autoVerify?: boolean;
  }
): Promise<'created' | 'updated'> {
  const normalizedRoll = rowInput.rollNumber.trim().toUpperCase();
  if (!normalizedRoll || !rowInput.fullName?.trim()) {
    throw new Error('rollNumber and fullName are required');
  }

  const chosenBatch = options.overrideBatch
    ? options.defaultBatch
    : normalizeBatchCohort(rowInput.batch, options.validBatches, options.defaultBatch);
  const chosenDept = (rowInput.department || options.defaultDepartment).trim();

  const { data: existingByRoll } = await supabaseAdmin
    .from('students')
    .select('id, user_id, custom_fields')
    .eq('roll_number', normalizedRoll)
    .maybeSingle();

  const mergedCustom = {
    ...(existingByRoll?.custom_fields && typeof existingByRoll.custom_fields === 'object'
      ? existingByRoll.custom_fields
      : {}),
    ...(rowInput.customFields ?? {}),
  };

  if (existingByRoll) {
    await supabaseAdmin
      .from('user_profiles')
      .update({
        full_name: rowInput.fullName.trim(),
        avatar_initials: computeInitials(rowInput.fullName),
        department: chosenDept,
      })
      .eq('id', existingByRoll.user_id);

    const patch: Record<string, unknown> = {
      batch: chosenBatch,
      branch: chosenDept,
      department: chosenDept,
    };
    if (rowInput.section !== undefined) patch.section = rowInput.section.trim();
    if (rowInput.phone !== undefined) patch.phone = rowInput.phone.trim();
    if (rowInput.cgpa !== undefined) patch.cgpa = rowInput.cgpa;
    if (rowInput.activeBacklogs !== undefined) patch.active_backlogs = rowInput.activeBacklogs;
    if (rowInput.tenthPercent !== undefined) patch.tenth_percent = rowInput.tenthPercent;
    if (rowInput.twelfthPercent !== undefined) patch.twelfth_percent = rowInput.twelfthPercent;
    if (rowInput.skills !== undefined) patch.skills = rowInput.skills;
    if (rowInput.githubUrl !== undefined) patch.github_url = rowInput.githubUrl;
    if (rowInput.linkedinUrl !== undefined) patch.linkedin_url = rowInput.linkedinUrl;
    if (Object.keys(mergedCustom).length > 0) patch.custom_fields = mergedCustom;

    await updateStudentSchemaResilient(existingByRoll.id, patch);

    if (rowInput.password && rowInput.password.length >= 6) {
      await supabaseAdmin.auth.admin
        .updateUserById(existingByRoll.user_id, { password: rowInput.password })
        .catch(() => {});
    }
    return 'updated';
  }

  const normalizedEmail = (
    rowInput.email?.trim() || `${normalizedRoll.toLowerCase()}@universalai.in`
  ).toLowerCase();

  if (!z.string().email().safeParse(normalizedEmail).success) {
    throw new Error(`Invalid student email address: ${normalizedEmail}`);
  }
  for (const urlVal of [rowInput.githubUrl, rowInput.linkedinUrl]) {
    if (urlVal && urlVal.trim() && !/^https?:\/\//i.test(urlVal.trim())) {
      throw new Error(`Profile link must start with http:// or https://`);
    }
  }

  const { data: existingEmailProfile } = await supabaseAdmin
    .from('user_profiles')
    .select('id')
    .eq('email', normalizedEmail)
    .maybeSingle();

  if (existingEmailProfile) {
    throw new Error(`Email ${normalizedEmail} belongs to another user`);
  }

  const tempPassword =
    rowInput.password && rowInput.password.length >= 6
      ? rowInput.password
      : generateTempPassword();

  const { data: authCreated, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: normalizedEmail,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name: rowInput.fullName.trim(), role: 'student' },
  });

  if (authErr || !authCreated.user) {
    throw new Error(authErr?.message || `Auth provisioning failed for ${normalizedEmail}`);
  }

  const userId = authCreated.user.id;
  const { error: profErr } = await supabaseAdmin.from('user_profiles').insert({
    id: userId,
    email: normalizedEmail,
    full_name: rowInput.fullName.trim(),
    role: 'student',
    department: chosenDept,
    designation: 'Student',
    avatar_initials: computeInitials(rowInput.fullName),
    created_by: options.actorId,
  });

  if (profErr) {
    await supabaseAdmin.auth.admin.deleteUser(userId).catch(() => {});
    throw new Error(profErr.message);
  }

  const { error: stuErr } = await insertStudentSchemaResilient({
    user_id: userId,
    roll_number: normalizedRoll,
    phone: rowInput.phone ?? '',
    batch: chosenBatch,
    branch: chosenDept,
    department: chosenDept,
    section: rowInput.section ?? '',
    degree: 'B.Tech',
    university: 'Universal AI University',
    cgpa: rowInput.cgpa ?? 0,
    active_backlogs: rowInput.activeBacklogs ?? 0,
    tenth_percent: rowInput.tenthPercent ?? 0,
    twelfth_percent: rowInput.twelfthPercent ?? 0,
    skills: rowInput.skills ?? [],
    linkedin_url: rowInput.linkedinUrl ?? null,
    github_url: rowInput.githubUrl ?? null,
    custom_fields: mergedCustom,
    verification_status: options.autoVerify === false ? 'pending' : 'verified',
    verified_by: options.autoVerify === false ? null : options.actorId,
    verified_at: options.autoVerify === false ? null : new Date().toISOString(),
    placement_status: 'unplaced',
  });

  if (stuErr) {
    await supabaseAdmin.auth.admin.deleteUser(userId).catch(() => {});
    throw new Error(stuErr.message);
  }

  return 'created';
}

studentsRouter.post(
  '/bulk',
  requireAuth,
  requirePermission('students:write'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      students: z.array(z.record(z.string(), z.unknown())).min(1).max(5000),
      targetBatch: z.string().optional(),
      defaultDepartment: z.string().optional(),
      overrideBatch: z.boolean().default(false),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid bulk import payload (expected 1 to 5000 student rows)');
    }

    const [structure, policyRes] = await Promise.all([
      getSystemStructureConfig(),
      supabaseAdmin.from('platform_settings').select('auto_verify_cgpa_from_erp').eq('id', 1).maybeSingle(),
    ]);
    const autoVerifyImports = policyRes.data?.auto_verify_cgpa_from_erp !== false;
    const defaultBatch = normalizeBatchCohort(
      parsed.data.targetBatch,
      structure.batches,
      structure.batches[0]
    );
    const defaultDepartment = parsed.data.defaultDepartment?.trim() || structure.departments[0] || 'Computer Science & AI';

    let createdCount = 0;
    let updatedCount = 0;
    const errors: Array<{ row: number; rollNumber?: string; message: string }> = [];
    const seenRolls = new Set<string>();
    const validQueue: Array<{ rowNum: number; roll: string; item: Record<string, any> }> = [];

    for (let i = 0; i < parsed.data.students.length; i += 1) {
      const r = parsed.data.students[i];
      const roll = String(r.rollNumber ?? r.roll_number ?? '').trim().toUpperCase();
      if (!roll) {
        errors.push({ row: i + 1, message: 'Missing rollNumber' });
        continue;
      }
      if (seenRolls.has(roll)) {
        errors.push({ row: i + 1, rollNumber: roll, message: `Duplicate roll number ${roll} in batch` });
        continue;
      }
      seenRolls.add(roll);
      validQueue.push({ rowNum: i + 1, roll, item: r });
    }

    const optNum = (raw: unknown, min: number, max: number, label: string): number | undefined => {
      if (raw === undefined || raw === null || String(raw).trim() === '') return undefined;
      const parsedNum = Number(raw);
      if (!Number.isFinite(parsedNum) || parsedNum < min || parsedNum > max) {
        throw new Error(`${label} must be between ${min} and ${max}`);
      }
      return parsedNum;
    };

    await processWithConcurrency(validQueue, 8, async ({ rowNum, roll, item: r }) => {
      try {
        const cgpa = optNum(r.cgpa, 0, 10, 'CGPA');
        const activeBacklogs = optNum(r.activeBacklogs, 0, 50, 'Active backlogs');
        const tenthPercent = optNum(r.tenthPercent, 0, 100, '10th %');
        const twelfthPercent = optNum(r.twelfthPercent, 0, 100, '12th %');

        const result = await upsertDirectoryStudent(
          {
            rollNumber: roll,
            fullName: String(r.fullName ?? r.full_name ?? r.name ?? '').trim(),
            email: r.email ? String(r.email) : undefined,
            batch: r.batch ? String(r.batch) : undefined,
            department: r.department ? String(r.department) : r.branch ? String(r.branch) : undefined,
            section: r.section ? String(r.section) : undefined,
            phone: r.phone ? String(r.phone) : undefined,
            cgpa,
            activeBacklogs: activeBacklogs !== undefined ? Math.trunc(activeBacklogs) : undefined,
            tenthPercent,
            twelfthPercent,
            skills: Array.isArray(r.skills) ? r.skills.map(String) : undefined,
            githubUrl: r.githubUrl ? String(r.githubUrl) : undefined,
            linkedinUrl: r.linkedinUrl ? String(r.linkedinUrl) : undefined,
            customFields:
              r.customFields && typeof r.customFields === 'object'
                ? (r.customFields as Record<string, unknown>)
                : undefined,
            password: r.password ? String(r.password) : undefined,
          },
          {
            validBatches: structure.batches,
            defaultBatch,
            defaultDepartment,
            overrideBatch: parsed.data.overrideBatch,
            actorId: req.user!.userId,
            autoVerify: autoVerifyImports,
          }
        );
        if (result === 'created') createdCount += 1;
        else updatedCount += 1;
      } catch (err) {
        errors.push({
          row: rowNum,
          rollNumber: roll,
          message: err instanceof Error ? err.message : 'Import failed',
        });
      }
    });

    publishRealtimeEvent('directory_changed', { targetBatch: defaultBatch, createdCount, updatedCount });
    await recordAuditLog(req.user, 'STUDENTS_BULK_IMPORTED', `batch:${defaultBatch}`, {
      createdCount,
      updatedCount,
      failedCount: errors.length,
    });

    return sendSuccess(
      res,
      {
        targetBatch: defaultBatch,
        createdCount,
        updatedCount,
        failedCount: errors.length,
        errors,
      },
      `Processed ${createdCount + updatedCount} students (${errors.length} failed)`
    );
  })
);

studentsRouter.post(
  '/upload',
  requireAuth,
  requirePermission('students:write'),
  spreadsheetUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw badRequest('Spreadsheet (.xlsx or .csv) file is required', 'FILE_REQUIRED');
    }

    const [structure, policyRes] = await Promise.all([
      getSystemStructureConfig(),
      supabaseAdmin.from('platform_settings').select('auto_verify_cgpa_from_erp').eq('id', 1).maybeSingle(),
    ]);
    const autoVerifyImports = policyRes.data?.auto_verify_cgpa_from_erp !== false;
    const rawTargetBatch = String(req.body.targetBatch ?? req.body.target_year ?? '').trim();
    const overrideBatch = String(req.body.overrideBatch ?? req.body.override_year ?? 'true') === 'true';
    const defaultDepartment =
      String(req.body.defaultDepartment ?? '').trim() ||
      structure.departments[0] ||
      'Computer Science & AI';

    const defaultBatch = normalizeBatchCohort(rawTargetBatch, structure.batches, structure.batches[0]);
    const parsedRows = await parseSpreadsheetToStudentRows(req.file.buffer, structure.studentProfileFields);

    if (parsedRows.length === 0) {
      throw badRequest('No valid student rows found in uploaded file');
    }
    if (parsedRows.length > 5000) {
      throw badRequest('Excel/CSV upload exceeds maximum of 5000 student rows per import', 'ROW_LIMIT_EXCEEDED');
    }

    let createdCount = 0;
    let updatedCount = 0;
    const errors: Array<{ row: number; rollNumber?: string; message: string }> = [];
    const seenRolls = new Set<string>();
    const validUploadQueue: typeof parsedRows = [];

    for (const row of parsedRows) {
      if (!row.rollNumber || !row.fullName) {
        errors.push({ row: row.rowNumber, rollNumber: row.rollNumber, message: 'Missing roll_number or full_name' });
        continue;
      }
      if (seenRolls.has(row.rollNumber)) {
        errors.push({ row: row.rowNumber, rollNumber: row.rollNumber, message: `Duplicate roll ${row.rollNumber}` });
        continue;
      }
      seenRolls.add(row.rollNumber);
      validUploadQueue.push(row);
    }

    await processWithConcurrency(validUploadQueue, 8, async (row) => {
      try {
        if (row.rowErrors && row.rowErrors.length > 0) {
          throw new Error(row.rowErrors.join('; '));
        }
        if (row.cgpa !== undefined && (row.cgpa < 0 || row.cgpa > 10)) {
          throw new Error('CGPA must be between 0 and 10');
        }
        if (row.activeBacklogs !== undefined && (row.activeBacklogs < 0 || row.activeBacklogs > 50)) {
          throw new Error('Active backlogs must be between 0 and 50');
        }
        if (row.tenthPercent !== undefined && (row.tenthPercent < 0 || row.tenthPercent > 100)) {
          throw new Error('10th % must be between 0 and 100');
        }
        if (row.twelfthPercent !== undefined && (row.twelfthPercent < 0 || row.twelfthPercent > 100)) {
          throw new Error('12th % must be between 0 and 100');
        }
        const result = await upsertDirectoryStudent(row, {
          validBatches: structure.batches,
          defaultBatch,
          defaultDepartment,
          overrideBatch,
          actorId: req.user!.userId,
          autoVerify: autoVerifyImports,
        });
        if (result === 'created') createdCount += 1;
        else updatedCount += 1;
      } catch (err) {
        errors.push({
          row: row.rowNumber,
          rollNumber: row.rollNumber,
          message: err instanceof Error ? err.message : 'Row import failed',
        });
      }
    });

    publishRealtimeEvent('directory_changed', { targetBatch: defaultBatch, createdCount, updatedCount });
    await recordAuditLog(req.user, 'STUDENTS_EXCEL_IMPORTED', `batch:${defaultBatch}`, {
      filename: req.file.originalname,
      overrideBatch,
      createdCount,
      updatedCount,
      failedCount: errors.length,
    });

    return sendSuccess(
      res,
      {
        targetBatch: defaultBatch,
        createdCount,
        updatedCount,
        failedCount: errors.length,
        errors,
      },
      `Imported ${createdCount + updatedCount} students into ${defaultBatch}`
    );
  })
);

async function fetchFilteredStudents(req: Request) {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const batch = typeof req.query.batch === 'string' ? req.query.batch : '';
  const department = typeof req.query.department === 'string' ? req.query.department : '';
  const verificationStatus = typeof req.query.verificationStatus === 'string' ? req.query.verificationStatus : '';
  const placementStatus = typeof req.query.placementStatus === 'string' ? req.query.placementStatus : '';

  let query = supabaseAdmin
    .from('students')
    .select('*, user_profiles!students_user_id_fkey(*)')
    .order('roll_number', { ascending: true });

  if (batch && batch !== 'ALL') query = query.eq('batch', batch);
  if (verificationStatus && verificationStatus !== 'ALL') {
    query = query.eq('verification_status', verificationStatus);
  }
  if (placementStatus && placementStatus !== 'ALL') {
    query = query.eq('placement_status', placementStatus);
  }

  const [{ data, error }, appCountMap] = await Promise.all([query, getAppCountMap()]);
  if (error) throw badRequest(error.message);

  const rows = data ?? [];
  const allDocPaths = rows.flatMap((r) => {
    const cf = r.custom_fields && typeof r.custom_fields === 'object' ? (r.custom_fields as Record<string, unknown>) : {};
    return [
      r.resume_storage_path,
      typeof cf.tenthCertificateStoragePath === 'string' ? cf.tenthCertificateStoragePath : null,
      typeof cf.twelfthCertificateStoragePath === 'string' ? cf.twelfthCertificateStoragePath : null,
    ];
  });
  const signedMap = await signResumeMap(allDocPaths);

  let items = rows.map((row) => {
    const cf = row.custom_fields && typeof row.custom_fields === 'object' ? (row.custom_fields as Record<string, unknown>) : {};
    const tenthPath = typeof cf.tenthCertificateStoragePath === 'string' ? cf.tenthCertificateStoragePath : null;
    const twelfthPath = typeof cf.twelfthCertificateStoragePath === 'string' ? cf.twelfthCertificateStoragePath : null;
    return mapStudentRecord(
      row,
      row.user_profiles,
      appCountMap.get(row.id) ?? 0,
      row.resume_storage_path ? signedMap.get(row.resume_storage_path) ?? null : null,
      {
        tenthCertificateUrl: tenthPath ? signedMap.get(tenthPath) ?? null : null,
        twelfthCertificateUrl: twelfthPath ? signedMap.get(twelfthPath) ?? null : null,
      }
    );
  });

  if (department && department !== 'ALL') {
    items = items.filter(
      (s) =>
        s.department.toLowerCase() === department.toLowerCase() ||
        s.branch.toLowerCase() === department.toLowerCase()
    );
  }

  if (search) {
    items = items.filter(
      (s) =>
        s.fullName.toLowerCase().includes(search) ||
        s.rollNumber.toLowerCase().includes(search) ||
        s.email.toLowerCase().includes(search) ||
        (s.section && s.section.toLowerCase().includes(search)) ||
        s.department.toLowerCase().includes(search) ||
        s.skills.some((sk: string) => sk.toLowerCase().includes(search))
    );
  }

  return items;
}

// Admin student list
studentsRouter.get(
  '/',
  requireAuth,
  requirePermission('students:read'),
  asyncHandler(async (req, res) => {
    const items = await fetchFilteredStudents(req);
    return sendSuccess(res, items);
  })
);

studentsRouter.get(
  '/export',
  requireAuth,
  requirePermission('students:export'),
  asyncHandler(async (req, res) => {
    const items = await fetchFilteredStudents(req);
    const headers = [
      'Roll Number',
      'Full Name',
      'Email',
      'Batch',
      'Department',
      'Section',
      'CGPA',
      'Active Backlogs',
      '10th %',
      '12th %',
      'Verification Status',
      'Placement Status',
      'Placed Company',
      'Placed Package (LPA)',
    ];
    const csvRows = items.map((s) =>
      [
        s.rollNumber,
        s.fullName,
        s.email,
        s.batch,
        s.department,
        s.section ?? '',
        s.cgpa,
        s.activeBacklogs,
        s.tenthPercent,
        s.twelfthPercent,
        s.verificationStatus,
        s.placementStatus,
        s.placedCompanyName ?? '',
        s.placedPackageLpa ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = `\uFEFF${[headers.join(','), ...csvRows].join('\n')}`;
    await recordAuditLog(req.user, 'STUDENTS_CSV_EXPORTED', `count:${items.length}`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="connectx_students_directory.csv"');
    return res.send(csv);
  })
);

studentsRouter.get(
  '/:id',
  requireAuth,
  requirePermission('students:read'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: row, error } = await supabaseAdmin
      .from('students')
      .select('*, user_profiles!students_user_id_fkey(*)')
      .eq('id', String(req.params.id))
      .maybeSingle();

    if (error || !row) throw notFound('Student record not found');

    const [count, signedResume, certUrls] = await Promise.all([
      getStudentAppCount(row.id),
      signResumeUrl(row.resume_storage_path),
      signStudentCertUrls(row.custom_fields),
    ]);

    return sendSuccess(res, mapStudentRecord(row, row.user_profiles, count, signedResume, certUrls));
  })
);

studentsRouter.post(
  '/',
  requireAuth,
  requirePermission('students:write'),
  asyncHandler(async (req, res) => {
    const parsed = CreateStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid student payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const input = parsed.data;
    if (input.verificationStatus !== 'pending' && !hasPermission(req.user!.role, 'students:verify')) {
      throw forbidden('Missing permission: students:verify', 'FORBIDDEN');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const normalizedRoll = input.rollNumber.trim().toUpperCase();

    const [{ data: existingEmail }, { data: existingRoll }] = await Promise.all([
      supabaseAdmin.from('user_profiles').select('id').eq('email', normalizedEmail).maybeSingle(),
      supabaseAdmin.from('students').select('id').eq('roll_number', normalizedRoll).maybeSingle(),
    ]);

    if (existingEmail) throw conflict(`Email ${normalizedEmail} already exists`, 'EMAIL_EXISTS');
    if (existingRoll) throw conflict(`Roll number ${normalizedRoll} already exists`, 'ROLL_EXISTS');

    const structure = await getSystemStructureConfig();
    const chosenBatch = normalizeBatchCohort(input.batch, structure.batches, structure.batches[0]);
    const chosenDept = (input.department || input.branch || structure.departments[0] || 'Computer Science & AI').trim();

    const tempPassword = input.password ?? generateTempPassword();
    const { data: authCreated, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: input.fullName, role: 'student' },
    });

    if (authErr || !authCreated.user) {
      throw badRequest(authErr?.message || 'Failed to provision student auth account');
    }

    const userId = authCreated.user.id;
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from('user_profiles')
      .insert({
        id: userId,
        email: normalizedEmail,
        full_name: input.fullName.trim(),
        role: 'student',
        department: chosenDept,
        designation: 'Student',
        avatar_initials: computeInitials(input.fullName),
      })
      .select('*')
      .single();

    if (profileErr) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw badRequest(profileErr.message);
    }

    const { data: student, error: studentErr } = await insertStudentSchemaResilient({
      user_id: userId,
      roll_number: normalizedRoll,
      phone: input.phone,
      batch: chosenBatch,
      branch: chosenDept,
      department: chosenDept,
      section: input.section ?? '',
      degree: input.degree,
      university: input.university,
      cgpa: input.cgpa,
      active_backlogs: input.activeBacklogs,
      tenth_percent: input.tenthPercent,
      twelfth_percent: input.twelfthPercent,
      skills: input.skills,
      projects_count: input.projectsCount,
      certifications_count: input.certificationsCount,
      linkedin_url: input.linkedinUrl ?? null,
      github_url: input.githubUrl ?? null,
      custom_fields: input.customFields ?? {},
      profile_pic_url: input.profilePicUrl ?? null,
      resume_storage_path: input.resumeUrl ?? null,
      verification_status: input.verificationStatus,
      verified_by: input.verificationStatus === 'verified' ? req.user!.userId : null,
      verified_at: input.verificationStatus === 'verified' ? new Date().toISOString() : null,
      placement_status: input.placementStatus,
      placed_company_name: input.placedCompanyName ?? null,
      placed_package_lpa: input.placedPackageLpa ?? null,
    });

    if (studentErr || !student) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw badRequest(studentErr?.message || 'Failed to create student record');
    }

    publishRealtimeEvent('directory_changed', { batch: chosenBatch });
    await recordAuditLog(req.user, 'STUDENT_CREATED', `student:${normalizedRoll}`);
    return sendCreated(res, mapStudentRecord(student, profile, 0), 'Student record created');
  })
);

studentsRouter.patch(
  '/:id/verify',
  requireAuth,
  requirePermission('students:verify'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({ verificationStatus: z.enum(['verified', 'pending', 'flagged']) });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid verificationStatus');

    const studentId = String(req.params.id);
    const { data: updated, error } = await supabaseAdmin
      .from('students')
      .update({
        verification_status: parsed.data.verificationStatus,
        verified_by: req.user!.userId,
        verified_at: new Date().toISOString(),
      })
      .eq('id', studentId)
      .select('*, user_profiles!students_user_id_fkey(*)')
      .maybeSingle();

    if (error || !updated) throw notFound('Student record not found');

    const [count, signedResume, certUrls] = await Promise.all([
      getStudentAppCount(studentId),
      signResumeUrl(updated.resume_storage_path),
      signStudentCertUrls(updated.custom_fields),
    ]);

    await recordAuditLog(
      req.user,
      `STUDENT_VERIFICATION_${parsed.data.verificationStatus.toUpperCase()}`,
      `student:${updated.roll_number}`
    );
    if (parsed.data.verificationStatus === 'verified') {
      await supabaseAdmin
        .from('student_notifications')
        .insert({
          student_id: studentId,
          title: 'Enrollment Approved — Welcome to ConnectX!',
          message: `Your enrollment for ${updated.batch} (${updated.department || updated.branch}) has been approved by the Placement Cell Admin.`,
          category: 'Account',
        })
        .then(() => undefined, () => undefined);
    }
    publishRealtimeEvent('directory_changed', {
      studentId,
      verificationStatus: parsed.data.verificationStatus,
    });

    return sendSuccess(
      res,
      mapStudentRecord(updated, updated.user_profiles, count, signedResume, certUrls),
      'Verification status updated'
    );
  })
);

studentsRouter.patch(
  '/:id',
  requireAuth,
  requirePermission('students:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const parsed = UpdateStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid student update payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const studentId = String(req.params.id);
    const { data: existing } = await supabaseAdmin
      .from('students')
      .select('id, user_id, roll_number, batch, custom_fields')
      .eq('id', studentId)
      .maybeSingle();

    if (!existing) throw notFound('Student record not found');

    const p = parsed.data;
    if (p.verificationStatus !== undefined && !hasPermission(req.user!.role, 'students:verify')) {
      throw forbidden('Missing permission: students:verify', 'FORBIDDEN');
    }

    const structure = await getSystemStructureConfig();

    if (p.fullName) {
      const { error: nameErr } = await supabaseAdmin
        .from('user_profiles')
        .update({
          full_name: p.fullName.trim(),
          avatar_initials: computeInitials(p.fullName),
        })
        .eq('id', existing.user_id);
      if (nameErr) throw badRequest(nameErr.message);
    }

    const patch: Record<string, unknown> = {};
    if (p.phone !== undefined) patch.phone = p.phone;
    if (p.batch !== undefined) {
      patch.batch = normalizeBatchCohort(p.batch, structure.batches, existing.batch);
    }
    if (p.department !== undefined || p.branch !== undefined) {
      const deptVal = (p.department ?? p.branch ?? '').trim();
      patch.branch = deptVal;
      patch.department = deptVal;
    }
    if (p.section !== undefined) patch.section = p.section.trim();
    if (p.degree !== undefined) patch.degree = p.degree;
    if (p.university !== undefined) patch.university = p.university;
    if (p.cgpa !== undefined) patch.cgpa = p.cgpa;
    if (p.activeBacklogs !== undefined) patch.active_backlogs = p.activeBacklogs;
    if (p.tenthPercent !== undefined) patch.tenth_percent = p.tenthPercent;
    if (p.twelfthPercent !== undefined) patch.twelfth_percent = p.twelfthPercent;
    if (p.skills !== undefined) patch.skills = p.skills;
    if (p.projectsCount !== undefined) patch.projects_count = p.projectsCount;
    if (p.certificationsCount !== undefined) patch.certifications_count = p.certificationsCount;
    if (p.linkedinUrl !== undefined) patch.linkedin_url = p.linkedinUrl;
    if (p.githubUrl !== undefined) patch.github_url = p.githubUrl;
    if (p.customFields !== undefined) {
      patch.custom_fields = {
        ...(existing.custom_fields && typeof existing.custom_fields === 'object' ? existing.custom_fields : {}),
        ...p.customFields,
      };
    }
    if (p.profilePicUrl !== undefined) patch.profile_pic_url = p.profilePicUrl;
    if (p.resumeUrl !== undefined) patch.resume_storage_path = p.resumeUrl;
    if (p.verificationStatus !== undefined) {
      patch.verification_status = p.verificationStatus;
      patch.verified_by = req.user!.userId;
      patch.verified_at = new Date().toISOString();
    }
    if (p.placementStatus !== undefined) {
      patch.placement_status = p.placementStatus;
      if (p.placementStatus === 'unplaced' || p.placementStatus === 'opted_out') {
        patch.placed_company_name = null;
        patch.placed_package_lpa = null;
      }
    }
    if (p.placedCompanyName !== undefined && p.placementStatus !== 'unplaced' && p.placementStatus !== 'opted_out') {
      patch.placed_company_name = p.placedCompanyName;
    }
    if (p.placedPackageLpa !== undefined && p.placementStatus !== 'unplaced' && p.placementStatus !== 'opted_out') {
      patch.placed_package_lpa = p.placedPackageLpa;
    }

    let updated: any = null;
    if (Object.keys(patch).length > 0) {
      updated = await updateStudentSchemaResilient(existing.id, patch);
    } else {
      const { data } = await supabaseAdmin
        .from('students')
        .select('*, user_profiles!students_user_id_fkey(*)')
        .eq('id', existing.id)
        .single();
      updated = data;
    }

    const [count, signedResume, certUrls] = await Promise.all([
      getStudentAppCount(existing.id),
      signResumeUrl(updated.resume_storage_path),
      signStudentCertUrls(updated.custom_fields),
    ]);

    publishRealtimeEvent('directory_changed', { studentId: existing.id });
    await recordAuditLog(req.user, 'STUDENT_UPDATED', `student:${existing.roll_number}`);
    return sendSuccess(
      res,
      mapStudentRecord(updated, updated.user_profiles, count, signedResume, certUrls),
      'Student updated'
    );
  })
);

studentsRouter.post(
  '/:id/password',
  requireAuth,
  requirePermission('students:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const Schema = z.object({
      password: z.string().min(6, 'Password must be at least 6 characters'),
    });
    const parsed = Schema.safeParse(req.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message || 'Valid password required');

    const studentId = String(req.params.id);
    const { data: existing } = await supabaseAdmin
      .from('students')
      .select('id, user_id, roll_number')
      .eq('id', studentId)
      .maybeSingle();

    if (!existing) throw notFound('Student record not found');

    const { error } = await supabaseAdmin.auth.admin.updateUserById(existing.user_id, {
      password: parsed.data.password,
    });
    if (error) throw badRequest(error.message);

    await recordAuditLog(req.user, 'STUDENT_PASSWORD_RESET', `student:${existing.roll_number}`);
    return sendSuccess(res, { reset: true }, 'Student password updated');
  })
);

studentsRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('students:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const studentId = String(req.params.id);
    const { data: existing } = await supabaseAdmin
      .from('students')
      .select('id, user_id, roll_number')
      .eq('id', studentId)
      .maybeSingle();

    if (!existing) throw notFound('Student record not found');

    const { error } = await supabaseAdmin.from('students').delete().eq('id', studentId);
    if (error) throw badRequest(error.message);

    await supabaseAdmin.auth.admin.deleteUser(existing.user_id).catch(() => {});
    await recordAuditLog(req.user, 'STUDENT_DELETED', `student:${existing.roll_number}`);
    return res.status(204).send();
  })
);
