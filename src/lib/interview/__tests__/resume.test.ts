import { describe, it, expect } from 'vitest';
import { describeResumeState, resumeTranscript } from '@/lib/interview/resume';

describe('resume scaffolding', () => {
  it('allows active and interrupted sessions to resume', () => {
    expect(describeResumeState('active', true).canResume).toBe(true);
    expect(describeResumeState('interrupted', true).nextAction).toBe('resume_call');
  });

  it('sends completed sessions to review', () => {
    expect(describeResumeState('completed', true)).toMatchObject({
      canResume: false,
      nextAction: 'review_feedback',
    });
  });

  it('normalizes saved transcript segments', () => {
    const messages = resumeTranscript([
      { role: 'assistant', content: 'Hello', timestamp: 1000 },
      { role: 'candidate', content: 'Hi' },
    ]);
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('assistant');
    expect(messages[1].role).toBe('user');
    expect(messages[1].content).toBe('Hi');
  });
});
