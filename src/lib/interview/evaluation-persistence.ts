import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/lib/supabase/types';
import type { EvaluationPayload } from '@/lib/evaluation/evaluator';
import type { CanonicalEvaluation } from '@/lib/evaluation/rubric';
import type { InterviewType } from './types';
import type { NormalizedTranscript } from './transcript';

export async function persistEvaluation(params: {
  supabase: SupabaseClient<Database>;
  sessionId: string;
  userId: string | null;
  transcript: NormalizedTranscript;
  evaluation: EvaluationPayload;
  interviewType: InterviewType;
}): Promise<{ ok: true; feedbackId: string } | { ok: false; error: string }> {
  const { supabase, sessionId, userId, transcript, evaluation, interviewType } = params;

  const { error: sessionUpdateError } = await supabase
    .from('interview_sessions')
    .update({
      session_status: 'completed',
      ended_at: new Date().toISOString(),
      transcript: transcript.segments as unknown as Json,
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId);

  if (sessionUpdateError) {
    console.error('[EvaluationPersistence] Failed to update session:', sessionUpdateError);
    return { ok: false, error: 'Evaluation could not be saved to the interview session.' };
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
        user_id: userId,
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
    console.error('[EvaluationPersistence] Failed to persist feedback:', feedbackError);
    return { ok: false, error: 'Evaluation could not be saved. Please retry.' };
  }

  return { ok: true, feedbackId: feedbackData.id };
}

export async function replaceEvaluationRuns(params: {
  supabase: SupabaseClient<Database>;
  sessionId: string;
  userId: string | null;
  evaluations: CanonicalEvaluation[];
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase, sessionId, userId, evaluations } = params;

  const { error: deleteError } = await supabase
    .from('evaluation_runs')
    .delete()
    .eq('session_id', sessionId);

  if (deleteError) {
    console.error('[EvaluationPersistence] Failed to clear evaluation runs:', deleteError);
    return { ok: false, error: 'Could not replace evaluation runs.' };
  }

  if (evaluations.length === 0) return { ok: true };

  const rows = evaluations.map((evaluation, index) => ({
    session_id: sessionId,
    user_id: userId,
    run_number: index + 1,
    dimensions: evaluation.dimensions as unknown as Json,
    overall_score: evaluation.overall_score,
    model_version: evaluation.model_version,
  }));

  const { error: insertError } = await supabase.from('evaluation_runs').insert(rows);

  if (insertError) {
    console.error('[EvaluationPersistence] Failed to store evaluation runs:', insertError);
    return { ok: false, error: 'Could not store evaluation runs.' };
  }

  return { ok: true };
}
