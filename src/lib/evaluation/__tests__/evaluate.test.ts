import { describe, it, expect } from 'vitest';
import { generateFallbackEvaluation, evaluateInterviewTranscript } from '../evaluator';

describe('Evaluator Engine', () => {
  it('generates consistent heuristic fallback evaluation when no Gemini key is set', () => {
    const transcript = `
      Interviewer: Welcome! How would you design a distributed caching layer?
      Candidate: I would use Redis with a read-through and write-aside caching strategy, paired with cache invalidation policies and TTLs.
    `;

    const result = generateFallbackEvaluation(transcript, 'Senior Distributed Systems Engineer');

    expect(result.overall_score).toBeGreaterThanOrEqual(0);
    expect(result.overall_score).toBeLessThanOrEqual(100);
    expect(result.strengths.length).toBeGreaterThanOrEqual(3);
    expect(result.weaknesses.length).toBeGreaterThanOrEqual(2);
    expect(result.suggested_exercises.length).toBeGreaterThanOrEqual(3);
    expect(result.competency_scores.syntaxAccuracy).toBeGreaterThanOrEqual(0);
    expect(result.competency_scores.systemArchitecture).toBeGreaterThanOrEqual(0);
    expect(result.competency_scores.verbalCommunication).toBeGreaterThanOrEqual(0);
  });

  it('refuses to evaluate a transcript with no candidate speech', async () => {
    const result = await evaluateInterviewTranscript('', 'Frontend Engineer');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('no_candidate_speech');
  });

  it('derives canonical dimensions and evidence from the fallback', async () => {
    const transcript = 'Interviewer: Explain caching.\nCandidate: I would use a read-through cache with TTLs because it reduces database latency.';
    const result = await evaluateInterviewTranscript(transcript, 'Backend Engineer', 'technical');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.evaluation.dimensions).toHaveLength(5);
    expect(result.evaluation.improvements).toHaveLength(3);
    expect(result.evaluation.model_version).toBeDefined();
    for (const dimension of result.evaluation.dimensions ?? []) {
      expect(dimension.score).toBeGreaterThanOrEqual(1);
      expect(dimension.score).toBeLessThanOrEqual(5);
      expect(transcript.toLowerCase()).toContain(dimension.evidence.toLowerCase());
    }
  });
});
