import { EventEmitter } from 'node:events';
import { supabaseAdmin } from '../config/supabase.js';

export interface StudentProfileFieldDef {
  key: string;
  label: string;
  section: string;
  fieldType: 'url' | 'text' | 'number';
  placeholder?: string;
  required: boolean;
  enabled: boolean;
  isCore?: boolean;
}

export interface BrandingConfig {
  shortName: string;
  fullName: string;
  subtitle: string;
  logoUrl: string;
}

export interface EmailPreferencesConfig {
  deliveryMode: 'immediate' | 'hybrid' | 'daily_digest';
  digestHour: number;
  digestEnabled: boolean;
}

export interface RegistrationKeyRule {
  id: string;
  code: string;
  label: string;
  batch: string;
  department: string;
  degree: string;
  university: string;
  section?: string;
  active: boolean;
  createdAt?: string;
}

export interface RegistrationConfig {
  enabled: boolean;
  secretCode: string;
  keys: RegistrationKeyRule[];
}

export interface SystemStructureConfig {
  batches: string[];
  departments: string[];
  designations: string[];
  studentProfileFields: StudentProfileFieldDef[];
  branding: BrandingConfig;
  emailPreferences: EmailPreferencesConfig;
}

export type SystemSettingKey =
  | 'batches'
  | 'departments'
  | 'designations'
  | 'student_profile_fields'
  | 'branding'
  | 'email_preferences'
  | 'registration_config';

const DEFAULT_CONFIG: SystemStructureConfig = {
  batches: ['1st Year', '2nd Year', '3rd Year', '4th Year', '2023-2027', '2024-2028', '2025-2029'],
  departments: [
    'Computer Science & AI',
    'Data Science & Analytics',
    'Business & FinTech',
    'Electronics & IoT',
    'Training & Placement Cell',
  ],
  designations: [
    'TPO Head',
    'Placement Officer',
    'Placement Coordinator',
    'Faculty Coordinator',
    'Dean',
    'Professor',
    'Lab Instructor',
  ],
  studentProfileFields: [
    {
      key: 'githubUrl',
      label: 'GitHub Repository / Profile URL',
      section: 'Coding & Developer Profiles',
      fieldType: 'url',
      placeholder: 'https://github.com/username',
      required: false,
      enabled: true,
      isCore: true,
    },
    {
      key: 'linkedinUrl',
      label: 'LinkedIn Profile URL',
      section: 'Coding & Developer Profiles',
      fieldType: 'url',
      placeholder: 'https://linkedin.com/in/username',
      required: false,
      enabled: true,
      isCore: true,
    },
  ],
  branding: {
    shortName: 'ConnectX',
    fullName: 'Universal AI University',
    subtitle: 'ConnectX Placement Portal',
    logoUrl: '/connectx-logo.jpeg',
  },
  emailPreferences: {
    deliveryMode: 'hybrid',
    digestHour: 18,
    digestEnabled: true,
  },
};

const DEFAULT_REGISTRATION_CONFIG: RegistrationConfig = {
  enabled: true,
  secretCode: 'CONNECTX-2026',
  keys: [
    {
      id: 'default-key',
      code: 'CONNECTX-2026',
      label: 'Default Student Enrollment Key',
      batch: DEFAULT_CONFIG.batches[0],
      department: DEFAULT_CONFIG.departments[0],
      degree: 'B.Tech',
      university: 'Universal AI University',
      section: '',
      active: true,
    },
  ],
};

const memoryStore: Record<SystemSettingKey, unknown> = {
  batches: [...DEFAULT_CONFIG.batches],
  departments: [...DEFAULT_CONFIG.departments],
  designations: [...DEFAULT_CONFIG.designations],
  student_profile_fields: [...DEFAULT_CONFIG.studentProfileFields],
  branding: { ...DEFAULT_CONFIG.branding },
  email_preferences: { ...DEFAULT_CONFIG.emailPreferences },
  registration_config: { ...DEFAULT_REGISTRATION_CONFIG },
};

export async function getRegistrationConfig(): Promise<RegistrationConfig> {
  const cfg = await getSystemSetting<Partial<RegistrationConfig>>('registration_config');
  const enabled = cfg && typeof cfg.enabled === 'boolean' ? cfg.enabled : true;
  const rawCode = String(cfg?.secretCode ?? DEFAULT_REGISTRATION_CONFIG.secretCode).trim();
  const rawKeys = Array.isArray(cfg?.keys) ? cfg.keys : [];
  const normalizedKeys: RegistrationKeyRule[] =
    rawKeys.length > 0
      ? rawKeys
          .filter((k) => k && typeof k.code === 'string' && k.code.trim().length > 0)
          .map((k, idx) => ({
            id: String(k.id || `key-${idx + 1}`),
            code: k.code.trim(),
            label: String(k.label || k.batch || 'Cohort Key').trim(),
            batch: String(k.batch || DEFAULT_CONFIG.batches[0]).trim(),
            department: String(k.department || DEFAULT_CONFIG.departments[0]).trim(),
            degree: String(k.degree || 'B.Tech').trim(),
            university: String(k.university || 'Universal AI University').trim(),
            section: String(k.section || '').trim(),
            active: k.active !== false,
            createdAt: k.createdAt,
          }))
      : rawCode
      ? [
          {
            ...DEFAULT_REGISTRATION_CONFIG.keys[0],
            code: rawCode,
          },
        ]
      : [];

  return {
    enabled,
    secretCode: normalizedKeys.find((k) => k.active)?.code ?? rawCode,
    keys: normalizedKeys,
  };
}

export function matchActiveRegistrationKey(
  cfg: RegistrationConfig,
  enteredCode: string
): RegistrationKeyRule | null {
  const needle = enteredCode.trim().toLowerCase();
  if (!needle) return null;
  const fromKeys = cfg.keys.find((k) => k.active && k.code.trim().toLowerCase() === needle);
  if (fromKeys) return fromKeys;
  if (cfg.keys.length === 0 && cfg.secretCode.trim() && cfg.secretCode.trim().toLowerCase() === needle) {
    return {
      ...DEFAULT_REGISTRATION_CONFIG.keys[0],
      code: cfg.secretCode.trim(),
    };
  }
  return null;
}

const realtimeBus = new EventEmitter();
realtimeBus.setMaxListeners(100);

export type RealtimeEventType =
  | 'settings_changed'
  | 'directory_changed'
  | 'staff_changed'
  | 'drives_changed'
  | 'guidelines_changed';

export function publishRealtimeEvent(type: RealtimeEventType, payload: Record<string, unknown> = {}) {
  realtimeBus.emit('event', {
    type,
    payload,
    timestamp: new Date().toISOString(),
  });
}

export function subscribeRealtimeEvents(
  listener: (evt: { type: RealtimeEventType; payload: Record<string, unknown>; timestamp: string }) => void
): () => void {
  realtimeBus.on('event', listener);
  return () => {
    realtimeBus.off('event', listener);
  };
}

function isMissingSettingsTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    Boolean(err.message?.includes('system_settings'))
  );
}

export async function getSystemSetting<T>(key: SystemSettingKey): Promise<T> {
  try {
    const { data, error } = await supabaseAdmin
      .from('system_settings')
      .select('value')
      .eq('key', key)
      .maybeSingle();

    if (error) {
      if (!isMissingSettingsTableError(error)) {
        console.warn(`[systemSettings] Error reading ${key}:`, error.message);
      }
      return memoryStore[key] as T;
    }

    if (data && data.value !== null && data.value !== undefined) {
      memoryStore[key] = data.value;
      return data.value as T;
    }
  } catch {
    // fallback to memory store
  }
  return memoryStore[key] as T;
}

export async function setSystemSetting<T>(
  key: SystemSettingKey,
  value: T,
  actorId?: string
): Promise<T> {
  memoryStore[key] = value;

  try {
    const { data, error } = await supabaseAdmin
      .from('system_settings')
      .upsert(
        {
          key,
          value,
          updated_by: actorId ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      )
      .select('value')
      .single();

    if (error && !isMissingSettingsTableError(error)) {
      console.warn(`[systemSettings] Error saving ${key}:`, error.message);
    } else if (data?.value !== undefined) {
      memoryStore[key] = data.value;
    }
  } catch {
    // keep in memory store cleanly
  }

  publishRealtimeEvent('settings_changed', { key });
  return memoryStore[key] as T;
}

export async function getSystemStructureConfig(): Promise<SystemStructureConfig> {
  const [batches, departments, designations, studentProfileFields, branding, emailPreferences] =
    await Promise.all([
      getSystemSetting<string[]>('batches'),
      getSystemSetting<string[]>('departments'),
      getSystemSetting<string[]>('designations'),
      getSystemSetting<StudentProfileFieldDef[]>('student_profile_fields'),
      getSystemSetting<BrandingConfig>('branding'),
      getSystemSetting<EmailPreferencesConfig>('email_preferences'),
    ]);

  return {
    batches: Array.isArray(batches) && batches.length > 0 ? batches : DEFAULT_CONFIG.batches,
    departments:
      Array.isArray(departments) && departments.length > 0 ? departments : DEFAULT_CONFIG.departments,
    designations:
      Array.isArray(designations) && designations.length > 0 ? designations : DEFAULT_CONFIG.designations,
    studentProfileFields:
      Array.isArray(studentProfileFields) && studentProfileFields.length > 0
        ? studentProfileFields
        : DEFAULT_CONFIG.studentProfileFields,
    branding: branding && branding.shortName ? branding : DEFAULT_CONFIG.branding,
    emailPreferences:
      emailPreferences && emailPreferences.deliveryMode
        ? emailPreferences
        : DEFAULT_CONFIG.emailPreferences,
  };
}

export function cleanStringList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    const trimmed = String(item ?? '').trim().slice(0, 80);
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(trimmed);
  }
  return out;
}

const YEAR_ALIASES: Record<string, string> = {
  '1': '1st Year',
  '1st': '1st Year',
  '1st year': '1st Year',
  'first year': '1st Year',
  '2': '2nd Year',
  '2nd': '2nd Year',
  '2nd year': '2nd Year',
  'second year': '2nd Year',
  '3': '3rd Year',
  '3rd': '3rd Year',
  '3rd year': '3rd Year',
  'third year': '3rd Year',
  '4': '4th Year',
  '4th': '4th Year',
  '4th year': '4th Year',
  'fourth year': '4th Year',
};

/**
 * Smart Cohort Normalization Helper:
 * 1. Exact/case-insensitive match against configured validBatches.
 * 2. Short alias mapping ONLY if that canonical label exists in validBatches.
 * 3. Explicit fallback defaultBatch if provided and raw is empty.
 * 4. Preserves custom/legacy cohort strings cleanly instead of dropping historical data.
 */
export function normalizeBatchCohort(
  raw: string | undefined | null,
  validBatches: string[],
  defaultBatch?: string
): string {
  const trimmed = String(raw ?? '').trim().slice(0, 80);
  if (!trimmed) {
    return defaultBatch && defaultBatch.trim() ? defaultBatch.trim() : validBatches[0] || '1st Year';
  }

  const lower = trimmed.toLowerCase();
  const exact = validBatches.find((b) => b.toLowerCase() === lower);
  if (exact) return exact;

  const aliasTarget = YEAR_ALIASES[lower];
  if (aliasTarget) {
    const matchingValid = validBatches.find((b) => b.toLowerCase() === aliasTarget.toLowerCase());
    if (matchingValid) return matchingValid;
  }

  return trimmed;
}

export function getDefaultStructureConfig(): SystemStructureConfig {
  return DEFAULT_CONFIG;
}
