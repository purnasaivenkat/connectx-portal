import { supabaseAdmin } from '../config/supabase.js';
import { computeInitials } from '../middleware/auth.middleware.js';

/**
 * Idempotent admin & student test-account bootstrapper.
 * Reads SEED_ADMIN_* and SEED_STUDENT_* (or legacy ADMIN_*) from .env.
 */
async function ensureAuthUser(
  email: string,
  password: string,
  fullName: string,
  role: string
): Promise<string> {
  let userId: string | undefined;
  for (let page = 1; ; page += 1) {
    const { data: listData, error: listErr } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });

    if (listErr) {
      throw new Error(`Failed to query Supabase Auth users: ${listErr.message}`);
    }

    const found = listData.users.find((u) => u.email?.toLowerCase() === email);
    if (found) {
      userId = found.id;
      break;
    }
    if (listData.users.length < 1000) break;
  }

  if (!userId) {
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role },
      app_metadata: { token_version: 1 },
    });
    if (createErr || !created.user) {
      throw new Error(`Failed to create auth user (${email}): ${createErr?.message}`);
    }
    userId = created.user.id;
    console.log(`Created Supabase Auth user ${email} (${userId})`);
  } else {
    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role },
    });
    if (updateErr) {
      throw new Error(`Failed to update auth user (${email}): ${updateErr.message}`);
    }
    console.log(`Updated existing Supabase Auth user ${email} (${userId})`);
  }

  return userId;
}

async function upsertUserProfile(payload: Record<string, unknown>) {
  const { error } = await supabaseAdmin.from('user_profiles').upsert(payload, { onConflict: 'id' });
  if (!error) return;

  // Fallback if newer columns (is_active, prefix, etc.) haven't been migrated in live Supabase yet
  if (error.message.includes('column') || error.code === 'PGRST204') {
    const { is_active, token_version, permission_overrides, prefix, profile_pic_url, created_by, ...legacy } =
      payload;
    void is_active;
    void token_version;
    void permission_overrides;
    void prefix;
    void profile_pic_url;
    void created_by;
    const { error: fallbackErr } = await supabaseAdmin
      .from('user_profiles')
      .upsert(legacy, { onConflict: 'id' });
    if (fallbackErr) {
      throw new Error(
        `Failed to upsert user_profiles (ensure db/connectx_unified_schema.sql has been executed in Supabase): ${fallbackErr.message}`
      );
    }
    console.warn(
      '⚠️ Seeded base user_profiles columns; re-run updated db/connectx_unified_schema.sql in Supabase SQL Editor for new columns.'
    );
    return;
  }

  throw new Error(
    `Failed to upsert user_profiles (ensure db/connectx_unified_schema.sql has been executed in Supabase): ${error.message}`
  );
}

async function upsertStudentRow(payload: Record<string, unknown>) {
  const { error } = await supabaseAdmin
    .from('students')
    .upsert(payload, { onConflict: 'user_id' });
  if (!error) return;

  if (error.message.includes('column') || error.code === 'PGRST204') {
    const { section, department, custom_fields, profile_pic_url, ...legacy } = payload;
    void section;
    void department;
    void custom_fields;
    void profile_pic_url;
    const { error: fallbackErr } = await supabaseAdmin
      .from('students')
      .upsert(legacy, { onConflict: 'user_id' });
    if (fallbackErr) {
      throw new Error(`Failed to upsert student profile: ${fallbackErr.message}`);
    }
    return;
  }

  throw new Error(`Failed to upsert student profile: ${error.message}`);
}

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || process.env.ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || '';
  if (!adminEmail || !adminPassword) {
    throw new Error(
      'SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD environment variables are required to bootstrap the initial admin account.'
    );
  }
  const adminName = process.env.SEED_ADMIN_NAME || process.env.ADMIN_NAME || 'Placement Administrator';
  const adminRole = process.env.ADMIN_ROLE || 'super_admin';

  const adminId = await ensureAuthUser(adminEmail, adminPassword, adminName, adminRole);
  await upsertUserProfile({
    id: adminId,
    email: adminEmail,
    full_name: adminName,
    role: adminRole,
    department: 'Training & Placement Cell',
    designation: adminRole === 'super_admin' ? 'TPO Head' : 'Placement Officer',
    avatar_initials: computeInitials(adminName),
    is_active: true,
    token_version: 1,
    last_login_at: new Date().toISOString(),
  });
  console.log(`Provisioned ${adminRole} profile for ${adminEmail} successfully.`);

  const studentEmail = (process.env.SEED_STUDENT_EMAIL || '').trim().toLowerCase();
  const studentPassword = process.env.SEED_STUDENT_PASSWORD || '';
  const studentName = process.env.SEED_STUDENT_NAME || 'Student User';
  const studentRoll = (process.env.SEED_STUDENT_ROLL || 'UAI2027CS001').trim().toUpperCase();
  const studentBatch = (process.env.SEED_STUDENT_BATCH || '1st Year').trim();

  if (studentEmail && studentPassword) {
    const studentUserId = await ensureAuthUser(studentEmail, studentPassword, studentName, 'student');
    await upsertUserProfile({
      id: studentUserId,
      email: studentEmail,
      full_name: studentName,
      role: 'student',
      department: 'Computer Science & AI',
      designation: 'Student',
      avatar_initials: computeInitials(studentName),
      is_active: true,
      token_version: 1,
      last_login_at: new Date().toISOString(),
    });

    await upsertStudentRow({
      user_id: studentUserId,
      roll_number: studentRoll,
      phone: '',
      batch: studentBatch,
      department: 'Computer Science & AI',
      branch: 'Computer Science & AI',
      section: '',
      degree: 'B.Tech',
      university: 'Universal AI University',
      cgpa: Number(process.env.SEED_STUDENT_CGPA ?? 0),
      active_backlogs: 0,
      tenth_percent: 0,
      twelfth_percent: 0,
      skills: [],
      verification_status: 'pending',
      placement_status: 'unplaced',
    });
    console.log(`Provisioned student profile for ${studentEmail} (${studentRoll}) successfully.`);
  }
}

main().catch((err) => {
  console.error('❌ Account bootstrap failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
