import { describe, it, expect } from 'vitest';
import {
  buildAgreementReport,
  cohenKappa,
  icc21,
  parseRatingCsv,
} from '@/lib/study/agreement';
import type { StudyRunResult } from '@/lib/study/harness';

describe('human agreement', () => {
  it('returns 1 for perfect agreement', () => {
    expect(cohenKappa([[1, 1], [2, 2], [3, 3], [4, 4]])).toBe(1);
  });

  it('returns a lower value for disagreement', () => {
    expect(cohenKappa([[1, 4], [2, 3], [3, 2], [4, 1]])).toBeLessThan(0.5);
  });

  it('computes perfect ICC', () => {
    expect(icc21([[5, 5], [4, 4], [3, 3], [2, 2]])).toBe(1);
  });

  it('parses rating CSV and ignores blank rows', () => {
    const ratings = parseRatingCsv('answer_id,human_score\nanswer-01,4\nanswer-02,\n');
    expect(ratings).toEqual({ 'answer-01': 4 });
  });

  it('builds an agreement report', () => {
    const study = {
      answers: [
        { id: 'answer-01', report: { overall: { mean: 4, stdDev: 0 } } },
        { id: 'answer-02', report: { overall: { mean: 3, stdDev: 0 } } },
      ],
    } as unknown as StudyRunResult;
    const report = buildAgreementReport({ 'answer-01': 4, 'answer-02': 3 }, study);
    expect(report.answersCompared).toBe(2);
    expect(report.cohenKappa).toBe(1);
    expect(report.observedAgreement).toBe(1);
  });
});
