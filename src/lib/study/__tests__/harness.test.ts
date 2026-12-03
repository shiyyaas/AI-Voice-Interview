import { describe, it, expect } from 'vitest';
import { runStudy, toStudyCsv } from '@/lib/study/harness';
import { STUDY_ANSWERS } from '@/lib/study/fixtures';

describe('study harness', () => {
  it('runs every fixed answer for the requested runs', async () => {
    const result = await runStudy({ runs: 2 });
    expect(result.answerCount).toBe(20);
    expect(result.answers).toHaveLength(20);
    expect(result.answers.every((answer) => answer.runs === 2)).toBe(true);
    expect(result.answers.every((answer) => answer.schemaValidity === 1)).toBe(true);
    expect(result.summary.meanStdDev).toBe(0);
  });

  it('emits CSV rows for each dimension and overall', async () => {
    const result = await runStudy({ runs: 1, answers: STUDY_ANSWERS.slice(0, 1) });
    const csv = toStudyCsv(result);
    expect(csv).toContain('answer_id,role_title');
    expect(csv).toContain('technical_accuracy');
    expect(csv).toContain('overall');
    expect(csv.trim().split('\n')).toHaveLength(7);
  });
});
