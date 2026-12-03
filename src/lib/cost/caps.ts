export type CostCapCode =
  | 'transcript_too_large'
  | 'too_many_runs'
  | 'duration_exceeds_cap'
  | 'question_count_exceeds_cap'
  | 'token_budget_exceeded';

export interface CostCapInput {
  transcriptText?: string;
  transcriptChars?: number;
  runs?: number;
  durationMinutes?: number;
  questionCount?: number;
}

export interface CostCapLimits {
  maxTranscriptChars: number;
  maxEvaluationRuns: number;
  maxInterviewMinutes: number;
  maxQuestionCount: number;
  maxLlmTokensPerSession: number;
}

export type CostCapResult =
  | { ok: true; estimatedTokens: number; limits: CostCapLimits }
  | { ok: false; code: CostCapCode; error: string; limit: number; limits: CostCapLimits };

export class CostCapExceededError extends Error {
  public readonly code: CostCapCode;
  public readonly status = 429;

  constructor(code: CostCapCode, message: string) {
    super(message);
    this.name = 'CostCapExceededError';
    this.code = code;
  }
}

function readLimit(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const parsed = Number(env[key]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function getCostCapLimits(env: NodeJS.ProcessEnv = process.env): CostCapLimits {
  return {
    maxTranscriptChars: readLimit(env, 'MAX_TRANSCRIPT_CHARS', 60_000),
    maxEvaluationRuns: readLimit(env, 'MAX_EVALUATION_RUNS', 10),
    maxInterviewMinutes: readLimit(env, 'MAX_INTERVIEW_MINUTES', 120),
    maxQuestionCount: readLimit(env, 'MAX_QUESTION_COUNT', 10),
    maxLlmTokensPerSession: readLimit(env, 'MAX_LLM_TOKENS_PER_SESSION', 40_000),
  };
}

export function checkCostCaps(
  input: CostCapInput,
  env: NodeJS.ProcessEnv = process.env
): CostCapResult {
  const limits = getCostCapLimits(env);
  const chars =
    typeof input.transcriptChars === 'number'
      ? input.transcriptChars
      : (input.transcriptText?.length ?? 0);
  const runs = Math.max(1, Math.floor(input.runs ?? 1));
  const estimatedTokens = Math.ceil(chars / 4) * runs + 2_000;

  if (chars > limits.maxTranscriptChars) {
    return {
      ok: false,
      code: 'transcript_too_large',
      error: `Transcript exceeds the ${limits.maxTranscriptChars.toLocaleString()} character cap.`,
      limit: limits.maxTranscriptChars,
      limits,
    };
  }
  if (runs > limits.maxEvaluationRuns) {
    return {
      ok: false,
      code: 'too_many_runs',
      error: `Evaluation runs cannot exceed ${limits.maxEvaluationRuns}.`,
      limit: limits.maxEvaluationRuns,
      limits,
    };
  }
  if (
    typeof input.durationMinutes === 'number' &&
    input.durationMinutes > limits.maxInterviewMinutes
  ) {
    return {
      ok: false,
      code: 'duration_exceeds_cap',
      error: `Interview duration cannot exceed ${limits.maxInterviewMinutes} minutes.`,
      limit: limits.maxInterviewMinutes,
      limits,
    };
  }
  if (
    typeof input.questionCount === 'number' &&
    input.questionCount > limits.maxQuestionCount
  ) {
    return {
      ok: false,
      code: 'question_count_exceeds_cap',
      error: `Question count cannot exceed ${limits.maxQuestionCount}.`,
      limit: limits.maxQuestionCount,
      limits,
    };
  }
  if (estimatedTokens > limits.maxLlmTokensPerSession) {
    return {
      ok: false,
      code: 'token_budget_exceeded',
      error: `Estimated token use (${estimatedTokens.toLocaleString()}) exceeds the session cap of ${limits.maxLlmTokensPerSession.toLocaleString()}.`,
      limit: limits.maxLlmTokensPerSession,
      limits,
    };
  }

  return { ok: true, estimatedTokens, limits };
}

export function enforceCostCaps(input: CostCapInput, env: NodeJS.ProcessEnv = process.env): void {
  const result = checkCostCaps(input, env);
  if (!result.ok) {
    throw new CostCapExceededError(result.code, result.error);
  }
}
