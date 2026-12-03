import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { guestTokenFromRequest, loadSessionForRequest } from '@/lib/interview/session-access';

export async function POST(req: NextRequest) {
  const auth = await resolveRequestAuth(req);
  if (auth.invalidToken) {
    return NextResponse.json(
      { success: false, error: 'Invalid or expired authentication token.' },
      { status: 401 }
    );
  }

  let body: { sessionId?: string; guestToken?: string };
  try {
    body = (await req.json()) as { sessionId?: string; guestToken?: string };
  } catch {
    body = {};
  }

  const publicKey = (process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY || '').trim();
  const assistantId = (process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID || '').trim();
  const configured =
    Boolean(publicKey) &&
    !publicKey.includes('demo') &&
    !publicKey.includes('placeholder') &&
    Boolean(assistantId);

  if (!body.sessionId) {
    return NextResponse.json({
      success: true,
      provider: configured ? 'vapi' : 'text',
      configured,
      publicKey: configured ? publicKey : null,
      assistantId: configured ? assistantId : null,
    });
  }

  const supabase = getSupabaseServerClient(auth.token ?? undefined);
  const loaded = await loadSessionForRequest(
    supabase,
    body.sessionId,
    auth.userId,
    guestTokenFromRequest(req, body.guestToken)
  );
  if (!loaded.ok) {
    return NextResponse.json({ success: false, error: loaded.error }, { status: loaded.status });
  }

  let roleTitle = 'Mock Interview';
  if (loaded.session.config_id) {
    const { data: config } = await supabase
      .from('interview_configs')
      .select('role_title')
      .eq('id', loaded.session.config_id)
      .maybeSingle();
    roleTitle = config?.role_title ?? roleTitle;
  }

  return NextResponse.json({
    success: true,
    sessionId: body.sessionId,
    roleTitle,
    status: loaded.session.session_status,
    provider: configured ? 'vapi' : 'text',
    configured,
    publicKey: configured ? publicKey : null,
    assistantId: configured ? assistantId : null,
  });
}
