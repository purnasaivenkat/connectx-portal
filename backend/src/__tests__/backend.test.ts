import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { supabaseAdmin, supabaseAuthClient } from '../config/supabase.js';
import * as emailTransport from '../services/emailTransport.js';
import { evaluateStudentEligibility } from '../services/eligibilityService.js';
import {
  dispatchDailyDigestEmails,
  mapStageStatusToTrigger,
  notifyEligibleStudentsOfNewDrive,
  renderEmailTemplate,
} from '../services/notificationService.js';
import { purgeExpiredHackathons } from '../modules/operations.routes.js';
import { normalizeBatchCohort } from '../services/systemSettingsService.js';
import {
  generateStudentTemplateWorkbook,
  parseSpreadsheetToStudentRows,
} from '../utils/excelUpload.js';
import { assertPdfBuffer } from '../utils/pdfUpload.js';
import { hasPermission } from '../utils/permissions.js';
import { MemoryRateLimitStore } from '../utils/rateLimitStore.js';

afterEach(() => {
  vi.restoreAllMocks();
});

function mockAuthUser(role: 'super_admin' | 'faculty_viewer' | 'coordinator' | 'student', userId = '11111111-1111-1111-1111-111111111111') {
  vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
    data: { user: { id: userId, email: `${role}@universalai.in` } as any },
    error: null,
  });

  vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
    if (table === 'user_profiles') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: userId,
                email: `${role}@universalai.in`,
                full_name: `Test ${role}`,
                role,
                avatar_initials: 'TR',
                is_active: true,
                token_version: 1,
                permission_overrides: {},
              },
              error: null,
            }),
          }),
        }),
      } as any;
    }
    return {
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
        in: () => ({
          order: async () => ({ data: [], error: null }),
        }),
        order: async () => ({ data: [], error: null }),
      }),
      insert: async () => ({ data: null, error: null }),
    } as any;
  });
}

describe('Health, CORS & Error Envelopes', () => {
  it('returns 200 on /health and 404 envelope on unknown routes', async () => {
    const app = createApp();
    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.success).toBe(true);
    expect(healthRes.body.data.status).toBe('ok');

    const missingRes = await request(app).get('/api/v1/does-not-exist');
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.success).toBe(false);
    expect(missingRes.body.code).toBe('ROUTE_NOT_FOUND');
  });

  it('rejects unauthenticated requests with 401 MISSING_TOKEN across gateways', async () => {
    const app = createApp();
    for (const path of ['/api/v1/drives', '/api/v1/students/me', '/api/v1/companies', '/api/v1/emails/rules']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('MISSING_TOKEN');
    }
  });
});

describe('RBAC Gateway & UUID Validation', () => {
  it('blocks student role from admin endpoints with 403 STUDENT_ROLE_NOT_ALLOWED', async () => {
    mockAuthUser('student');
    const app = createApp();

    const companiesRes = await request(app)
      .get('/api/v1/companies')
      .set('Authorization', 'Bearer valid-student-jwt');
    expect(companiesRes.status).toBe(403);
    expect(companiesRes.body.code).toBe('STUDENT_ROLE_NOT_ALLOWED');

    const eligRes = await request(app)
      .get('/api/v1/drives/22222222-2222-2222-2222-222222222222/workspace')
      .set('Authorization', 'Bearer valid-student-jwt');
    expect(eligRes.status).toBe(403);
    expect(eligRes.body.code).toBe('STUDENT_ROLE_NOT_ALLOWED');
  });

  it('blocks read-only faculty_viewer from write operations and rejects malformed UUIDs with 400 INVALID_UUID', async () => {
    mockAuthUser('faculty_viewer');
    const app = createApp();

    const createDrive = await request(app)
      .post('/api/v1/drives')
      .set('Authorization', 'Bearer valid-faculty-jwt')
      .send({});
    expect(createDrive.status).toBe(403);
    expect(createDrive.body.code).toBe('FORBIDDEN');

    const badUuid = await request(app)
      .get('/api/v1/drives/not-a-uuid/workspace')
      .set('Authorization', 'Bearer valid-faculty-jwt');
    expect(badUuid.status).toBe(400);
    expect(badUuid.body.code).toBe('INVALID_UUID');
  });

  it('blocks coordinator from publishing drives without drives:publish permission', async () => {
    mockAuthUser('coordinator');
    const app = createApp();

    const publishRes = await request(app)
      .post('/api/v1/drives')
      .set('Authorization', 'Bearer valid-coord-jwt')
      .send({
        companyId: '11111111-1111-1111-1111-111111111111',
        title: 'SDE Slot',
        roleName: 'SDE',
        driveType: 'full_time',
        ctcDisplay: '12 LPA',
        ctcNumericLpa: 12,
        location: 'Mumbai',
        workMode: 'hybrid',
        status: 'open',
        applicationDeadline: '2027-01-10',
        driveDate: '2027-01-15',
        eligibility: { minCgpa: 7, maxBacklogs: 0, allowedBatches: ['2023-2027'], allowAlreadyPlaced: false },
        recruitmentStages: [{ stageName: 'Round 1', stageOrder: 1, stageType: 'online_assessment', isActive: true }],
      });
    expect(publishRes.status).toBe(403);
    expect(publishRes.body.code).toBe('FORBIDDEN');
  });
});

describe('PDF Validation & Shared Eligibility Engine', () => {
  it('rejects spoofed non-PDF buffers and accepts valid %PDF- headers', () => {
    expect(() =>
      assertPdfBuffer({ buffer: Buffer.from('not a pdf document'), originalname: 'fake.pdf' } as any)
    ).toThrow();
    expect(() =>
      assertPdfBuffer({ buffer: Buffer.from('%PDF-1.4\n...'), originalname: 'real.pdf' } as any)
    ).not.toThrow();
  });

  const driveRules = {
    min_cgpa: 7.5,
    max_backlogs: 0,
    min_tenth_percent: 75,
    min_twelfth_percent: 75,
    allowed_batches: ['2023-2027'],
    allow_already_placed: false,
  };

  it('evaluates eligible and ineligible students accurately across all criteria', () => {
    const pass = evaluateStudentEligibility(
      {
        batch: '2023-2027',
        cgpa: 8.2,
        active_backlogs: 0,
        tenth_percent: 88,
        twelfth_percent: 84,
        placement_status: 'unplaced',
      },
      driveRules
    );
    expect(pass.eligible).toBe(true);
    expect(pass.reasons).toHaveLength(0);

    const fail = evaluateStudentEligibility(
      {
        batch: '2024-2028',
        cgpa: 7.1,
        active_backlogs: 1,
        tenth_percent: 70,
        twelfth_percent: 72,
        placement_status: 'placed_dream',
      },
      driveRules
    );
    expect(fail.eligible).toBe(false);
    expect(fail.reasons.length).toBe(6);
  });
});

describe('RBAC Matrix & Email Template Helpers', () => {
  it('enforces admin permission matrix and renders templates safely', () => {
    expect(hasPermission('super_admin', 'settings:write')).toBe(true);
    expect(hasPermission('placement_officer', 'settings:write')).toBe(false);
    expect(hasPermission('faculty_viewer', 'drives:write')).toBe(false);
    expect(hasPermission('student', 'drives:read')).toBe(false);

    expect(
      renderEmailTemplate('Hi {{student_name}}, cleared {{round_name}} for {{company_name}}', {
        student_name: 'Riya',
        round_name: 'Technical Round 1',
        company_name: 'Acme',
      })
    ).toBe('Hi Riya, cleared Technical Round 1 for Acme');

    expect(mapStageStatusToTrigger('offer_released')).toBe('offer_released');
    expect(mapStageStatusToTrigger('passed')).toBe('round_passed');
  });

  it('supports permission overrides and blocks disabled accounts in requireAuth', async () => {
    expect(hasPermission('faculty_viewer', 'students:write', { grant: ['students:write'] })).toBe(true);
    expect(hasPermission('super_admin', 'settings:write', { revoke: ['settings:write'] })).toBe(false);

    vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'disabled-user', email: 'disabled@universalai.in' } as any },
      error: null,
    });
    vi.spyOn(supabaseAdmin, 'from').mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: 'disabled-user',
              email: 'disabled@universalai.in',
              full_name: 'Disabled Officer',
              role: 'placement_officer',
              is_active: false,
            },
            error: null,
          }),
        }),
      }),
    }) as any);

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/drives')
      .set('Authorization', 'Bearer some-jwt');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_DISABLED');
  });
});

describe('Dynamic Cohorts, System Config & Excel Template/Import', () => {
  it('normalizes configured cohorts while preserving legacy labels cleanly', () => {
    const valid = ['Batch 1', '1st Year', '2nd Year', 'MCA 2026'];
    expect(normalizeBatchCohort('batch 1', valid)).toBe('Batch 1');
    expect(normalizeBatchCohort('1st', valid)).toBe('1st Year');
    expect(normalizeBatchCohort('Legacy-2021', valid)).toBe('Legacy-2021');
    expect(normalizeBatchCohort('', valid, 'MCA 2026')).toBe('MCA 2026');
  });

  it('generates and parses formatted Excel (.xlsx) and CSV templates including custom profile fields', async () => {
    const customFields = [
      {
        key: 'githubUrl',
        label: 'GitHub Profile',
        section: 'Coding',
        fieldType: 'url' as const,
        required: false,
        enabled: true,
        isCore: true,
      },
      {
        key: 'hackerrankUrl',
        label: 'HackerRank Link',
        section: 'Coding',
        fieldType: 'url' as const,
        placeholder: 'https://hackerrank.com/profile/demo',
        required: false,
        enabled: true,
      },
    ];
    const buffer = await generateStudentTemplateWorkbook({
      batches: ['Batch 1', 'Batch 2'],
      departments: ['Computer Science & AI', 'Data Science'],
      customFields,
    });
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');

    const rows = await parseSpreadsheetToStudentRows(buffer, customFields);
    expect(rows.length).toBe(2);
    expect(rows[0].rollNumber).toBe('UAI2027CS101');
    expect(rows[0].batch).toBe('Batch 1');
    expect(rows[0].tenthPercent).toBe(88);
    expect(rows[0].twelfthPercent).toBe(86);
    expect(rows[0].activeBacklogs).toBe(0);
    expect(rows[0].customFields?.hackerrankUrl).toBe('https://hackerrank.com/profile/demo');

    const csvBuf = Buffer.from('roll_number,full_name,email,cgpa\nUAI901,Riya Rao,riya@universalai.in,bad_cgpa\n');
    const csvRows = await parseSpreadsheetToStudentRows(csvBuf, customFields);
    expect(csvRows.length).toBe(1);
    expect(csvRows[0].rowErrors?.length).toBeGreaterThan(0);
  });

  it('serves /public-config without auth and enforces super_admin on PUT /settings/batches', async () => {
    const app = createApp();
    const pubRes = await request(app).get('/api/v1/public-config');
    expect(pubRes.status).toBe(200);
    expect(Array.isArray(pubRes.body.data.batches)).toBe(true);
    expect(Array.isArray(pubRes.body.data.studentProfileFields)).toBe(true);

    mockAuthUser('coordinator');
    const coordUpdate = await request(app)
      .put('/api/v1/settings/batches')
      .set('Authorization', 'Bearer coord-jwt')
      .send({ batches: ['Batch A'] });
    expect(coordUpdate.status).toBe(403);

    mockAuthUser('super_admin');
    const emptyUpdate = await request(app)
      .put('/api/v1/settings/batches')
      .set('Authorization', 'Bearer admin-jwt')
      .send({ batches: [] });
    expect(emptyUpdate.status).toBe(400);

    const tplRes = await request(app)
      .get('/api/v1/students/template')
      .set('Authorization', 'Bearer admin-jwt');
    expect(tplRes.status).toBe(200);
    expect(tplRes.headers['content-type']).toContain('spreadsheetml');
  }, 15000);

  it('bundles multiple pending digest emails into a single daily email per recipient', async () => {
    const sendSpy = vi.spyOn(emailTransport, 'sendEmail').mockResolvedValue({
      success: true,
      provider: 'smtp',
      messageId: 'digest-mock-1',
    });
    const updatedBatches: any[] = [];
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'email_logs') {
        return {
          select: () => ({
            or: () => ({
              order: async () => ({
                data: [
                  {
                    id: 'log-1',
                    recipient_email: 'stu@universalai.in',
                    recipient_name: 'Sujay',
                    company_name: 'Acme',
                    drive_title: 'Intern Slot',
                    subject: 'New Opportunity: Acme',
                    body_rendered: 'Acme internship opened.',
                    status: 'digest_pending',
                  },
                  {
                    id: 'log-2',
                    recipient_email: 'stu@universalai.in',
                    recipient_name: 'Sujay',
                    company_name: 'Beta',
                    drive_title: 'Round 1',
                    subject: 'Round Cleared: Beta',
                    body_rendered: 'Passed Round 1.',
                    status: 'digest_pending',
                  },
                ],
                error: null,
              }),
            }),
          }),
          update: (payload: any) => ({
            in: async (_col: string, ids: string[]) => {
              updatedBatches.push({ payload, ids });
              return { error: null };
            },
          }),
        } as any;
      }
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
      } as any;
    });

    const result = await dispatchDailyDigestEmails();
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(result.studentsEmailed).toBe(1);
    expect(result.itemsBundled).toBe(2);
    expect(result.failedCount).toBe(0);
    expect(updatedBatches.length).toBe(1);
    expect(updatedBatches[0].ids).toEqual(['log-1', 'log-2']);
    expect(updatedBatches[0].payload.error_message).toBeNull();
  });

  it('purges expired hackathons only when auto_delete_on_close is enabled', async () => {
    const deletedIds: string[][] = [];
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'hackathons') {
        return {
          select: async () => ({
            data: [
              { id: 'hack-expired', end_date: '2020-01-01', end_time: '10:00', auto_delete_on_close: true },
              { id: 'hack-keep-flag', end_date: '2020-01-01', end_time: '10:00', auto_delete_on_close: false },
              { id: 'hack-future', end_date: '2099-12-31', end_time: '23:59', auto_delete_on_close: true },
            ],
            error: null,
          }),
          delete: () => ({
            in: async (_col: string, ids: string[]) => {
              deletedIds.push(ids);
              return { error: null };
            },
          }),
        } as any;
      }
      return {} as any;
    });

    const purgedCount = await purgeExpiredHackathons();
    expect(purgedCount).toBe(1);
    expect(deletedIds).toEqual([['hack-expired']]);
  });
});

describe('Security Hardening, Email Status & Eligibility Department Guards', () => {
  it('blocks stale JWTs whose app_metadata.token_version lags profile.token_version', async () => {
    const stalePayload = Buffer.from(JSON.stringify({ app_metadata: { token_version: 1 } })).toString('base64url');
    const fakeJwt = `hdr.${stalePayload}.sig`;

    vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'revoked-user', email: 'revoked@universalai.in', app_metadata: { token_version: 2 } } as any },
      error: null,
    });
    vi.spyOn(supabaseAdmin, 'from').mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: 'revoked-user',
              email: 'revoked@universalai.in',
              full_name: 'Revoked Officer',
              role: 'placement_officer',
              is_active: true,
              token_version: 2,
              permission_overrides: {},
            },
            error: null,
          }),
        }),
      }),
    }) as any);

    const app = createApp();
    const res = await request(app).get('/api/v1/drives').set('Authorization', `Bearer ${fakeJwt}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('SESSION_REVOKED');
  });

  it('rejects students with missing or mismatched department when drive specifies target_department', () => {
    const driveWithDept = {
      min_cgpa: 6.0,
      max_backlogs: 2,
      allowed_batches: [],
      target_department: 'Computer Science & AI',
      allow_already_placed: true,
    };

    const missingDept = evaluateStudentEligibility(
      { batch: '2023-2027', cgpa: 8.5, active_backlogs: 0, placement_status: 'unplaced', department: '' },
      driveWithDept
    );
    expect(missingDept.eligible).toBe(false);
    expect(missingDept.reasons.some((r) => r.toLowerCase().includes('department'))).toBe(true);

    const wrongDept = evaluateStudentEligibility(
      { batch: '2023-2027', cgpa: 8.5, active_backlogs: 0, placement_status: 'unplaced', department: 'Business & FinTech' },
      driveWithDept
    );
    expect(wrongDept.eligible).toBe(false);

    const exactDept = evaluateStudentEligibility(
      { batch: '2023-2027', cgpa: 8.5, active_backlogs: 0, placement_status: 'unplaced', department: 'Computer Science & AI' },
      driveWithDept
    );
    expect(exactDept.eligible).toBe(true);
  });

  it('excludes internal designations and emailPreferences from /public-config and exposes safe email transport status', async () => {
    const app = createApp();
    const pubRes = await request(app).get('/api/v1/public-config');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.designations).toBeUndefined();
    expect(pubRes.body.data.emailPreferences).toBeUndefined();
    expect(typeof pubRes.body.data.registrationCodeRequired).toBe('boolean');

    const status = emailTransport.getEmailTransportStatus();
    expect(['smtp', 'resend', 'log']).toContain(status.provider);

    const verify = await emailTransport.verifyEmailConnection();
    expect(typeof verify.ok).toBe('boolean');
  }, 15000);

  it('rejects self-registration with missing or invalid secret code and blocks student batch/department edits', async () => {
    vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'stu-user-1', email: 'student@universalai.in' } as any },
      error: null,
    });
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'system_settings') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  key: 'registration_config',
                  value: { enabled: true, secretCode: 'VALID-KEY-2026', requireApproval: true, keys: [] },
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'stu-user-1',
                  email: 'student@universalai.in',
                  full_name: 'Student One',
                  role: 'student',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'students') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'stu-row-1',
                  user_id: 'stu-user-1',
                  batch: '2023-2027',
                  department: 'Computer Science & AI',
                  branch: 'Computer Science & AI',
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      return {} as any;
    });

    const app = createApp();
    const badReg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Unauthorized Student',
      email: 'badcode@universalai.in',
      password: 'Password123!',
      rollNumber: 'UAI999',
      batch: '1st Year',
      department: 'Computer Science & AI',
      secretCode: 'WRONG-CODE',
    });
    expect(badReg.status).toBe(403);
    expect(badReg.body.code).toBe('INVALID_REGISTRATION_CODE');

    const lockBatchRes = await request(app)
      .patch('/api/v1/students/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ batch: '2024-2028' });
    expect(lockBatchRes.status).toBe(403);
    expect(lockBatchRes.body.code).toBe('BATCH_ADMIN_LOCKED');

    const lockDeptRes = await request(app)
      .patch('/api/v1/students/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ branch: 'Business & FinTech' });
    expect(lockDeptRes.status).toBe(403);
    expect(lockDeptRes.body.code).toBe('DEPARTMENT_ADMIN_LOCKED');
  }, 15000);

  it('rejects invalid permissionOverrides keys on staff creation and exposes /emails/status', async () => {
    mockAuthUser('super_admin');
    const app = createApp();

    const badPermRes = await request(app)
      .post('/api/v1/settings/users')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        email: 'badperm@universalai.in',
        fullName: 'Bad Perm',
        role: 'coordinator',
        password: 'Password123!',
        permissionOverrides: { grant: ['not:a:permission'] },
      });
    expect(badPermRes.status).toBe(400);

    const emailStatusRes = await request(app)
      .get('/api/v1/emails/status')
      .set('Authorization', 'Bearer admin-jwt');
    expect(emailStatusRes.status).toBe(200);
    expect(emailStatusRes.body.data.provider).toBeDefined();
  });

  it('validates hackathon externalLink/imageUrl and maps achievement imageUrl', async () => {
    mockAuthUser('super_admin');
    const app = createApp();

    const badLinkRes = await request(app)
      .post('/api/v1/hackathons')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        title: 'AI Hack',
        organizer: 'Placement Cell',
        mode: 'hybrid',
        startDate: '2026-12-20',
        endDate: '2026-12-21',
        registrationDeadline: '2026-12-19',
        externalLink: 'javascript:alert(1)',
      });
    expect(badLinkRes.status).toBe(400);

    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: '11111111-1111-1111-1111-111111111111',
                  email: 'super_admin@universalai.in',
                  full_name: 'Test super_admin',
                  role: 'super_admin',
                  avatar_initials: 'TS',
                  is_active: true,
                  token_version: 1,
                  permission_overrides: {},
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'hackathons') {
        return {
          insert: (row: any) => ({
            select: () => ({
              single: async () => ({
                data: { id: 'hack-1', ...row },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'achievements') {
        return {
          insert: (row: any) => ({
            select: () => ({
              single: async () => ({
                data: { id: 'ach-1', ...row, created_at: new Date().toISOString() },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      return { insert: async () => ({ error: null }) } as any;
    });

    const okHack = await request(app)
      .post('/api/v1/hackathons')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        title: 'Agentic AI Challenge',
        organizer: 'Placement Cell',
        mode: 'hybrid',
        startDate: '2026-12-20',
        endDate: '2026-12-21',
        registrationDeadline: '2026-12-19',
        externalLink: 'https://forms.gle/exampleHackForm',
        imageUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        description: 'Build next-gen placement copilots.',
      });
    expect(okHack.status).toBe(201);
    expect(okHack.body.data.externalLink).toBe('https://forms.gle/exampleHackForm');
    expect(okHack.body.data.imageUrl).toContain('data:image/jpeg;base64,');

    const okAch = await request(app)
      .post('/api/v1/achievements')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        title: 'National Finalist',
        studentName: 'Test Student',
        imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        description: 'Won national honors.',
      });
    expect(okAch.status).toBe(201);
    expect(okAch.body.data.imageUrl).toContain('data:image/png;base64,');
  });

  it('resolves cohort key defaults, retries failed email logs, and blocks pending student applications', async () => {
    const { matchActiveRegistrationKey } = await import('../services/systemSettingsService.js');
    const matched = matchActiveRegistrationKey(
      {
        enabled: true,
        secretCode: 'FALLBACK',
        keys: [
          {
            id: 'k1',
            code: 'UAI-2029-AI',
            label: '2024-2029 AI Intake',
            batch: '2024-2029',
            department: 'Computer Science & AI',
            degree: 'Integrated B.Tech-MBA',
            university: 'Universal AI University',
            section: 'A',
            active: true,
          },
        ],
      },
      '  uai-2029-ai  '
    );
    expect(matched?.batch).toBe('2024-2029');
    expect(matched?.degree).toBe('Integrated B.Tech-MBA');

    mockAuthUser('super_admin');
    const sendSpy = vi.spyOn(emailTransport, 'sendEmail').mockResolvedValue({
      success: true,
      provider: 'smtp',
      messageId: 'retry-ok-1',
    });
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: '11111111-1111-1111-1111-111111111111',
                  email: 'super_admin@universalai.in',
                  full_name: 'Test super_admin',
                  role: 'super_admin',
                  avatar_initials: 'TS',
                  is_active: true,
                  token_version: 1,
                  permission_overrides: {},
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'email_logs') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: '11111111-1111-1111-1111-111111111222',
                  recipient_email: 'stu@universalai.in',
                  recipient_name: 'Sujay',
                  company_name: 'Acme',
                  drive_title: 'Intern Slot',
                  trigger_event: 'selected',
                  subject: 'Selected!',
                  body_rendered: 'Congrats!',
                  status: 'failed',
                  created_at: new Date().toISOString(),
                },
                error: null,
              }),
            }),
          }),
          update: (patch: any) => ({
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: '11111111-1111-1111-1111-111111111222',
                    recipient_email: 'stu@universalai.in',
                    recipient_name: 'Sujay',
                    company_name: 'Acme',
                    drive_title: 'Intern Slot',
                    trigger_event: 'selected',
                    subject: 'Selected!',
                    body_rendered: 'Congrats!',
                    ...patch,
                    created_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          }),
        } as any;
      }
      return { insert: async () => ({ error: null }) } as any;
    });

    const app = createApp();
    const retryRes = await request(app)
      .patch('/api/v1/emails/logs/11111111-1111-1111-1111-111111111222/retry')
      .set('Authorization', 'Bearer admin-jwt');
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.status).toBe('sent');
    expect(sendSpy).toHaveBeenCalledTimes(1);
  });

  it('adds X-Request-Id tracing, strips supabaseUrl from /health, and exposes /students/export CSV', async () => {
    vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'admin-1', email: 'admin@universalai.in' } as any },
      error: null,
    });
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'admin-1',
                  email: 'admin@universalai.in',
                  full_name: 'TPO Admin',
                  role: 'super_admin',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'students') {
        return {
          select: () => ({
            order: async () => ({
              data: [
                {
                  id: 'stu-1',
                  user_id: 'u-1',
                  roll_number: 'UAI101',
                  batch: '2023-2027',
                  department: 'Computer Science & AI',
                  branch: 'Computer Science & AI',
                  cgpa: 8.9,
                  active_backlogs: 0,
                  tenth_percent: 90,
                  twelfth_percent: 91,
                  skills: ['Python'],
                  verification_status: 'verified',
                  placement_status: 'unplaced',
                  user_profiles: {
                    id: 'u-1',
                    email: 'u1@universalai.in',
                    full_name: '=CMD() Student',
                  },
                },
              ],
              error: null,
            }),
          }),
        } as any;
      }
      if (table === 'applications') {
        return { select: async () => ({ data: [], error: null }) } as any;
      }
      if (table === 'audit_logs') {
        return { insert: async () => ({ error: null }) } as any;
      }
      return { select: async () => ({ data: [], error: null }) } as any;
    });

    const app = createApp();
    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['x-request-id']).toBeTruthy();
    expect(healthRes.body.data.supabaseUrl).toBeUndefined();

    const csvRes = await request(app)
      .get('/api/v1/students/export')
      .set('Authorization', 'Bearer admin-jwt');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text.startsWith('\uFEFF')).toBe(true);
    expect(csvRes.text).toContain("'=CMD() Student");
  });

  it('validates image magic bytes and folder RBAC on /api/v1/media/upload and tracks MemoryRateLimitStore windows', async () => {
    const store = new MemoryRateLimitStore();
    const c1 = await store.increment('ip-test', 200);
    expect(c1.count).toBe(1);
    const c2 = await store.increment('ip-test', 200);
    expect(c2.count).toBe(2);

    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    const badBytes = Buffer.from('not-a-valid-png-header');

    vi.spyOn(supabaseAdmin.storage, 'createBucket' as any).mockResolvedValue({ data: { name: 'portal-media' }, error: null });
    vi.spyOn(supabaseAdmin.storage, 'from').mockReturnValue({
      upload: vi.fn().mockResolvedValue({ data: { path: 'hackathons/test.png' }, error: null }),
      getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.example/portal-media/hackathons/test.png' } }),
    } as any);

    const app = createApp();

    mockAuthUser('student', '22222222-2222-2222-2222-222222222222');
    const studentForbidden = await request(app)
      .post('/api/v1/media/upload')
      .set('Authorization', 'Bearer student-jwt')
      .field('folder', 'hackathons')
      .attach('image', fakePng, { filename: 'banner.png', contentType: 'image/png' });
    expect(studentForbidden.status).toBe(403);

    const studentAvatarOk = await request(app)
      .post('/api/v1/media/upload')
      .set('Authorization', 'Bearer student-jwt')
      .field('folder', 'avatars')
      .attach('image', fakePng, { filename: 'avatar.png', contentType: 'image/png' });
    expect(studentAvatarOk.status).toBe(201);
    expect(studentAvatarOk.body.data.storagePath).toContain('avatars/22222222-2222-2222-2222-222222222222/');

    vi.restoreAllMocks();
    mockAuthUser('super_admin', '11111111-1111-1111-1111-111111111111');
    vi.spyOn(supabaseAdmin.storage, 'createBucket' as any).mockResolvedValue({ data: { name: 'portal-media' }, error: null });
    vi.spyOn(supabaseAdmin.storage, 'from').mockReturnValue({
      upload: vi.fn().mockResolvedValue({ data: { path: 'branding/logo.png' }, error: null }),
      getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.example/portal-media/branding/logo.png' } }),
    } as any);

    const badImageRes = await request(app)
      .post('/api/v1/media/upload')
      .set('Authorization', 'Bearer admin-jwt')
      .field('folder', 'branding')
      .attach('image', badBytes, { filename: 'spoofed.png', contentType: 'image/png' });
    expect(badImageRes.status).toBe(400);
    expect(badImageRes.body.code).toBe('INVALID_IMAGE_CONTENT');

    const adminBrandingOk = await request(app)
      .post('/api/v1/media/upload')
      .set('Authorization', 'Bearer admin-jwt')
      .field('folder', 'branding')
      .attach('image', fakePng, { filename: 'logo.png', contentType: 'image/png' });
    expect(adminBrandingOk.status).toBe(201);
    expect(adminBrandingOk.body.data.publicUrl).toContain('portal-media');

    const adminCompanyOk = await request(app)
      .post('/api/v1/media/upload')
      .set('Authorization', 'Bearer admin-jwt')
      .field('folder', 'companies')
      .attach('image', fakePng, { filename: 'stripe.png', contentType: 'image/png' });
    expect(adminCompanyOk.status).toBe(201);
    expect(adminCompanyOk.body.data.storagePath).toContain('companies/11111111-1111-1111-1111-111111111111/');
  });

  it('persists company logoUrl with safe media_fallback_companies degradation and maps it cleanly', async () => {
    vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'admin-1', email: 'admin@universalai.in' } as any },
      error: null,
    });
    const upsertCalls: any[] = [];
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'admin-1',
                  email: 'admin@universalai.in',
                  full_name: 'TPO Admin',
                  role: 'super_admin',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'companies') {
        return {
          insert: (payload: any) => ({
            select: () => ({
              single: async () => {
                if ('logo_url' in payload) {
                  return { data: null, error: { message: 'column companies.logo_url does not exist' } };
                }
                return {
                  data: {
                    id: '11111111-1111-1111-1111-111111111333',
                    name: payload.name,
                    industry: payload.industry,
                    tier: payload.tier,
                    website: payload.website,
                    hq_location: payload.hq_location,
                    hr_contact_name: payload.hr_contact_name,
                    hr_contact_email: payload.hr_contact_email,
                    hr_contact_phone: payload.hr_contact_phone,
                    mou_signed: payload.mou_signed,
                    status: payload.status,
                    avg_ctc_lpa: payload.avg_ctc_lpa,
                  },
                  error: null,
                };
              },
            }),
          }),
        } as any;
      }
      if (table === 'system_settings') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value: {} }, error: null }) }) }),
          upsert: async (row: any) => {
            upsertCalls.push(row);
            return { error: null };
          },
        } as any;
      }
      return { insert: async () => ({ error: null }) } as any;
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/companies')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        name: 'Stripe India',
        industry: 'FinTech',
        tier: 'super_dream',
        logoUrl: 'https://cdn.example/portal-media/companies/stripe.png',
      });
    expect(res.status).toBe(201);
    expect(res.body.data.logoUrl).toBe('https://cdn.example/portal-media/companies/stripe.png');
    expect(upsertCalls.some((c) => c.key === 'media_fallback_companies')).toBe(true);
  });
});

describe('Recruitment Scores, Calendar Rescheduling & Executive Email HTML', () => {
  it('accepts decimal evaluation scores (rounds cleanly) and allows clearing scores with null', async () => {
    vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'admin-1', email: 'admin@universalai.in' } as any },
      error: null,
    });
    const pipelineUpdatePayloads: any[] = [];
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'admin-1',
                  email: 'admin@universalai.in',
                  full_name: 'TPO Admin',
                  role: 'super_admin',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'recruitment_pipeline') {
        const mockPipelineRow = {
          id: '11111111-1111-1111-1111-111111111444',
          application_id: '11111111-1111-1111-1111-111111111555',
          current_stage_id: '11111111-1111-1111-1111-111111111666',
          stage_status: 'scheduled',
          overall_status: 'active',
          score: 70,
          applications: {
            id: '11111111-1111-1111-1111-111111111555',
            drive_id: '11111111-1111-1111-1111-111111111777',
            student_id: '11111111-1111-1111-1111-111111111888',
            placement_drives: { id: '11111111-1111-1111-1111-111111111777', title: 'SDE 1', companies: { name: 'NVIDIA' } },
            students: {
              id: '11111111-1111-1111-1111-111111111888',
              roll_number: 'UAI01',
              batch: '2023-2027',
              user_profiles: { email: 'stu@universalai.in', full_name: 'Demo Student' },
            },
          },
        };
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockPipelineRow, error: null }),
              single: async () => ({ data: mockPipelineRow, error: null }),
            }),
          }),
          update: (payload: any) => {
            pipelineUpdatePayloads.push(payload);
            return {
              eq: () => Promise.resolve({ error: null }),
            };
          },
        } as any;
      }
      if (table === 'recruitment_stages') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  stage_id: '11111111-1111-1111-1111-111111111666',
                  drive_id: '11111111-1111-1111-1111-111111111777',
                  stage_name: 'Technical Round',
                  stage_type: 'technical_interview',
                  stage_order: 2,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'candidate_stage_history') {
        return {
          insert: async () => ({ error: null }),
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
            in: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
        } as any;
      }
      if (table === 'applications') {
        return { update: () => ({ eq: async () => ({ error: null }) }) } as any;
      }
      if (table === 'calendar_events') {
        return {
          select: () => ({
            eq: () => ({
              neq: () => ({
                order: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        } as any;
      }
      if (table === 'email_automation_rules' || table === 'email_templates' || table === 'system_settings') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        } as any;
      }
      if (table === 'email_logs') {
        return {
          insert: (row: any) => ({
            select: () => ({
              single: async () => ({ data: { id: 'log-1', ...row }, error: null }),
            }),
          }),
        } as any;
      }
      return { insert: async () => ({ error: null }) } as any;
    });

    const app = createApp();

    const decimalRes = await request(app)
      .patch('/api/v1/recruitment/pipeline/11111111-1111-1111-1111-111111111444/stage')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        targetStageId: '11111111-1111-1111-1111-111111111666',
        stageStatus: 'passed',
        score: 87.5,
      });
    expect(decimalRes.status).toBe(200);
    expect(pipelineUpdatePayloads[0].score).toBe(88);

    const clearRes = await request(app)
      .patch('/api/v1/recruitment/pipeline/11111111-1111-1111-1111-111111111444/stage')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        targetStageId: '11111111-1111-1111-1111-111111111666',
        stageStatus: 'in_progress',
        score: null,
      });
    expect(clearRes.status).toBe(200);
    expect(pipelineUpdatePayloads[1].score).toBeNull();

    const invalidRes = await request(app)
      .patch('/api/v1/recruitment/pipeline/11111111-1111-1111-1111-111111111444/stage')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        targetStageId: '11111111-1111-1111-1111-111111111666',
        stageStatus: 'passed',
        score: 105,
      });
    expect(invalidRes.status).toBe(400);
  });

  it('persists full calendar reschedule updates, notifications, and audit logs', async () => {
    vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'admin-1', email: 'admin@universalai.in' } as any },
      error: null,
    });
    const notificationsInserted: any[] = [];
    const auditLogs: any[] = [];
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'admin-1',
                  email: 'admin@universalai.in',
                  full_name: 'TPO Admin',
                  role: 'super_admin',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'calendar_events') {
        return {
          update: (patch: any) => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: '11111111-1111-1111-1111-111111111999',
                    title: patch.title ?? 'NVIDIA Panel',
                    event_type: patch.event_type ?? 'technical_interview',
                    drive_id: '11111111-1111-1111-1111-111111111777',
                    event_date: patch.event_date,
                    start_time: patch.start_time,
                    end_time: patch.end_time,
                    location_or_link: patch.location_or_link,
                    panel_members: patch.panel_members ?? ['Dr. Rao'],
                    assigned_students_count: patch.assigned_students_count ?? 12,
                    status: patch.status,
                    placement_drives: { id: '11111111-1111-1111-1111-111111111777', title: 'SDE 1', companies: { name: 'NVIDIA' } },
                  },
                  error: null,
                }),
              }),
            }),
          }),
        } as any;
      }
      if (table === 'applications') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({
                data: [
                  {
                    id: 'app-1',
                    student_id: 'stu-1',
                    students: { user_profiles: { email: 'stu@universalai.in', full_name: 'Demo Student' } },
                  },
                ],
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'student_notifications') {
        return {
          insert: async (rows: any[]) => {
            notificationsInserted.push(...rows);
            return { error: null };
          },
        } as any;
      }
      if (table === 'audit_logs') {
        return {
          insert: async (row: any) => {
            auditLogs.push(row);
            return { error: null };
          },
        } as any;
      }
      if (table === 'email_logs') {
        return {
          insert: (row: any) => ({
            select: () => ({
              single: async () => ({ data: { id: 'log-2', ...row }, error: null }),
            }),
          }),
        } as any;
      }
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
        insert: async () => ({ error: null }),
      } as any;
    });

    const app = createApp();
    const res = await request(app)
      .patch('/api/v1/calendar/events/11111111-1111-1111-1111-111111111999')
      .set('Authorization', 'Bearer admin-jwt')
      .send({
        date: '2026-12-28',
        startTime: '14:00',
        endTime: '16:00',
        locationOrLink: 'Seminar Hall B / Meet',
        assignedStudentsCount: 15,
        status: 'rescheduled',
        rescheduleReason: 'Panel shifted to afternoon slot',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('rescheduled');
    expect(res.body.data.date).toBe('2026-12-28');
    expect(res.body.data.assignedStudentsCount).toBe(15);
    expect(notificationsInserted.length).toBe(1);
    expect(notificationsInserted[0].title).toContain('Rescheduled');
    expect(auditLogs.some((a) => a.action === 'CALENDAR_EVENT_RESCHEDULED')).toBe(true);
  });

  it('formats plain-text lifecycle emails into executive HTML tables and escapes HTML', () => {
    const html = emailTransport.wrapTextAsHtml(
      'Dear Aditi <script>alert(1)</script>,\n\nCompany: NVIDIA\nRole: AI Engineer\nDeadline: 2026-12-30\n\nBest wishes'
    );
    expect(html).toContain('ConnectX Placement Cell');
    expect(html).toContain('<table');
    expect(html).toContain('Company');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('blocks students from modifying their own CGPA on PATCH /api/v1/students/me', async () => {
    vi.spyOn(supabaseAuthClient.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'stu-user-1', email: 'stu@universalai.in' } as any },
      error: null,
    });
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'stu-user-1',
                  email: 'stu@universalai.in',
                  full_name: 'Student One',
                  role: 'student',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'students') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'stu-rec-1',
                  user_id: 'stu-user-1',
                  batch: '2023-2027',
                  department: 'Computer Science & AI',
                  branch: 'Computer Science & AI',
                  cgpa: 7.5,
                  verification_status: 'verified',
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      return {} as any;
    });

    const app = createApp();
    const res = await request(app)
      .patch('/api/v1/students/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ cgpa: 9.8 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CGPA_ADMIN_LOCKED');
  });

  it('dispatches new_opportunity emails & portal notifications strictly to eligible students only', async () => {
    const sentEmails: Array<{ to: string; subject: string }> = [];
    const portalNotifications: Array<Record<string, any>> = [];
    vi.spyOn(emailTransport, 'sendEmail').mockImplementation(async (input) => {
      sentEmails.push({ to: input.to, subject: input.subject });
      return { success: true, provider: 'log', messageId: 'msg-elig-1' };
    });

    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'placement_drives') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'drv-1',
                  title: 'AI Engineer Opening',
                  role_name: 'AI Engineer',
                  drive_type: 'full_time',
                  ctc_display: '18 LPA',
                  application_deadline: '2026-12-30',
                  status: 'open',
                  min_cgpa: 8.0,
                  max_backlogs: 0,
                  allowed_batches: ['2023-2027'],
                  target_department: 'ALL',
                  allow_already_placed: false,
                  companies: { name: 'NVIDIA' },
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'students') {
        return {
          select: async () => ({
            data: [
              {
                id: 'stu-eligible',
                batch: '2023-2027',
                department: 'Computer Science & AI',
                branch: 'Computer Science & AI',
                cgpa: 8.8,
                active_backlogs: 0,
                placement_status: 'unplaced',
                verification_status: 'verified',
                user_profiles: { email: 'eligible@universalai.in', full_name: 'Eligible Student', is_active: true },
              },
              {
                id: 'stu-ineligible',
                batch: '2023-2027',
                department: 'Computer Science & AI',
                branch: 'Computer Science & AI',
                cgpa: 6.4,
                active_backlogs: 0,
                placement_status: 'unplaced',
                verification_status: 'verified',
                user_profiles: { email: 'ineligible@universalai.in', full_name: 'Ineligible Student', is_active: true },
              },
            ],
            error: null,
          }),
        } as any;
      }
      if (table === 'email_logs') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          }),
          insert: (row: any) => ({
            select: () => ({
              single: async () => ({ data: { id: 'log-elig', ...row }, error: null }),
            }),
          }),
        } as any;
      }
      if (table === 'email_automation_rules' || table === 'email_templates') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        } as any;
      }
      if (table === 'system_settings') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { value: { deliveryMode: 'hybrid', digestHour: 18, digestEnabled: true } },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'student_notifications') {
        return {
          insert: async (row: Record<string, any>) => {
            portalNotifications.push(row);
            return { error: null };
          },
        } as any;
      }
      return { insert: async () => ({ error: null }) } as any;
    });

    const notified = await notifyEligibleStudentsOfNewDrive('drv-1');
    expect(notified).toBe(1);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('eligible@universalai.in');
    expect(portalNotifications).toHaveLength(1);
    expect(portalNotifications[0].student_id).toBe('stu-eligible');
  });

  it('locks student fullName, rollNumber, activeBacklogs, 10th%, and 12th% from self-modification', async () => {
    mockAuthUser('student');
    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'stu-user-1',
                  email: 'student@universalai.in',
                  full_name: 'Verified Student Name',
                  role: 'student',
                  avatar_initials: 'VS',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'students') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'stu-row-1',
                  user_id: 'stu-user-1',
                  roll_number: 'UAI2027CS001',
                  batch: '2023-2027',
                  department: 'Computer Science & AI',
                  branch: 'Computer Science & AI',
                  cgpa: 8.5,
                  active_backlogs: 0,
                  tenth_percent: 91,
                  twelfth_percent: 89,
                  user_profiles: { full_name: 'Verified Student Name' },
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      return {} as any;
    });

    const app = createApp();

    const nameRes = await request(app)
      .patch('/api/v1/students/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ fullName: 'Changed Name' });
    expect(nameRes.status).toBe(403);
    expect(nameRes.body.code).toBe('FULLNAME_ADMIN_LOCKED');

    const rollRes = await request(app)
      .patch('/api/v1/students/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ rollNumber: 'UAI999' });
    expect(rollRes.status).toBe(403);
    expect(rollRes.body.code).toBe('ROLL_NUMBER_ADMIN_LOCKED');

    const backlogRes = await request(app)
      .patch('/api/v1/students/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ activeBacklogs: 2 });
    expect(backlogRes.status).toBe(403);
    expect(backlogRes.body.code).toBe('ACADEMICS_ADMIN_LOCKED');

    const tenthRes = await request(app)
      .patch('/api/v1/students/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ tenthPercent: 99 });
    expect(tenthRes.status).toBe(403);
    expect(tenthRes.body.code).toBe('ACADEMICS_ADMIN_LOCKED');

    const twelfthRes = await request(app)
      .patch('/api/v1/students/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ twelfthPercent: 98 });
    expect(twelfthRes.status).toBe(403);
    expect(twelfthRes.body.code).toBe('ACADEMICS_ADMIN_LOCKED');

    const authNameRes = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ fullName: 'Changed Name Via Auth' });
    expect(authNameRes.status).toBe(403);
    expect(authNameRes.body.code).toBe('FULLNAME_ADMIN_LOCKED');

    const authDeptRes = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', 'Bearer stu-jwt')
      .send({ department: 'Business & FinTech' });
    expect(authDeptRes.status).toBe(403);
    expect(authDeptRes.body.code).toBe('DEPARTMENT_ADMIN_LOCKED');
  });

  it('uploads 10th/12th certificate PDFs and returns drive-linked interviews from /interviews/me', async () => {
    mockAuthUser('student');

    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    const createSignedUrlMock = vi.fn().mockResolvedValue({
      data: { signedUrl: 'https://storage.supabase.co/cert-signed.pdf' },
    });
    vi.spyOn(supabaseAdmin.storage, 'from').mockImplementation(
      () =>
        ({
          upload: uploadMock,
          remove: removeMock,
          createSignedUrl: createSignedUrlMock,
        }) as any
    );

    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'stu-user-1',
                  email: 'student@universalai.in',
                  full_name: 'Verified Student Name',
                  role: 'student',
                  avatar_initials: 'VS',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'students') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'stu-row-1',
                  user_id: 'stu-user-1',
                  roll_number: 'UAI2027CS001',
                  batch: '2023-2027',
                  department: 'Computer Science & AI',
                  branch: 'Computer Science & AI',
                  custom_fields: {},
                  resume_storage_path: null,
                },
                error: null,
              }),
            }),
          }),
          update: (patch: any) => ({
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'stu-row-1',
                    user_id: 'stu-user-1',
                    roll_number: 'UAI2027CS001',
                    batch: '2023-2027',
                    department: 'Computer Science & AI',
                    branch: 'Computer Science & AI',
                    skills: [],
                    custom_fields: patch.custom_fields,
                    user_profiles: {
                      full_name: 'Verified Student Name',
                      email: 'student@universalai.in',
                    },
                  },
                  error: null,
                }),
              }),
            }),
          }),
        } as any;
      }
      if (table === 'applications') {
        return {
          select: (_cols?: string, opts?: any) => {
            if (opts?.head) {
              return { eq: async () => ({ count: 1, error: null }) };
            }
            return {
              eq: () => ({
                neq: async () => ({
                  data: [
                    {
                      id: 'app-1',
                      drive_id: 'drv-1',
                      status: 'in_process',
                      current_round: 'Technical Interview',
                      updated_at: '2026-12-14T10:00:00Z',
                      placement_drives: {
                        id: 'drv-1',
                        title: 'Graduate Software Engineer',
                        role_name: 'Software Engineer',
                        location: 'Bengaluru',
                        drive_date: '2026-12-20',
                        company_id: 'comp-1',
                        companies: { name: 'Google' },
                      },
                    },
                  ],
                  error: null,
                }),
              }),
            };
          },
        } as any;
      }
      if (table === 'recruitment_pipeline') {
        return {
          select: () => ({
            in: () => ({
              order: async () => ({
                data: [
                  {
                    id: 'pipe-1',
                    application_id: 'app-1',
                    current_stage_id: 'st-2',
                    stage_status: 'scheduled',
                    overall_status: 'active',
                    score: 88,
                    interviewer_notes: 'Strong DSA round',
                    updated_at: '2026-12-14T10:00:00Z',
                    recruitment_stages: {
                      stage_id: 'st-2',
                      stage_name: 'Technical Interview',
                      stage_order: 2,
                      stage_type: 'technical_interview',
                    },
                  },
                ],
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'recruitment_stages') {
        return {
          select: () => ({
            in: () => ({
              eq: () => ({
                order: async () => ({
                  data: [
                    { stage_id: 'st-1', drive_id: 'drv-1', stage_name: 'Online Test', stage_order: 1, stage_type: 'online_assessment' },
                    { stage_id: 'st-2', drive_id: 'drv-1', stage_name: 'Technical Interview', stage_order: 2, stage_type: 'technical_interview' },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        } as any;
      }
      if (table === 'calendar_events') {
        return {
          select: () => ({
            in: () => ({
              neq: () => ({
                order: async () => ({
                  data: [
                    {
                      id: 'cal-1',
                      drive_id: 'drv-1',
                      stage_id: 'st-2',
                      title: 'Google Technical Round',
                      event_date: '2026-12-20',
                      start_time: '10:30',
                      end_time: '11:30',
                      location_or_link: 'https://meet.google.com/abc-xyz',
                      status: 'scheduled',
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        } as any;
      }
      if (table === 'system_settings') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        } as any;
      }
      return {} as any;
    });

    const app = createApp();

    const certRes = await request(app)
      .post('/api/v1/students/me/certificate/tenth')
      .set('Authorization', 'Bearer stu-jwt')
      .attach('certificate', Buffer.from('%PDF-1.4 tenth cert'), {
        filename: 'tenth.pdf',
        contentType: 'application/pdf',
      });
    expect(certRes.status).toBe(200);
    expect(certRes.body.data.tenthCertificateUrl).toBe('https://storage.supabase.co/cert-signed.pdf');

    const ivRes = await request(app)
      .get('/api/v1/recruitment/interviews/me')
      .set('Authorization', 'Bearer stu-jwt');
    expect(ivRes.status).toBe(200);
    expect(ivRes.body.data).toHaveLength(1);
    expect(ivRes.body.data[0].companyName).toBe('Google');
    expect(ivRes.body.data[0].venueOrLink).toBe('https://meet.google.com/abc-xyz');
    expect(ivRes.body.data[0].stages).toHaveLength(2);
  });

  it('packages collected applicant resumes into a standardized PDF-only ZIP for a drive', async () => {
    mockAuthUser('super_admin');

    vi.spyOn(supabaseAdmin.storage, 'from').mockImplementation(
      () =>
        ({
          download: vi.fn().mockImplementation(async (path: string) => ({
            data: new Blob([Buffer.from(`%PDF-1.4 ${path}`)], { type: 'application/pdf' }),
            error: null,
          })),
        }) as any
    );

    let appsDataset: any[] = [
      {
        id: 'app-1',
        student_id: 'stu-1',
        status: 'applied',
        resume_version_url: 'u1/custom_slot.pdf',
        students: {
          id: 'stu-1',
          roll_number: 'UAI2027CS001',
          resume_storage_path: 'u1/default.pdf',
          user_profiles: { full_name: 'Sujay Potnuru' },
        },
      },
      {
        id: 'app-2',
        student_id: 'stu-2',
        status: 'shortlisted',
        resume_version_url: null,
        students: {
          id: 'stu-2',
          roll_number: 'UAI2027CS002',
          resume_storage_path: 'u2/default_resume.pdf',
          user_profiles: { full_name: 'Aarav Sharma' },
        },
      },
    ];

    vi.spyOn(supabaseAdmin, 'from').mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: '11111111-1111-1111-1111-111111111111',
                  email: 'super_admin@universalai.in',
                  full_name: 'Test Admin',
                  role: 'super_admin',
                  avatar_initials: 'TA',
                  is_active: true,
                  token_version: 1,
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'placement_drives') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: '11111111-1111-1111-1111-111111111999',
                  title: 'ML Engineer 2027',
                  role_name: 'ML Engineer',
                  companies: { name: 'Qualcomm' },
                },
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'applications') {
        return {
          select: () => ({
            eq: () => ({
              neq: async () => ({ data: appsDataset, error: null }),
            }),
          }),
        } as any;
      }
      return { insert: async () => ({ error: null }) } as any;
    });

    const app = createApp();

    const zipRes = await request(app)
      .get('/api/v1/drives/11111111-1111-1111-1111-111111111999/resumes-zip')
      .set('Authorization', 'Bearer admin-jwt')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(zipRes.status).toBe(200);
    expect(zipRes.headers['content-type']).toContain('application/zip');

    const { default: JSZip } = await import('jszip');
    const archive = await JSZip.loadAsync(zipRes.body);
    const files = Object.keys(archive.files).sort();
    expect(files).toEqual(['UAI2027CS001_Sujay_Potnuru.pdf', 'UAI2027CS002_Aarav_Sharma.pdf']);

    appsDataset = [];
    const emptyRes = await request(app)
      .get('/api/v1/drives/11111111-1111-1111-1111-111111111999/resumes-zip')
      .set('Authorization', 'Bearer admin-jwt');
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.code).toBe('NO_RESUMES_FOUND');
  });
});
