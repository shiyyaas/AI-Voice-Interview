import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { guestTokenFromRequest, loadSessionForRequest } from '@/lib/interview/session-access';
import { normalizeTranscriptInput } from '@/lib/interview/transcript';
import { canonicalToLegacyPayload, evaluateCanonical } from '@/lib/evaluation/evaluator';
import { hasCandidateSpeech } from '@/lib/evaluation/rubric';
import { runRepeatedEvaluations } from '@/lib/evaluation/consistency';
import {
  persistEvaluation,
  replaceEvaluationRuns,
} from '@/lib/interview/evaluation-persistence';
import type { InterviewType } from '@/lib/interview/types';
import { checkCostCaps } from '@/lib/cost/caps';

const EVALUATABLE_STATUSES = new Set(['completed', 'active', 'interrupted']);
const VALID_INTERVIEW_TYPES = new Set(['technical', 'behavioral', 'mixed']);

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
    transcript?: unknown;
    roleTitle?: string;
    runs?: number;
    guestToken?: string;
  };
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

  if (!EVALUATABLE_STATUSES.has(loaded.session.session_status)) {
    return NextResponse.json(
      {
        success: false,
        error: `Interview session is "${loaded.session.session_status}" and cannot be evaluated.`,
      },
      { status: 409 }
    );
  }

  let roleTitle = body.roleTitle || 'Software Engineer';
  let interviewType: InterviewType = 'technical';

  if (loaded.session.config_id) {
    const { data: config } = await supabase
      .from('interview_configs')
      .select('role_title, interview_type')
      .eq('id', loaded.session.config_id)
      .maybeSingle();
    if (config) {
      roleTitle = config.role_title || roleTitle;
      if (VALID_INTERVIEW_TYPES.has(config.interview_type)) {
        interviewType = config.interview_type as InterviewType;
      }
    }
  }

  const storedTranscript = normalizeTranscriptInput(loaded.session.transcript);
  const clientTranscript = normalizeTranscriptInput(body.transcript);
  const transcriptToEvaluate = hasCandidateSpeech(storedTranscript.text)
    ? storedTranscript.text
    : clientTranscript.text;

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

  const runs = Math.max(1, Math.min(10, Math.floor(Number(body.runs) || 1)));
  const costCap = checkCostCaps({ transcriptText: transcriptToEvaluate, runs });
  if (!costCap.ok) {
    return NextResponse.json(
      { success: false, error: costCap.error, code: costCap.code },
      { status: 429 }
    );
  }

  const { evaluations, report } = await runRepeatedEvaluations(transcriptToEvaluate, {
    roleTitle,
    interviewType,
    runs,
    evaluate: evaluateCanonical,
  });

  const canonical = evaluations[0];
  const legacy = canonicalToLegacyPayload(canonical, roleTitle);
  const transcriptForStorage =
    storedTranscript.segments.length > 0 ? storedTranscript : clientTranscript;

  const persisted = await persistEvaluation({
    supabase,
    sessionId: params.id,
    userId: loaded.session.user_id,
    transcript: transcriptForStorage,
    evaluation: legacy,
    interviewType,
  });
  if (!persisted.ok) {
    return NextResponse.json({ success: false, error: persisted.error }, { status: 500 });
  }

  const runsStored = await replaceEvaluationRuns({
    supabase,
    sessionId: params.id,
    userId: loaded.session.user_id,
    evaluations,
  });
  if (!runsStored.ok) {
    return NextResponse.json({ success: false, error: runsStored.error }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    feedbackId: persisted.feedbackId,
    interviewType,
    evaluation: legacy,
    consistency: report,
  });
}
