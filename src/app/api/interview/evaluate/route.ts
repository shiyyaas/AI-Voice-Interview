import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { evaluateInterviewTranscript } from '@/lib/evaluation/evaluator';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitHeaders,
} from '@/lib/rate-limit';
import { guestTokenMatches } from '@/lib/interview/guest-session';
import type { Json } from '@/lib/supabase/types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const { sessionId, transcript, roleTitle, guestToken } = body;

    let transcriptText = '';
    if (typeof transcript === 'string') {
      transcriptText = transcript;
    } else if (Array.isArray(transcript)) {
      transcriptText = transcript
        .map((m: any) => `${m.role === 'assistant' ? 'Interviewer' : 'Candidate'}: ${m.content}`)
        .join('\n\n');
    }

    if (!transcriptText.trim()) {
      return NextResponse.json(
        { success: false, error: 'Field "transcript" is required and cannot be empty.' },
        { status: 400 }
      );
    }

    const auth = await resolveRequestAuth(req);
    if (auth.invalidToken) {
      return NextResponse.json(
        { success: false, error: 'Invalid or expired authentication token.' },
        { status: 401 }
      );
    }

    // Check ownership before spending a model call on a transcript we may not persist.
    const persistSupabase =
      sessionId && UUID_PATTERN.test(String(sessionId)) ? getSupabaseServerClient() : null;
    let sessionRow: { user_id: string | null; metadata: unknown } | null = null;

    if (persistSupabase) {
      const { data, error: sessionLookupError } = await persistSupabase
        .from('interview_sessions')
        .select('user_id, metadata')
        .eq('id', sessionId)
        .maybeSingle();

      if (sessionLookupError) {
        console.warn('[Evaluate API] Notice looking up session:', sessionLookupError.message);
      }

      sessionRow = data;

      if (sessionRow) {
        const sessionOwner = sessionRow.user_id ?? null;
        const requester = auth.userId ?? null;

        if (sessionOwner !== requester) {
          return NextResponse.json(
            { success: false, error: 'You do not have access to this interview session.' },
            { status: 403 }
          );
        }

        if (!sessionOwner && !guestTokenMatches(sessionRow.metadata, guestToken)) {
          return NextResponse.json(
            { success: false, error: 'You do not have access to this interview session.' },
            { status: 403 }
          );
        }
      }
    }

    const evaluation = await evaluateInterviewTranscript(transcriptText, roleTitle);

    let feedbackId: string | null = null;
    if (persistSupabase && sessionRow) {
      const supabase = persistSupabase;
      const requester = auth.userId ?? null;

      const { error: sessionUpdateError } = await supabase
        .from('interview_sessions')
        .update({
          session_status: 'completed',
          ended_at: new Date().toISOString(),
          transcript: (Array.isArray(transcript) ? transcript : [{ role: 'transcript', content: transcriptText }]) as Json,
        })
        .eq('id', sessionId);

      if (sessionUpdateError) {
        console.warn('[Evaluate API] Notice updating session status:', sessionUpdateError.message);
      }

      const detailedCritiqueJson: Json = {
        competency_scores: {
          syntaxAccuracy: evaluation.competency_scores.syntaxAccuracy,
          systemArchitecture: evaluation.competency_scores.systemArchitecture,
          verbalCommunication: evaluation.competency_scores.verbalCommunication,
          problemSolving: evaluation.competency_scores.problemSolving,
          codeQuality: evaluation.competency_scores.codeQuality,
        },
        suggested_exercises: evaluation.suggested_exercises,
        evaluated_at: new Date().toISOString(),
      };

      const { data: feedbackData, error: feedbackError } = await supabase
        .from('interview_feedback')
        .insert({
          session_id: sessionId,
          user_id: requester,
          overall_score: evaluation.overall_score,
          technical_score: evaluation.technical_score,
          communication_score: evaluation.communication_score,
          confidence_score: evaluation.confidence_score,
          strengths: evaluation.strengths,
          weaknesses: evaluation.weaknesses,
          key_takeaways: evaluation.key_takeaways,
          detailed_critique: detailedCritiqueJson,
        })
        .select('id')
        .single();

      if (feedbackError) {
        console.warn('[Evaluate API] Supabase feedback record insertion note:', feedbackError.message);
      } else if (feedbackData) {
        feedbackId = feedbackData.id;
      }
    }

    return NextResponse.json({
      success: true,
      feedbackId,
      evaluation,
    });
  } catch (error: any) {
    console.error('[Evaluate API] Unhandled error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Evaluation process encountered an error.',
      },
      { status: 500 }
    );
  }
}
