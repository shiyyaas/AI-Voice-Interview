import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { guestTokenFromRequest, loadSessionForRequest } from '@/lib/interview/session-access';
import {
  mergeTranscripts,
  normalizeTranscriptInput,
  normalizeTranscriptRole,
} from '@/lib/interview/transcript';
import type { Json } from '@/lib/supabase/types';

const APPENDABLE_STATUSES = new Set(['idle', 'connecting', 'active', 'interrupted']);

interface RouteContext {
  params: { id: string };
}

export async function POST(req: NextRequest, { params }: RouteContext) {
  const auth = await resolveRequestAuth(req);
  if (auth.invalidToken) {
    return NextResponse.json(
      { success: false, error: 'Invalid or expired authentication token.' },
      { status: 401 }
    );
  }

  let body: {
    segments?: unknown;
    role?: string;
    content?: string;
    text?: string;
    timestamp?: number | string;
    guestToken?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Malformed JSON body.' }, { status: 400 });
  }

  const supabase = getSupabaseServerClient(auth.token ?? undefined);
  const loaded = await loadSessionForRequest(
    supabase,
    params.id,
    auth.userId,
    guestTokenFromRequest(req, body.guestToken)
  );
  if (!loaded.ok) {
    return NextResponse.json({ success: false, error: loaded.error }, { status: loaded.status });
  }

  if (!APPENDABLE_STATUSES.has(loaded.session.session_status)) {
    return NextResponse.json(
      {
        success: false,
        error: `Transcript cannot be appended while the session is "${loaded.session.session_status}".`,
      },
      { status: 409 }
    );
  }

  const incoming = body.segments !== undefined
    ? normalizeTranscriptInput(body.segments)
    : normalizeTranscriptInput([
        {
          role: normalizeTranscriptRole(body.role),
          content: body.content ?? body.text ?? '',
          timestamp: body.timestamp,
        },
      ]);

  if (incoming.segments.length === 0) {
    return NextResponse.json(
      { success: false, error: 'At least one non-empty transcript segment is required.' },
      { status: 400 }
    );
  }

  const merged = mergeTranscripts(
    normalizeTranscriptInput(loaded.session.transcript),
    incoming
  );

  const { error } = await supabase
    .from('interview_sessions')
    .update({
      transcript: merged.segments as unknown as Json,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.id);

  if (error) {
    console.error('[Transcript API] Failed to append transcript:', error);
    return NextResponse.json(
      { success: false, error: 'Could not append transcript segments.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    sessionId: params.id,
    appended: incoming.segments.length,
    totalSegments: merged.segments.length,
  });
}
