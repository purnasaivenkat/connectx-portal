import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

function normalizeHost(raw: string): string {
  return raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_TIMEZONE: z.string().default('Asia/Kolkata'),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:5174,http://localhost:3000'),

  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_ANON_KEY: z.string().min(10, 'SUPABASE_ANON_KEY is required'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(10, 'SUPABASE_SERVICE_ROLE_KEY is required'),

  EMAIL_PROVIDER: z.enum(['smtp', 'resend', 'log']).default('smtp'),
  SMTP_HOST: z.string().default('smtp.office365.com'),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional().default('ConnectX Placement Cell <AICONNECTX@universalai.in>'),
  RESEND_API_KEY: z.string().optional().default(''),
  RESEND_FROM: z.string().optional().default('ConnectX Placement Cell <onboarding@resend.dev>'),
  REDIS_URL: z.string().optional().default(''),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success && process.env.NODE_ENV !== 'test') {
  console.error('❌ Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const data = parsed.success
  ? parsed.data
  : EnvSchema.parse({
      NODE_ENV: 'test',
      SUPABASE_URL: 'https://placeholder.supabase.co',
      SUPABASE_ANON_KEY: 'sb_publishable_test_key_placeholder',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test_key_placeholder',
      EMAIL_PROVIDER: 'log',
    });

export const env = {
  nodeEnv: data.NODE_ENV,
  port: data.PORT,
  appTimezone: data.APP_TIMEZONE,
  corsOrigins: data.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  redisUrl: data.REDIS_URL,
  supabaseUrl: data.SUPABASE_URL.replace(/\/+$/, ''),
  supabaseAnonKey: data.SUPABASE_ANON_KEY,
  supabaseServiceRoleKey: data.SUPABASE_SERVICE_ROLE_KEY,
  email: {
    provider: data.EMAIL_PROVIDER,
    smtpHost: normalizeHost(data.SMTP_HOST),
    smtpPort: data.SMTP_PORT,
    smtpSecure: data.SMTP_SECURE ?? data.SMTP_PORT === 465,
    smtpUser: data.SMTP_USER,
    smtpPassword: data.SMTP_PASSWORD ?? data.SMTP_PASS ?? '',
    smtpFrom: data.SMTP_FROM || (data.SMTP_USER ? `ConnectX Placement Cell <${data.SMTP_USER}>` : 'ConnectX Placement Cell <AICONNECTX@universalai.in>'),
    resendApiKey: data.RESEND_API_KEY,
    resendFrom: data.RESEND_FROM,
  },
};
