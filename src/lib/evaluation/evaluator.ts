import { GoogleGenAI, Type } from '@google/genai';
import type { CompetencyMetrics } from '@/lib/supabase/types';
import type { InterviewType } from '@/lib/interview/types';
import {
  DIMENSION_NAMES,
  dimensionLabel,
  type DimensionName,
  type DimensionScores,
} from './dimensions';
import {
  buildEvaluationPrompt,
  generateDeterministicEvaluation,
  hasCandidateSpeech,
  validateCanonicalEvaluation,
  type CanonicalDimension,
  type CanonicalEvaluation,
} from './rubric';
import {
  recordEvaluationAttempt,
  recordFallback,
  recordNoCandidateSpeech,
  recordValidationFailure,
} from './metrics';

export interface EvaluationPayload {
  overall_score: number;
  technical_score: number;
  communication_score: number;
  confidence_score: number;
  strengths: string[];
  weaknesses: string[];
  suggested_exercises: string[];
  key_takeaways: string;
  competency_scores: CompetencyMetrics;
  canonical_overall_score?: number;
  dimensions?: CanonicalDimension[];
  improvements?: string[];
  model_version?: string;
  interview_type?: InterviewType;
  schema_valid?: boolean;
}

export type EvaluationOutcome =
  | { ok: true; evaluation: EvaluationPayload }
  | { ok: false; reason: 'no_candidate_speech'; error: string };

export class NoCandidateSpeechError extends Error {
  constructor() {
    super('No captured candidate speech was found in the transcript.');
    this.name = 'NoCandidateSpeechError';
  }
}

const EVALUATION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    overall_score: { type: Type.NUMBER },
    dimensions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, enum: [...DIMENSION_NAMES] },
          score: { type: Type.INTEGER },
          justification: { type: Type.STRING },
          evidence: { type: Type.STRING },
          improvement: { type: Type.STRING },
        },
        required: ['name', 'score', 'justification', 'evidence', 'improvement'],
      },
    },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
    model_version: { type: Type.STRING },
  },
  required: ['dimensions', 'strengths', 'improvements'],
};

async function withRetry<T>(operation: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function legacyScore(score: number): number {
  return Math.min(100, Math.max(0, Math.round(score * 20)));
}

export function canonicalToLegacyPayload(
  canonical: CanonicalEvaluation,
  roleTitle: string
): EvaluationPayload {
  const scores = Object.fromEntries(
    canonical.dimensions.map((dimension) => [dimension.name, dimension.score])
  ) as DimensionScores;

  const strongest = [...canonical.dimensions].sort((a, b) => b.score - a.score)[0];
  const weakest = [...canonical.dimensions].sort((a, b) => a.score - b.score)[0];
  const technical = legacyScore(scores.technical_accuracy);
  const structure = legacyScore(scores.structure);
  const communication = legacyScore(scores.communication);
  const relevance = legacyScore(scores.relevance);

  return {
    overall_score: legacyScore(canonical.overall_score),
    technical_score: technical,
    communication_score: communication,
    confidence_score: legacyScore(scores.confidence),
    strengths: canonical.strengths,
    weaknesses: canonical.improvements,
    suggested_exercises: canonical.improvements.map((improvement) => `Practice: ${improvement}`),
    key_takeaways: `Weighted overall ${canonical.overall_score.toFixed(1)}/5 for ${roleTitle}. Strongest dimension: ${dimensionLabel(strongest.name)}. Priority improvement: ${dimensionLabel(weakest.name)}.`,
    // Legacy radar axes are derived from the canonical dimensions.
    competency_scores: {
      syntaxAccuracy: technical,
      systemArchitecture: structure,
      verbalCommunication: communication,
      problemSolving: relevance,
      codeQuality: Math.round((technical + structure) / 2),
    },
    canonical_overall_score: canonical.overall_score,
    dimensions: canonical.dimensions,
    improvements: canonical.improvements,
    model_version: canonical.model_version,
    interview_type: canonical.interview_type,
    schema_valid: canonical.schema_valid,
  };
}

export function generateFallbackEvaluation(
  transcriptText: string,
  roleTitle = 'Software Engineer',
  interviewType: InterviewType = 'technical'
): EvaluationPayload {
  return canonicalToLegacyPayload(
    generateDeterministicEvaluation(transcriptText, roleTitle, interviewType),
    roleTitle
  );
}

export async function evaluateCanonical(
  transcriptText: string,
  roleTitle = 'Software Engineer',
  interviewType: InterviewType = 'technical'
): Promise<CanonicalEvaluation> {
  if (!hasCandidateSpeech(transcriptText)) {
    recordNoCandidateSpeech();
    throw new NoCandidateSpeechError();
  }

  recordEvaluationAttempt();
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;

  if (!apiKey || apiKey === 'placeholder') {
    recordFallback();
    return generateDeterministicEvaluation(transcriptText, roleTitle, interviewType);
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: buildEvaluationPrompt({ transcriptText, roleTitle, interviewType }),
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: EVALUATION_RESPONSE_SCHEMA as never,
          abortSignal: AbortSignal.timeout(20_000),
        },
      })
    );

    const responseText = response.text;
    if (!responseText) {
      throw new Error('Empty response received from Gemini.');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      recordValidationFailure();
      console.warn('[Evaluator] Gemini returned non-JSON output; using deterministic fallback.');
      recordFallback();
      return generateDeterministicEvaluation(transcriptText, roleTitle, interviewType);
    }

    const validation = validateCanonicalEvaluation(parsed, transcriptText, interviewType);
    if (!validation.valid || !validation.evaluation) {
      recordValidationFailure();
      console.warn('[Evaluator] Rejected model output:', validation.errors.join(' '));
      recordFallback();
      return generateDeterministicEvaluation(transcriptText, roleTitle, interviewType);
    }

    return validation.evaluation;
  } catch (error) {
    console.warn('[Evaluator] Gemini evaluation error; using deterministic fallback:', error);
    recordFallback();
    return generateDeterministicEvaluation(transcriptText, roleTitle, interviewType);
  }
}

export async function evaluateInterviewTranscript(
  transcriptText: string,
  roleTitle = 'Software Engineer',
  interviewType: InterviewType = 'technical'
): Promise<EvaluationOutcome> {
  try {
    const canonical = await evaluateCanonical(transcriptText, roleTitle, interviewType);
    return { ok: true, evaluation: canonicalToLegacyPayload(canonical, roleTitle) };
  } catch (error) {
    if (error instanceof NoCandidateSpeechError) {
      return { ok: false, reason: 'no_candidate_speech', error: error.message };
    }
    throw error;
  }
}

export function dimensionNameLabel(name: DimensionName): string {
  return dimensionLabel(name);
}
