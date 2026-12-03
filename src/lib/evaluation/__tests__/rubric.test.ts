import { describe, it, expect } from 'vitest';
import {
  DIMENSION_NAMES,
  type DimensionName,
} from '@/lib/evaluation/dimensions';
import {
  MAX_EVIDENCE_WORDS,
  hasCandidateSpeech,
  validateCanonicalEvaluation,
} from '@/lib/evaluation/rubric';

const TRANSCRIPT = [
  'Interviewer: Tell me about caching.',
  'Candidate: I used a read-through cache with TTLs because it reduced latency.',
].join('\n');

function makeRaw(overrides: Record<string, unknown> = {}) {
  return {
    dimensions: DIMENSION_NAMES.map((name: DimensionName) => ({
      name,
      score: 4,
      justification: 'Clear and relevant.',
      evidence: 'read-through cache with TTLs',
      improvement: 'Add failure-mode analysis.',
    })),
    strengths: ['Explains trade-offs clearly.'],
    improvements: ['Add metrics.', 'Discuss failure modes.', 'Practise concise answers.'],
    model_version: 'test-model',
    ...overrides,
  };
}

describe('validateCanonicalEvaluation', () => {
  it('accepts a complete evidence-grounded evaluation', () => {
    const result = validateCanonicalEvaluation(makeRaw(), TRANSCRIPT, 'technical');
    expect(result.valid).toBe(true);
    expect(result.evaluation?.dimensions).toHaveLength(5);
    expect(result.evaluation?.overall_score).toBeGreaterThanOrEqual(1);
    expect(result.evaluation?.overall_score).toBeLessThanOrEqual(5);
    expect(result.evaluation?.schema_valid).toBe(true);
  });

  it('rejects a score outside the 1-5 rubric', () => {
    const raw = makeRaw();
    raw.dimensions[0] = { ...raw.dimensions[0], score: 6 };
    const result = validateCanonicalEvaluation(raw, TRANSCRIPT);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('between 1 and 5');
  });

  it('rejects evidence longer than the word cap', () => {
    const raw = makeRaw();
    raw.dimensions[0] = {
      ...raw.dimensions[0],
      evidence: `${'word '.repeat(MAX_EVIDENCE_WORDS + 1)}read-through cache`,
    };
    const result = validateCanonicalEvaluation(raw, TRANSCRIPT);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('at most');
  });

  it('rejects evidence that is not a verbatim transcript quote', () => {
    const raw = makeRaw();
    raw.dimensions[0] = { ...raw.dimensions[0], evidence: 'invented quotation' };
    const result = validateCanonicalEvaluation(raw, TRANSCRIPT);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('verbatim');
  });

  it('rejects missing and duplicate dimensions', () => {
    const missing = makeRaw();
    missing.dimensions = missing.dimensions.slice(0, 4);
    expect(validateCanonicalEvaluation(missing, TRANSCRIPT).valid).toBe(false);

    const duplicate = makeRaw();
    duplicate.dimensions = [...duplicate.dimensions.slice(0, 4), duplicate.dimensions[0]];
    expect(validateCanonicalEvaluation(duplicate, TRANSCRIPT).valid).toBe(false);
  });

  it('requires exactly three improvements', () => {
    const raw = makeRaw({ improvements: ['Only one.'] });
    const result = validateCanonicalEvaluation(raw, TRANSCRIPT);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('exactly three');
  });
});

describe('hasCandidateSpeech', () => {
  it('detects candidate speech', () => {
    expect(hasCandidateSpeech(TRANSCRIPT)).toBe(true);
  });

  it('rejects interviewer-only transcripts', () => {
    expect(hasCandidateSpeech('Interviewer: Tell me about caching.')).toBe(false);
  });

  it('rejects whitespace-only transcripts', () => {
    expect(hasCandidateSpeech('   ')).toBe(false);
  });
});
