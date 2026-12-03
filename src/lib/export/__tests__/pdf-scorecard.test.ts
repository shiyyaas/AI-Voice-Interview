import { describe, it, expect } from 'vitest';
import { buildScorecardLines } from '@/lib/export/pdf-scorecard';
import { generateDeterministicEvaluation } from '@/lib/evaluation/rubric';
import { canonicalToLegacyPayload } from '@/lib/evaluation/evaluator';

const canonical = generateDeterministicEvaluation(
  'Interviewer: How do you debug latency?\nCandidate: First I measured p95 latency with traces. Then I added a cache because the database was the bottleneck. The result was a 40 percent reduction, and the trade-off was extra invalidation complexity.',
  'Backend Engineer',
  'technical'
);
const evaluation = canonicalToLegacyPayload(canonical, 'Backend Engineer');

const data = {
  sessionId: '11111111-2222-4333-8444-555555555555',
  roleTitle: 'Backend Engineer',
  candidateType: 'Guest Candidate',
  date: 'Just now',
  evaluation,
  transcript: [],
};

describe('PDF scorecard builder', () => {
  it('includes the canonical score and evidence', () => {
    const lines = buildScorecardLines(data);
    expect(lines[0]).toContain('InterviewLoop');
    expect(lines.join('\n')).toContain('Weighted overall');
    expect(lines.join('\n')).toContain('Evidence:');
    expect(lines.join('\n')).toContain('Next step:');
  });

  it('strips non-ASCII characters that standard PDF fonts cannot render', () => {
    const lines = buildScorecardLines({
      ...data,
      evaluation: { ...evaluation, key_takeaways: 'A “smart” answer — with an ellipsis…' },
    });
    expect(lines.join('\n')).toContain('"smart"');
    expect(lines.join('\n')).not.toContain('“');
  });
});
