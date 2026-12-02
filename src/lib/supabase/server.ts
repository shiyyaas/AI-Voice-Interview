import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';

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
