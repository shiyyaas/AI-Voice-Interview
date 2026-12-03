import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { guestTokenFromRequest, loadSessionForRequest } from '@/lib/interview/session-access';
import { extractDimensions } from '@/lib/interview/history';

interface RouteContext {
  params: { id: string };
}

export async function GET(req: NextRequest, { params }: RouteContext) {
  const auth = await resolveRequestAuth(req);
  if (auth.invalidToken) {
    return NextResponse.json(
      { success: false, error: 'Invalid or expired authentication token.' },
      { status: 401 }
    );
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

  const { data: feedback, error: feedbackError } = await supabase
    .from('interview_feedback')
    .select('*')
    .eq('session_id', params.id)
    .maybeSingle();

  if (feedbackError) {
    console.error('[Feedback API] Failed to load feedback:', feedbackError);
    return NextResponse.json(
      { success: false, error: 'Could not load feedback.' },
      { status: 500 }
    );
  }

  const { data: runs, error: runsError } = await supabase
    .from('evaluation_runs')
    .select('id, run_number, dimensions, overall_score, model_version, created_at')
    .eq('session_id', params.id)
    .order('run_number', { ascending: true });

  if (runsError) {
    console.error('[Feedback API] Failed to load evaluation runs:', runsError);
    return NextResponse.json(
      { success: false, error: 'Could not load evaluation runs.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    sessionId: params.id,
    feedback: feedback
      ? {
          ...feedback,
          dimensions: extractDimensions(feedback.dimensions),
        }
      : null,
    runs: (runs ?? []).map((run) => ({
      ...run,
      dimensions: extractDimensions(run.dimensions),
    })),
  });
}
