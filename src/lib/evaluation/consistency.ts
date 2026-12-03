import type { InterviewType } from '@/lib/interview/types';
import { DIMENSION_NAMES, type DimensionName } from './dimensions';
import type { CanonicalEvaluation } from './rubric';

export interface DimensionStat {
  mean: number;
  stdDev: number;
}

export interface ConsistencyReport {
  runs: number;
  perDimension: Record<DimensionName, DimensionStat>;
  overall: DimensionStat;
  overallScores: number[];
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function summarizeScores(values: number[]): DimensionStat {
  if (values.length === 0) return { mean: 0, stdDev: 0 };
  const mean = values.reduce((total, value) => total + value, 0) / values.length;
  const variance =
    values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length;
  return { mean: round(mean), stdDev: round(Math.sqrt(variance)) };
}

export function summarizeEvaluationRuns(evaluations: CanonicalEvaluation[]): ConsistencyReport {
  const perDimension = Object.fromEntries(
    DIMENSION_NAMES.map((name) => [
      name,
      summarizeScores(
        evaluations
          .map((evaluation) => evaluation.dimensions.find((dimension) => dimension.name === name)?.score)
          .filter((score): score is number => typeof score === 'number')
      ),
    ])
  ) as Record<DimensionName, DimensionStat>;

  return {
    runs: evaluations.length,
    perDimension,
    overall: summarizeScores(evaluations.map((evaluation) => evaluation.overall_score)),
    overallScores: evaluations.map((evaluation) => evaluation.overall_score),
  };
}

export async function runRepeatedEvaluations(
  transcriptText: string,
  options: {
    roleTitle: string;
    interviewType: InterviewType;
    runs?: number;
    evaluate: (
      transcriptText: string,
      roleTitle: string,
      interviewType: InterviewType
    ) => Promise<CanonicalEvaluation>;
  }
): Promise<{ evaluations: CanonicalEvaluation[]; report: ConsistencyReport }> {
  const runs = Math.max(1, Math.min(10, Math.floor(options.runs ?? 3)));
  const evaluations: CanonicalEvaluation[] = [];

  for (let index = 0; index < runs; index += 1) {
    evaluations.push(
      await options.evaluate(transcriptText, options.roleTitle, options.interviewType)
    );
  }

  return { evaluations, report: summarizeEvaluationRuns(evaluations) };
}
