import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { guestTokenFromRequest, loadSessionForRequest } from '@/lib/interview/session-access';
import type { LatencyMetric } from '@/lib/voice/latency';
import type { Json } from '@/lib/supabase/types';

interface RouteContext {
  params: { id: string };
}

const VALID_METRIC_NAMES = new Set(['call_start', 'first_audio', 'turn']);

function sanitizeMetrics(raw: unknown): LatencyMetric[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      name: VALID_METRIC_NAMES.has(String(item.name))
        ? (item.name as LatencyMetric['name'])
        : 'turn',
      durationMs: Math.max(0, Math.min(120_000, Math.round(Number(item.durationMs) || 0))),
      recordedAt:
        typeof item.recordedAt === 'string' ? item.recordedAt : new Date().toISOString(),
    }))
    .slice(0, 100);
}

export async function POST(req: NextRequest, { params }: RouteContext) {
  const auth = await resolveRequestAuth(req);
  if (auth.invalidToken) {
    return NextResponse.json({ success: false, error: 'Invalid token.' }, { status: 401 });
  }

  let body: { metrics?: unknown; guestToken?: string; source?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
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

  const metrics = sanitizeMetrics(body.metrics);
  const existing =
    loaded.session.metadata && typeof loaded.session.metadata === 'object'
      ? (loaded.session.metadata as Record<string, unknown>)
      : {};

  const { error } = await supabase
    .from('interview_sessions')
    .update({
      metadata: {
        ...existing,
        latency: metrics as unknown as Json,
        latencySource: typeof body.source === 'string' ? body.source.slice(0, 40) : 'browser',
        latencyUpdatedAt: new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.id);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, recorded: metrics.length });
}
