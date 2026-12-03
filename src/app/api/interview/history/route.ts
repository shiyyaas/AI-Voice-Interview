import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAnonClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { checkRateLimit, clientIdentifier, rateLimitHeaders } from '@/lib/rate-limit';
import {
  extractCompetency,
  extractDimensions,
  extractStringArray,
  type HistoryFeedback,
  type HistorySession,
} from '@/lib/interview/history';

export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

function parseLimit(value: string | null): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.floor(parsed));
}

function parseOffset(value: string | null): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

export async function GET(req: NextRequest) {
  try {
    const rate = checkRateLimit(`history:${clientIdentifier(req)}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many history requests. Please retry shortly.' },
        { status: 429, headers: rateLimitHeaders(rate) }
      );
    }

    const auth = await resolveRequestAuth(req);
    if (!auth.userId || !auth.token) {
      return NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 }
      );
    }

    const url = new URL(req.url);
    const limit = parseLimit(url.searchParams.get('limit'));
    const offset = parseOffset(url.searchParams.get('offset'));

    const supabase = getSupabaseAnonClient(auth.token);

    const { data: sessionRows, error: sessionsError } = await supabase
      .from('interview_sessions')
      .select(
        'id, config_id, session_status, started_at, ended_at, duration_seconds, transcript, created_at'
      )
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (sessionsError) {
      console.error('[History API] Failed to load sessions:', sessionsError);
      return NextResponse.json(
        { success: false, error: `Could not load history: ${sessionsError.message}` },
        { status: 500 }
      );
    }

    const sessions = sessionRows ?? [];
    const sessionIds = sessions.map((session) => session.id);
    const configIds = Array.from(
      new Set(
        sessions
          .map((session) => session.config_id)
          .filter((id): id is string => Boolean(id))
      )
    );

    const configTitles = new Map<string, string>();
    if (configIds.length > 0) {
      const { data: configRows } = await supabase
        .from('interview_configs')
        .select('id, role_title')
        .in('id', configIds);

      for (const config of configRows ?? []) {
        configTitles.set(config.id, config.role_title);
      }
    }

    const feedbackBySession = new Map<string, HistoryFeedback>();
    if (sessionIds.length > 0) {
      const { data: feedbackRows } = await supabase
        .from('interview_feedback')
        .select(
          'session_id, overall_score, technical_score, communication_score, confidence_score, strengths, weaknesses, key_takeaways, detailed_critique, dimensions, improvements, model_version, interview_type, created_at'
        )
        .in('session_id', sessionIds)
        .order('created_at', { ascending: true });

      for (const row of feedbackRows ?? []) {
        const overall = Number.isFinite(Number(row.overall_score)) ? Number(row.overall_score) : 0;
        const technical = Number.isFinite(Number(row.technical_score))
          ? Number(row.technical_score)
          : overall;
        const communication = Number.isFinite(Number(row.communication_score))
          ? Number(row.communication_score)
          : overall;

        feedbackBySession.set(row.session_id, {
          overallScore: overall,
          technicalScore: technical,
          communicationScore: communication,
          confidenceScore: Number.isFinite(Number(row.confidence_score))
            ? Number(row.confidence_score)
            : overall,
          strengths: extractStringArray(row.strengths),
          weaknesses: extractStringArray(row.weaknesses),
          suggestedExercises: extractStringArray(
            (row.detailed_critique as { suggested_exercises?: unknown } | null)?.suggested_exercises
          ),
          keyTakeaways: row.key_takeaways ?? '',
          competencyScores: extractCompetency(row.detailed_critique, {
            syntaxAccuracy: technical,
            systemArchitecture: overall,
            verbalCommunication: communication,
            problemSolving: overall,
            codeQuality: technical,
          }),
          dimensions: extractDimensions(row.dimensions),
          improvements: extractStringArray(row.improvements),
          modelVersion: row.model_version ?? undefined,
          interviewType: row.interview_type ?? undefined,
        });
      }
    }

    const result: HistorySession[] = sessions.map((session) => ({
      id: session.id,
      configId: session.config_id,
      roleTitle:
        (session.config_id && configTitles.get(session.config_id)) || 'Mock Interview',
      status: session.session_status,
      startedAt: session.started_at,
      endedAt: session.ended_at,
      durationSeconds: session.duration_seconds ?? 0,
      createdAt: session.created_at,
      transcript: session.transcript,
      feedback: feedbackBySession.get(session.id) ?? null,
    }));

    return NextResponse.json({
      success: true,
      sessions: result,
      pagination: {
        limit,
        offset,
        hasMore: sessions.length === limit,
      },
    });
  } catch (error: unknown) {
    console.error('[History API] Unhandled error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Could not load interview history.',
      },
      { status: 500 }
    );
  }
}
