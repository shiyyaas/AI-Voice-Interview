import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { guestTokenFromRequest, loadSessionForRequest } from '@/lib/interview/session-access';
import type { SessionStatus } from '@/lib/supabase/types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  idle: ['connecting', 'active', 'cancelled'],
  connecting: ['active', 'failed', 'cancelled'],
  active: ['interrupted', 'completed', 'failed', 'cancelled'],
  interrupted: ['active', 'completed', 'cancelled'],
  completed: [],
  failed: [],
  cancelled: [],
};

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);

interface RouteContext {
  params: { id: string };
}

async function resolveContext(req: NextRequest, id: string) {
  if (!UUID_PATTERN.test(id)) {
    return {
      error: NextResponse.json(
        { success: false, error: 'Interview id must be a valid UUID.' },
        { status: 400 }
      ),
    };
  }

  const auth = await resolveRequestAuth(req);
  if (auth.invalidToken) {
    return {
      error: NextResponse.json(
        { success: false, error: 'Invalid or expired authentication token.' },
        { status: 401 }
      ),
    };
  }

  const supabase = getSupabaseServerClient(auth.token ?? undefined);
  const loaded = await loadSessionForRequest(
    supabase,
    id,
    auth.userId,
    guestTokenFromRequest(req)
  );

  if (!loaded.ok) {
    return {
      error: NextResponse.json(
        { success: false, error: loaded.error },
        { status: loaded.status }
      ),
    };
  }

  return { auth, supabase, session: loaded.session };
}

function publicSession(session: Record<string, unknown>) {
  const { guest_token_hash: _guestTokenHash, ...rest } = session;
  return rest;
}

export async function GET(req: NextRequest, { params }: RouteContext) {
  const context = await resolveContext(req, params.id);
  if ('error' in context && context.error) return context.error;

  let config: { role_title: string; interview_type: string } | null = null;
  if (context.session.config_id) {
    const { data } = await context.supabase
      .from('interview_configs')
      .select('role_title, interview_type')
      .eq('id', context.session.config_id)
      .maybeSingle();
    config = data ?? null;
  }

  return NextResponse.json({
    success: true,
    interview: {
      ...publicSession(context.session as unknown as Record<string, unknown>),
      roleTitle: config?.role_title ?? 'Mock Interview',
      interviewType: config?.interview_type ?? 'technical',
    },
  });
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const context = await resolveContext(req, params.id);
  if ('error' in context && context.error) return context.error;

  let body: { status?: string };
  try {
    body = (await req.json()) as { status?: string };
  } catch {
    return NextResponse.json({ success: false, error: 'Malformed JSON body.' }, { status: 400 });
  }

  const nextStatus = body.status;
  if (!nextStatus || !(nextStatus in ALLOWED_TRANSITIONS)) {
    return NextResponse.json(
      { success: false, error: 'A valid "status" is required.' },
      { status: 400 }
    );
  }

  const currentStatus = context.session.session_status;
  if (!(ALLOWED_TRANSITIONS[currentStatus] ?? []).includes(nextStatus)) {
    return NextResponse.json(
      {
        success: false,
        error: `Cannot transition from "${currentStatus}" to "${nextStatus}".`,
      },
      { status: 409 }
    );
  }

  const now = new Date().toISOString();
  const update: {
    session_status: SessionStatus;
    updated_at: string;
    started_at?: string;
    ended_at?: string;
  } = {
    session_status: nextStatus as SessionStatus,
    updated_at: now,
  };

  if (nextStatus === 'active' && !context.session.started_at) {
    update.started_at = now;
  }
  if (TERMINAL_STATUSES.has(nextStatus)) {
    update.ended_at = now;
  }

  const { data, error } = await context.supabase
    .from('interview_sessions')
    .update(update)
    .eq('id', params.id)
    .select('*')
    .single();

  if (error || !data) {
    console.error('[Interviews API] Failed to update status:', error);
    return NextResponse.json(
      { success: false, error: 'Could not update the interview status.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    interview: publicSession(data as unknown as Record<string, unknown>),
  });
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  const context = await resolveContext(req, params.id);
  if ('error' in context && context.error) return context.error;

  const { error } = await context.supabase
    .from('interview_sessions')
    .delete()
    .eq('id', params.id);

  if (error) {
    console.error('[Interviews API] Failed to delete session:', error);
    return NextResponse.json(
      { success: false, error: 'Could not delete the interview.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, deleted: true, sessionId: params.id });
}
