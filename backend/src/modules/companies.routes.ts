import { Router } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../config/supabase.js';
import { recordAuditLog, requireAuth, requirePermission } from '../middleware/auth.middleware.js';
import { validateUuidParam } from '../middleware/validateUuid.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { mapCompany } from '../utils/mappers.js';
import { asyncHandler, sendCreated, sendSuccess } from '../utils/response.js';
import {
  readMediaFallbackMap,
  SafeMediaUriSchema,
  writeMediaFallbackEntry,
} from './operations.routes.js';

export const companiesRouter = Router();

const CreateCompanySchema = z.object({
  name: z.string().min(1),
  industry: z.string().min(1),
  tier: z.enum(['dream', 'super_dream', 'core', 'startup']),
  website: z
    .string()
    .trim()
    .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Website must start with http:// or https://')
    .optional()
    .default(''),
  hqLocation: z.string().optional().default(''),
  hrContactName: z.string().optional().default(''),
  hrContactEmail: z
    .string()
    .trim()
    .email('Invalid HR contact email')
    .or(z.literal(''))
    .optional()
    .default(''),
  hrContactPhone: z.string().optional().default(''),
  mouSigned: z.boolean().default(false),
  status: z.enum(['active', 'onboarding', 'archived']).default('onboarding'),
  avgCtcLpa: z.coerce.number().min(0).default(0),
  logoUrl: SafeMediaUriSchema,
  notes: z.string().optional(),
});

const UpdateCompanySchema = CreateCompanySchema.partial();

companiesRouter.get(
  '/',
  requireAuth,
  requirePermission('companies:read'),
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const tier = typeof req.query.tier === 'string' ? req.query.tier : '';

    let query = supabaseAdmin.from('companies').select('*').order('created_at', { ascending: false });
    if (tier && tier !== 'ALL') {
      query = query.eq('tier', tier);
    }

    const [{ data: companies, error }, { data: statsRows }, logoFallback] = await Promise.all([
      query,
      supabaseAdmin.from('company_summary_stats').select('*'),
      readMediaFallbackMap('media_fallback_companies'),
    ]);

    if (error) throw badRequest(error.message);

    const statsMap = new Map<string, { total_drives_count: number; total_hires_count: number }>();
    for (const st of statsRows ?? []) {
      statsMap.set(st.company_id, st);
    }

    let items = (companies ?? []).map((row) =>
      mapCompany(row, statsMap.get(row.id), logoFallback[row.id]?.imageUrl)
    );
    if (search) {
      items = items.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.industry.toLowerCase().includes(search) ||
          c.hqLocation.toLowerCase().includes(search)
      );
    }

    return sendSuccess(res, items);
  })
);

companiesRouter.post(
  '/',
  requireAuth,
  requirePermission('companies:write'),
  asyncHandler(async (req, res) => {
    const parsed = CreateCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid company payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const c = parsed.data;
    const cleanLogo = c.logoUrl?.trim() || undefined;
    const insertPayload: Record<string, unknown> = {
      name: c.name.trim(),
      industry: c.industry.trim(),
      tier: c.tier,
      website: c.website,
      hq_location: c.hqLocation,
      hr_contact_name: c.hrContactName,
      hr_contact_email: c.hrContactEmail,
      hr_contact_phone: c.hrContactPhone,
      mou_signed: c.mouSigned,
      status: c.status,
      avg_ctc_lpa: c.avgCtcLpa,
      notes: c.notes ?? null,
    };
    if (cleanLogo) {
      insertPayload.logo_url = cleanLogo;
    }

    let { data, error } = await supabaseAdmin
      .from('companies')
      .insert(insertPayload)
      .select('*')
      .single();

    let usedFallback = false;
    if (error && cleanLogo && error.message.includes('logo_url')) {
      delete insertPayload.logo_url;
      const retry = await supabaseAdmin.from('companies').insert(insertPayload).select('*').single();
      data = retry.data;
      error = retry.error;
      usedFallback = !retry.error && Boolean(retry.data);
    }

    if (error || !data) throw badRequest(error?.message || 'Failed to create company');
    if (usedFallback && cleanLogo) {
      await writeMediaFallbackEntry('media_fallback_companies', data.id, { imageUrl: cleanLogo });
    }

    await recordAuditLog(req.user, 'COMPANY_CREATED', `company:${data.name}`);
    return sendCreated(res, mapCompany(data, undefined, usedFallback ? cleanLogo : undefined), 'Company added');
  })
);

companiesRouter.patch(
  '/:id',
  requireAuth,
  requirePermission('companies:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const parsed = UpdateCompanySchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest('Invalid company update payload', 'VALIDATION_ERROR', {
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const companyId = String(req.params.id);
    const p = parsed.data;
    const patch: Record<string, unknown> = {};
    if (p.name !== undefined) patch.name = p.name.trim();
    if (p.industry !== undefined) patch.industry = p.industry.trim();
    if (p.tier !== undefined) patch.tier = p.tier;
    if (p.website !== undefined) patch.website = p.website;
    if (p.hqLocation !== undefined) patch.hq_location = p.hqLocation;
    if (p.hrContactName !== undefined) patch.hr_contact_name = p.hrContactName;
    if (p.hrContactEmail !== undefined) patch.hr_contact_email = p.hrContactEmail;
    if (p.hrContactPhone !== undefined) patch.hr_contact_phone = p.hrContactPhone;
    if (p.mouSigned !== undefined) patch.mou_signed = p.mouSigned;
    if (p.status !== undefined) patch.status = p.status;
    if (p.avgCtcLpa !== undefined) patch.avg_ctc_lpa = p.avgCtcLpa;
    if (p.logoUrl !== undefined) patch.logo_url = p.logoUrl.trim() || null;
    if (p.notes !== undefined) patch.notes = p.notes;

    let data: any = null;
    let usedFallback = false;
    if (Object.keys(patch).length > 0) {
      let { data: updated, error } = await supabaseAdmin
        .from('companies')
        .update(patch)
        .eq('id', companyId)
        .select('*')
        .maybeSingle();
      if (error && p.logoUrl !== undefined && error.message.includes('logo_url')) {
        delete patch.logo_url;
        usedFallback = true;
        if (Object.keys(patch).length > 0) {
          const retry = await supabaseAdmin
            .from('companies')
            .update(patch)
            .eq('id', companyId)
            .select('*')
            .maybeSingle();
          updated = retry.data;
          error = retry.error;
        } else {
          const fetched = await supabaseAdmin.from('companies').select('*').eq('id', companyId).maybeSingle();
          updated = fetched.data;
          error = fetched.error;
        }
      }
      if (error) throw badRequest(error.message);
      data = updated;
    } else {
      const { data: fetched } = await supabaseAdmin.from('companies').select('*').eq('id', companyId).maybeSingle();
      data = fetched;
    }

    if (!data) throw notFound('Company not found');

    if (p.logoUrl !== undefined) {
      await writeMediaFallbackEntry(
        'media_fallback_companies',
        companyId,
        usedFallback ? { imageUrl: p.logoUrl.trim() || null } : null
      );
    }

    const [{ data: stats }, fallbackMap] = await Promise.all([
      supabaseAdmin.from('company_summary_stats').select('*').eq('company_id', data.id).maybeSingle(),
      readMediaFallbackMap('media_fallback_companies'),
    ]);

    await recordAuditLog(req.user, 'COMPANY_UPDATED', `company:${data.name}`);
    return sendSuccess(res, mapCompany(data, stats, fallbackMap[data.id]?.imageUrl), 'Company updated');
  })
);

companiesRouter.delete(
  '/:id',
  requireAuth,
  requirePermission('companies:write'),
  validateUuidParam('id'),
  asyncHandler(async (req, res) => {
    const { data: existing } = await supabaseAdmin
      .from('companies')
      .select('id, name')
      .eq('id', req.params.id)
      .maybeSingle();

    if (!existing) throw notFound('Company not found');

    const { data: compDrives } = await supabaseAdmin
      .from('placement_drives')
      .select('id')
      .eq('company_id', req.params.id);
    const compDriveIds = (compDrives ?? []).map((d) => d.id);
    if (compDriveIds.length > 0) {
      await supabaseAdmin.from('applications').delete().in('drive_id', compDriveIds);
    }

    const { error } = await supabaseAdmin.from('companies').delete().eq('id', req.params.id);
    if (error) throw badRequest(error.message);

    await writeMediaFallbackEntry('media_fallback_companies', String(req.params.id), null);
    await recordAuditLog(req.user, 'COMPANY_DELETED', `company:${existing.name}`);
    return res.status(204).send();
  })
);
