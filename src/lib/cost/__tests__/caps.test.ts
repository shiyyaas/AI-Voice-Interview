import { describe, it, expect } from 'vitest';
import { checkCostCaps, enforceCostCaps, CostCapExceededError } from '@/lib/cost/caps';

const env = {
  MAX_TRANSCRIPT_CHARS: '100',
  MAX_EVALUATION_RUNS: '10',
  MAX_INTERVIEW_MINUTES: '30',
  MAX_QUESTION_COUNT: '8',
  MAX_LLM_TOKENS_PER_SESSION: '2200',
} as unknown as NodeJS.ProcessEnv;

describe('cost caps', () => {
  it('allows requests inside the caps', () => {
    const result = checkCostCaps({ transcriptText: 'a'.repeat(80), runs: 2 }, env);
    expect(result.ok).toBe(true);
  });

  it('rejects an oversized transcript', () => {
    const result = checkCostCaps({ transcriptText: 'a'.repeat(101) }, env);
    expect(result).toMatchObject({ ok: false, code: 'transcript_too_large' });
  });

  it('rejects too many runs', () => {
    const result = checkCostCaps({ runs: 11 }, env);
    expect(result).toMatchObject({ ok: false, code: 'too_many_runs' });
  });

  it('rejects excessive duration and question count', () => {
    expect(checkCostCaps({ durationMinutes: 31 }, env)).toMatchObject({
      ok: false,
      code: 'duration_exceeds_cap',
    });
    expect(checkCostCaps({ questionCount: 9 }, env)).toMatchObject({
      ok: false,
      code: 'question_count_exceeds_cap',
    });
  });

  it('fails closed on the token budget', () => {
    const result = checkCostCaps({ transcriptText: 'a'.repeat(100), runs: 10 }, env);
    expect(result).toMatchObject({ ok: false, code: 'token_budget_exceeded' });
  });

  it('throws a typed error from enforceCostCaps', () => {
    expect(() => enforceCostCaps({ runs: 11 }, env)).toThrow(CostCapExceededError);
  });
});
