import { describe, it, expect } from 'vitest';
import {
  AdaptiveInterviewController,
  assessAnswer,
  buildProbePrompt,
} from '@/lib/interview/adaptive';

describe('adaptive probing', () => {
  it('flags a short answer as needing a probe', () => {
    const assessment = assessAnswer('I worked on some things and helped the team.');
    expect(assessment.needsProbe).toBe(true);
    expect(assessment.reasons).toContain('too_brief');
  });

  it('accepts a specific, evidence-rich answer', () => {
    const assessment = assessAnswer(
      'First I measured p95 latency with traces, then I added a cache because the database was the bottleneck. The result was a 40 percent reduction and the trade-off was extra invalidation complexity.'
    );
    expect(assessment.needsProbe).toBe(false);
  });

  it('builds a concrete probe prompt', () => {
    const prompt = buildProbePrompt('How did you debug it?', assessAnswer('We fixed it.'));
    expect(prompt).toContain('specific example');
  });

  it('probes once per question then advances', () => {
    const controller = new AdaptiveInterviewController(['Q1', 'Q2']);
    const first = controller.recordAnswer('short');
    expect(first.action).toBe('probe');

    const second = controller.recordAnswer('still short');
    expect(second.action).toBe('next');
    if (second.action === 'next') expect(second.prompt).toBe('Q2');
  });

  it('re-prompts once on silence then advances', () => {
    const controller = new AdaptiveInterviewController(['Q1', 'Q2']);
    expect(controller.recordSilence().action).toBe('reprompt');
    expect(controller.recordSilence().action).toBe('next');
  });

  it('completes after the final question', () => {
    const controller = new AdaptiveInterviewController(['Q1']);
    expect(
      controller.recordAnswer(
        'First I measured the failure with traces, then I changed the retry policy because the timeout was too aggressive. The result was a 40 percent drop in errors, and the trade-off was a small increase in latency.'
      ).action
    ).toBe('complete');
  });
});
