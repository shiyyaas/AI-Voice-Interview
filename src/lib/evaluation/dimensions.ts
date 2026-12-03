import type { InterviewType } from '@/lib/interview/types';

export const DIMENSION_NAMES = [
  'technical_accuracy',
  'structure',
  'relevance',
  'communication',
  'confidence',
] as const;

export type DimensionName = (typeof DIMENSION_NAMES)[number];
export type DimensionScores = Record<DimensionName, number>;
export type DimensionWeights = Record<DimensionName, number>;

export const DIMENSION_LABELS: Record<DimensionName, string> = {
  technical_accuracy: 'Technical accuracy',
  structure: 'Structure',
  relevance: 'Relevance',
  communication: 'Communication',
  confidence: 'Confidence',
};

const TECHNICAL_WEIGHTS: DimensionWeights = {
  technical_accuracy: 0.3,
  structure: 0.2,
  relevance: 0.2,
  communication: 0.2,
  confidence: 0.1,
};

export const INTERVIEW_TYPE_WEIGHTS: Record<InterviewType, DimensionWeights> = {
  technical: TECHNICAL_WEIGHTS,
  behavioral: {
    technical_accuracy: 0.1,
    structure: 0.3,
    relevance: 0.2,
    communication: 0.3,
    confidence: 0.1,
  },
  mixed: {
    technical_accuracy: 0.25,
    structure: 0.2,
    relevance: 0.2,
    communication: 0.2,
    confidence: 0.15,
  },
  system_design: {
    technical_accuracy: 0.35,
    structure: 0.25,
    relevance: 0.2,
    communication: 0.1,
    confidence: 0.1,
  },
};

export function isDimensionName(value: unknown): value is DimensionName {
  return typeof value === 'string' && (DIMENSION_NAMES as readonly string[]).includes(value);
}

export function weightsForInterviewType(
  interviewType: InterviewType | string | null | undefined
): DimensionWeights {
  if (interviewType && interviewType in INTERVIEW_TYPE_WEIGHTS) {
    return INTERVIEW_TYPE_WEIGHTS[interviewType as InterviewType];
  }
  return TECHNICAL_WEIGHTS;
}

export function dimensionLabel(name: DimensionName): string {
  return DIMENSION_LABELS[name];
}

export function clampDimensionScore(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(5, Math.max(1, Math.round(numeric)));
}

export function weightedOverallScore(
  scores: Partial<Record<DimensionName, number>>,
  interviewType: InterviewType | string | null | undefined = 'technical'
): number {
  const weights = weightsForInterviewType(interviewType);
  let total = 0;
  let weightSum = 0;

  for (const name of DIMENSION_NAMES) {
    const score = scores[name];
    if (typeof score !== 'number' || !Number.isFinite(score)) continue;
    total += score * weights[name];
    weightSum += weights[name];
  }

  if (weightSum === 0) return 1;
  return Math.round((total / weightSum) * 100) / 100;
}
