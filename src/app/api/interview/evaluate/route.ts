import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { checkSessionAccess } from '@/lib/supabase/ownership';
import { evaluateInterviewTranscript } from '@/lib/evaluation/evaluator';
import { hasCandidateSpeech } from '@/lib/evaluation/rubric';
import type { InterviewType } from '@/lib/interview/types';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitHeaders,
} from '@/lib/rate-limit';
import type { Json } from '@/lib/supabase/types';
import { normalizeTranscriptInput } from '@/lib/interview/transcript';
import { checkCostCaps } from '@/lib/cost/caps';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVALUATABLE_STATUSES = new Set(['completed', 'active', 'interrupted']);
const VALID_INTERVIEW_TYPES = new Set(['technical', 'behavioral', 'system_design', 'mixed']);

export async function POST(req: NextRequest) {
  try {
    const rate = checkRateLimit(`evaluate:${clientIdentifier(req)}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many evaluation requests. Please retry shortly.' },
        { status: 429, headers: rateLimitHeaders(rate) }
      );
    }

    const body = await req.json();
    const { sessionId, transcript, roleTitle, guestToken } = body as {
      sessionId?: string;
      transcript?: unknown;
      roleTitle?: string;
      guestToken?: string;
    };

    const auth = await resolveRequestAuth(req);
    if (auth.invalidToken) {
      return NextResponse.json(
        { success: false, error: 'Invalid or expired authentication token.' },
        { status: 401 }
      );
    }

    const normalizedClientTranscript = normalizeTranscriptInput(transcript);
    if (!normalizedClientTranscript.text.trim()) {
      return NextResponse.json(
        { success: false, error: 'Field "transcript" is required and cannot be empty.' },
        { status: 400 }
      );
    }
    const clientCostCap = checkCostCaps({
      transcriptText: normalizedClientTranscript.text,
      runs: 1,
    });
    if (!clientCostCap.ok) {
      return NextResponse.json(
        { success: false, error: clientCostCap.error, code: clientCostCap.code },
        { status: 429 }
      );
    }

    const isUuid = typeof sessionId === 'string' && UUID_PATTERN.test(sessionId);

    if (!isUuid) {
      if (auth.userId) {
        return NextResponse.json(
          { success: false, error: 'Field "sessionId" must be a valid UUID for authenticated evaluation.' },
          { status: 400 }
        );
      }
      const outcome = await evaluateInterviewTranscript(
        normalizedClientTranscript.text,
        roleTitle || 'Software Engineer',
        'technical'
      );
      if (!outcome.ok) {
        return NextResponse.json(
          { success: false, error: outcome.error, reason: outcome.reason },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        feedbackId: null,
        persisted: false,
        evaluation: outcome.evaluation,
      });
    }

    const supabase = getSupabaseServerClient(auth.token ?? undefined);

    const { data: sessionRow, error: sessionLookupError } = await supabase
      .from('interview_sessions')
      .select('id, user_id, config_id, session_status, transcript, guest_token_hash, duration_seconds')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessionLookupError) {
      console.error('[Evaluate API] Failed to load session:', sessionLookupError);
      return NextResponse.json(
        { success: false, error: 'Could not load the interview session.' },
        { status: 500 }
      );
    }

    if (!sessionRow) {
      return NextResponse.json(
        { success: false, error: `Interview session "${sessionId}" was not found.` },
        { status: 404 }
      );
    }

    const access = checkSessionAccess({
      sessionUserId: sessionRow.user_id,
      requesterUserId: auth.userId,
      guestTokenHash: sessionRow.guest_token_hash,
      guestToken,
    });
    if (!access.ok) {
      return NextResponse.json({ success: false, error: access.error }, { status: access.status });
    }

    if (!EVALUATABLE_STATUSES.has(sessionRow.session_status)) {
      return NextResponse.json(
        {
          success: false,
          error: `Interview session is "${sessionRow.session_status}" and cannot be evaluated.`,
        },
        { status: 409 }
      );
    }

    let resolvedRoleTitle = roleTitle || 'Software Engineer';
    let interviewType: InterviewType = 'technical';

    if (sessionRow.config_id) {
      const { data: configRow } = await supabase
        .from('interview_configs')
        .select('role_title, interview_type')
        .eq('id', sessionRow.config_id)
        .maybeSingle();

      if (configRow) {
        resolvedRoleTitle = configRow.role_title || resolvedRoleTitle;
        if (VALID_INTERVIEW_TYPES.has(configRow.interview_type)) {
          interviewType = configRow.interview_type as InterviewType;
        }
      }
    }

    const storedTranscript = normalizeTranscriptInput(sessionRow.transcript);
    const transcriptToEvaluate = hasCandidateSpeech(storedTranscript.text)
      ? storedTranscript.text
      : normalizedClientTranscript.text;

    if (!hasCandidateSpeech(transcriptToEvaluate)) {
      return NextResponse.json(
        {
          success: false,
          error: 'No captured candidate speech was found. The interview was not evaluated.',
          reason: 'no_candidate_speech',
        },
        { status: 400 }
      );
    }

    const transcriptCostCap = checkCostCaps({ transcriptText: transcriptToEvaluate, runs: 1 });
    if (!transcriptCostCap.ok) {
      return NextResponse.json(
        { success: false, error: transcriptCostCap.error, code: transcriptCostCap.code },
        { status: 429 }
      );
    }

    const outcome = await evaluateInterviewTranscript(transcriptToEvaluate, resolvedRoleTitle, interviewType);
    if (!outcome.ok) {
      return NextResponse.json(
        { success: false, error: outcome.error, reason: outcome.reason },
        { status: 400 }
      );
    }

    const evaluation = outcome.evaluation;
    const normalizedStoredTranscript: Json =
      storedTranscript.segments.length > 0
        ? (storedTranscript.segments as unknown as Json)
        : (normalizedClientTranscript.segments as unknown as Json);

    const { error: sessionUpdateError } = await supabase
      .from('interview_sessions')
      .update({
        session_status: 'completed',
        ended_at: new Date().toISOString(),
        transcript: normalizedStoredTranscript,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId);

    if (sessionUpdateError) {
      console.error('[Evaluate API] Failed to update session:', sessionUpdateError);
      return NextResponse.json(
        { success: false, error: 'Evaluation could not be saved to the interview session.' },
        { status: 500 }
      );
    }

    const detailedCritiqueJson: Json = {
      competency_scores: evaluation.competency_scores as unknown as Json,
      suggested_exercises: evaluation.suggested_exercises,
      evaluated_at: new Date().toISOString(),
      interview_type: interviewType,
      model_version: evaluation.model_version,
    };

    const { data: feedbackData, error: feedbackError } = await supabase
      .from('interview_feedback')
      .upsert(
        {
          session_id: sessionId,
          user_id: sessionRow.user_id,
          overall_score: evaluation.overall_score,
          technical_score: evaluation.technical_score,
          communication_score: evaluation.communication_score,
          confidence_score: evaluation.confidence_score,
          strengths: evaluation.strengths,
          weaknesses: evaluation.weaknesses,
          key_takeaways: evaluation.key_takeaways,
          detailed_critique: detailedCritiqueJson,
          dimensions: (evaluation.dimensions ?? []) as unknown as Json,
          improvements: evaluation.improvements ?? [],
          model_version: evaluation.model_version ?? null,
          interview_type: interviewType,
        },
        { onConflict: 'session_id' }
      )
      .select('id')
      .single();

    if (feedbackError || !feedbackData) {
      console.error('[Evaluate API] Failed to persist feedback:', feedbackError);
      return NextResponse.json(
        { success: false, error: 'Evaluation could not be saved. Please retry.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      feedbackId: feedbackData.id,
      persisted: true,
      interviewType,
      evaluation,
    });
  } catch (error: unknown) {
    console.error('[Evaluate API] Unhandled error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Evaluation process encountered an error.',
      },
      { status: 500 }
    );
  }
}
