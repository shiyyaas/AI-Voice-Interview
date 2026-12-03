import type { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';
import { checkSessionAccess } from '@/lib/supabase/ownership';

export function guestTokenFromRequest(req: NextRequest, bodyToken?: string | null): string | null {
  if (bodyToken) return bodyToken;
  const header = req.headers.get('x-guest-token');
  if (header) return header;
  return new URL(req.url).searchParams.get('guest_token');
}

export async function loadSessionForRequest(
  supabase: SupabaseClient<Database>,
  sessionId: string,
  requesterUserId: string | null,
  guestToken: string | null
): Promise<
  | { ok: true; session: Database['public']['Tables']['interview_sessions']['Row'] }
  | { ok: false; status: 401 | 403 | 404 | 500; error: string }
> {
  const { data: session, error } = await supabase
    .from('interview_sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle();

  if (error) {
    console.error('[SessionAccess] Failed to load session:', error);
    return { ok: false, status: 500, error: 'Could not load the interview session.' };
  }
  if (!session) {
    return { ok: false, status: 404, error: `Interview session "${sessionId}" was not found.` };
  }

  const access = checkSessionAccess({
    sessionUserId: session.user_id,
    requesterUserId,
    guestTokenHash: session.guest_token_hash,
    guestToken,
  });
  if (!access.ok) {
    return { ok: false, status: access.status, error: access.error };
  }

  return { ok: true, session };
}
