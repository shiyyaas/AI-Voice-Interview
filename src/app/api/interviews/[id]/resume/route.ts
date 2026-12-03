import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { guestTokenFromRequest, loadSessionForRequest } from '@/lib/interview/session-access';
import { describeResumeState, resumeTranscript } from '@/lib/interview/resume';

interface RouteContext {
  params: { id: string };
}

export async function GET(req: NextRequest, { params }: RouteContext) {
  const auth = await resolveRequestAuth(req);
  if (auth.invalidToken) {
    return NextResponse.json({ success: false, error: 'Invalid token.' }, { status: 401 });
  }

  const supabase = getSupabaseServerClient(auth.token ?? undefined);
  const loaded = await loadSessionForRequest(
    supabase,
    params.id,
    auth.userId,
    guestTokenFromRequest(req)
  );
  if (!loaded.ok) {
    return NextResponse.json({ success: false, error: loaded.error }, { status: loaded.status });
  }

  let config: { role_title: string; interview_type: string; system_prompt: string | null } | null = null;
  if (loaded.session.config_id) {
    const { data } = await supabase
      .from('interview_configs')
      .select('role_title, interview_type, system_prompt')
      .eq('id', loaded.session.config_id)
      .maybeSingle();
    config = data ?? null;
  }

  const transcript = resumeTranscript(loaded.session.transcript);
  const resume = describeResumeState(loaded.session.session_status, transcript.length > 0);

  return NextResponse.json({
    success: true,
    sessionId: loaded.session.id,
    status: loaded.session.session_status,
    roleTitle: config?.role_title ?? 'Software Engineer',
    interviewType: config?.interview_type ?? 'technical',
    systemPrompt: config?.system_prompt ?? null,
    transcript,
    resume,
  });
}
