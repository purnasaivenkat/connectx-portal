import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env.js';

/**
 * Service-role Supabase client for privileged backend operations,
 * Storage signed URLs, and server-side RBAC-checked queries.
 * Works with both legacy JWT keys and sb_secret_ keys.
 */
export const supabaseAdmin: SupabaseClient = createClient(
  env.supabaseUrl,
  env.supabaseServiceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

/**
 * Public/Anon Supabase client for user sign-in, sign-up, and token verification.
 * Works with both legacy JWT anon keys and sb_publishable_ keys.
 */
export const supabaseAuthClient: SupabaseClient = createClient(
  env.supabaseUrl,
  env.supabaseAnonKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

/**
 * Creates a request-scoped Supabase client impersonating an authenticated user JWT
 * when RLS-scoped reads/writes are desired.
 */
export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}
