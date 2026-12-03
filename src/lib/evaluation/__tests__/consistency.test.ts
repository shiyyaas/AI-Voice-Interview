import { describe, it, expect, vi } from 'vitest';
import {
  runRepeatedEvaluations,
  summarizeEvaluationRuns,
  summarizeScores,
} from '@/lib/evaluation/consistency';
import type { CanonicalEvaluation } from '@/lib/evaluation/rubric';
import type { DimensionName } from '@/lib/evaluation/dimensions';

function makeEvaluation(score: number): CanonicalEvaluation {
  return {
    overall_score: score,
    dimensions: (['technical_accuracy', 'structure', 'relevance', 'communication', 'confidence'] as DimensionName[]).map(
      (name) => ({
        name,
        score: Math.round(score),
        justification: 'j',
        evidence: 'e',
        improvement: 'i',
      })
    ),
    strengths: ['s'],
    improvements: ['a', 'b', 'c'],
    model_version: 'm',
    interview_type: 'technical',
    schema_valid: true,
  };
}

describe('summarizeScores', () => {
  it('computes mean and population standard deviation', () => {
    expect(summarizeScores([2, 4])).toEqual({ mean: 3, stdDev: 1 });
    expect(summarizeScores([])).toEqual({ mean: 0, stdDev: 0 });
  });
});

describe('summarizeEvaluationRuns', () => {
  it('aggregates per-dimension and overall statistics', () => {
    const report = summarizeEvaluationRuns([makeEvaluation(2), makeEvaluation(4)]);
    expect(report.runs).toBe(2);
    expect(report.overall).toEqual({ mean: 3, stdDev: 1 });
    expect(report.perDimension.technical_accuracy).toEqual({ mean: 3, stdDev: 1 });
    expect(report.overallScores).toEqual([2, 4]);
  });
});

describe('runRepeatedEvaluations', () => {
  it('runs the requested number of evaluations', async () => {
    const evaluate = vi.fn().mockResolvedValue(makeEvaluation(3));
    const result = await runRepeatedEvaluations('transcript', {
      roleTitle: 'Backend Engineer',
      interviewType: 'technical',
      runs: 3,
      evaluate,
    });
    expect(evaluate).toHaveBeenCalledTimes(3);
    expect(result.evaluations).toHaveLength(3);
    expect(result.report.runs).toBe(3);
  });

  it('supports 1, 5, and 10 runs', async () => {
    for (const runs of [1, 5, 10]) {
      const evaluate = vi.fn().mockResolvedValue(makeEvaluation(3));
      const result = await runRepeatedEvaluations('transcript', {
        roleTitle: 'Backend Engineer',
        interviewType: 'technical',
        runs,
        evaluate,
      });
      expect(result.report.runs).toBe(runs);
      expect(result.report.overall.stdDev).toBe(0);
    }
  });

  it('has zero variance for the deterministic fallback', async () => {
    const { generateDeterministicEvaluation } = await import('@/lib/evaluation/rubric');
    const transcript = 'Candidate: I used a read-through cache with TTLs because it reduced latency.';
    const runs = [1, 2, 3, 4, 5].map(() => generateDeterministicEvaluation(transcript, 'Backend Engineer'));
    const report = summarizeEvaluationRuns(runs);
    expect(report.overall.stdDev).toBe(0);
    expect(report.perDimension.technical_accuracy.stdDev).toBe(0);
  });

  it('clamps runs to at least one', async () => {
    const evaluate = vi.fn().mockResolvedValue(makeEvaluation(3));
    const result = await runRepeatedEvaluations('transcript', {
      roleTitle: 'Backend Engineer',
      interviewType: 'technical',
      runs: 0,
      evaluate,
    });
    expect(result.report.runs).toBe(1);
  });
});
