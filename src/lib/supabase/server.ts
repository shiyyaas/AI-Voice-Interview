import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';

export function getSupabaseServerConfigError(options: { requireServiceRole?: boolean } = {}): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!url || !anonKey || url.includes('placeholder-project')) {
    return 'Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.';
  }
  if (options.requireServiceRole && !serviceRoleKey) {
    return 'Guest interviews require SUPABASE_SERVICE_ROLE_KEY because guest writes bypass RLS. Add it to the server environment and redeploy.';
  }
  return null;
}

function resolveSupabaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    'https://placeholder-project.supabase.co'
  );
}

export function getSupabaseServerClient(authToken?: string): SupabaseClient<Database> {
  // Explicit condition: Use the Anon key when a user token is provided to trigger RLS.
  // Otherwise, safely fallback to the high-privilege Service Role Key for webhooks.
  const supabaseKey = authToken
    ? (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key')
    : (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key');

  return createClient<Database>(resolveSupabaseUrl(), supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: authToken
        ? {
            Authorization: `Bearer ${authToken}`,
          }
        : {},
    },
  });
}

/**
 * Anon-key client for read paths that must respect RLS. Guest writes go through
 * `getSupabaseServerClient` because the guest RLS policies are intentionally removed.
 */
export function getSupabaseAnonClient(authToken?: string): SupabaseClient<Database> {
  return createClient<Database>(
    resolveSupabaseUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      },
    }
  );
}
