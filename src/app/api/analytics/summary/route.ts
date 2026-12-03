import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAnonClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { extractDimensions } from '@/lib/interview/history';
import {
  DIMENSION_NAMES,
  dimensionLabel,
  type DimensionName,
} from '@/lib/evaluation/dimensions';
import { getEvaluationMetrics } from '@/lib/evaluation/metrics';
import { summarizeLatency, type LatencyMetric } from '@/lib/voice/latency';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveRequestAuth(req);
    if (!auth.userId || !auth.token) {
      return NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 }
      );
    }

    const supabase = getSupabaseAnonClient(auth.token);

    const { data: sessions, error: sessionsError } = await supabase
      .from('interview_sessions')
      .select('id, session_status, started_at, ended_at, duration_seconds, metadata, created_at')
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (sessionsError) {
      return NextResponse.json(
        { success: false, error: sessionsError.message },
        { status: 500 }
      );
    }

    const sessionRows = sessions ?? [];
    const sessionIds = sessionRows.map((session) => session.id);

    let feedbackRows: Array<{
      session_id: string;
      overall_score: number | null;
      dimensions: unknown;
      created_at: string;
    }> = [];

    if (sessionIds.length > 0) {
      const { data } = await supabase
        .from('interview_feedback')
        .select('session_id, overall_score, dimensions, created_at')
        .in('session_id', sessionIds)
        .order('created_at', { ascending: true });
      feedbackRows = (data ?? []) as typeof feedbackRows;
    }

    const latencyMetrics: LatencyMetric[] = [];
    for (const session of sessionRows) {
      const metadata =
        session.metadata && typeof session.metadata === 'object'
          ? (session.metadata as Record<string, unknown>)
          : {};
      const rawMetrics = metadata.latency;
      if (!Array.isArray(rawMetrics)) continue;
      for (const rawMetric of rawMetrics) {
        if (!rawMetric || typeof rawMetric !== 'object') continue;
        const metric = rawMetric as Record<string, unknown>;
        if (!['call_start', 'first_audio', 'turn'].includes(String(metric.name))) continue;
        const durationMs = Number(metric.durationMs);
        if (!Number.isFinite(durationMs)) continue;
        latencyMetrics.push({
          name: metric.name as LatencyMetric['name'],
          durationMs: Math.max(0, durationMs),
          recordedAt:
            typeof metric.recordedAt === 'string' ? metric.recordedAt : new Date().toISOString(),
        });
      }
    }

    const completed = sessionRows.filter((session) => session.session_status === 'completed').length;
    const totals = Object.fromEntries(DIMENSION_NAMES.map((name) => [name, 0])) as Record<DimensionName, number>;
    const counts = Object.fromEntries(DIMENSION_NAMES.map((name) => [name, 0])) as Record<DimensionName, number>;
    let dimensionTotalCount = 0;
    let evidenceCount = 0;
    let schemaValidCount = 0;

    for (const row of feedbackRows) {
      const dimensions = extractDimensions(row.dimensions);
      if (dimensions.length === DIMENSION_NAMES.length) schemaValidCount += 1;
      for (const dimension of dimensions) {
        totals[dimension.name] += dimension.score;
        counts[dimension.name] += 1;
        dimensionTotalCount += 1;
        if (dimension.evidence.trim()) evidenceCount += 1;
      }
    }

    const perDimension = Object.fromEntries(
      DIMENSION_NAMES.map((name) => [
        name,
        {
          label: dimensionLabel(name),
          average: counts[name] > 0 ? Math.round((totals[name] / counts[name]) * 100) / 100 : 0,
          samples: counts[name],
        },
      ])
    );

    const ranked = DIMENSION_NAMES.map((name) => ({
      name,
      label: dimensionLabel(name),
      score: (perDimension as Record<string, { average: number }>)[name].average,
    })).sort((a, b) => a.score - b.score);

    return NextResponse.json({
      success: true,
      totalSessions: sessionRows.length,
      completedSessions: completed,
      completionRate:
        sessionRows.length > 0 ? Math.round((completed / sessionRows.length) * 100) / 100 : 0,
      perDimension,
      weakestDimension: ranked[0] ?? null,
      strongestDimension: ranked[ranked.length - 1] ?? null,
      trend: feedbackRows.map((row) => ({
        sessionId: row.session_id,
        overallScore: Number(row.overall_score) || 0,
        createdAt: row.created_at,
      })),
      schemaValidity:
        feedbackRows.length > 0
          ? Math.round((schemaValidCount / feedbackRows.length) * 100) / 100
          : 0,
      evidenceCoverage:
        dimensionTotalCount > 0
          ? Math.round((evidenceCount / dimensionTotalCount) * 100) / 100
          : 0,
      latency: summarizeLatency(latencyMetrics),
      evaluatorMetrics: getEvaluationMetrics(),
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Could not load analytics.',
      },
      { status: 500 }
    );
  }
}
