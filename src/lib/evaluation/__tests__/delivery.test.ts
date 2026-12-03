import { describe, it, expect } from 'vitest';
import { analyzeDelivery } from '@/lib/evaluation/delivery';
import type { VoiceMessage } from '@/lib/voice/types';

function message(role: VoiceMessage['role'], content: string, timestamp: number): VoiceMessage {
  return { id: `${role}-${timestamp}`, role, content, timestamp };
}

describe('delivery metrics', () => {
  it('counts filler words and words per minute from candidate speech only', () => {
    const metrics = analyzeDelivery(
      [
        message('assistant', 'Tell me about caching and latency.', 0),
        message('user', 'Um, I basically used a cache, you know, because latency was high.', 1000),
      ],
      30
    );

    expect(metrics.available).toBe(true);
    expect(metrics.wordCount).toBe(12);
    expect(metrics.fillerCount).toBe(3);
    expect(metrics.wordsPerMinute).toBe(24);
    expect(metrics.fillerWords.find((item) => item.word === 'um')).toEqual({ word: 'um', count: 1 });
  });

  it('finds the longest gap between timestamped messages', () => {
    const metrics = analyzeDelivery(
      [
        message('assistant', 'Question', 0),
        message('user', 'Answer', 2000),
        message('assistant', 'Follow-up', 9000),
      ],
      60
    );
    expect(metrics.longestGapSeconds).toBe(7);
  });

  it('handles a plain transcript string without timestamps', () => {
    const metrics = analyzeDelivery('I used a cache because latency mattered.', 20);
    expect(metrics.available).toBe(true);
    expect(metrics.wordsPerMinute).toBe(21);
    expect(metrics.longestGapSeconds).toBeNull();
  });

  it('returns unavailable for empty candidate speech', () => {
    const metrics = analyzeDelivery([message('assistant', 'Hello', 0)], 30);
    expect(metrics.available).toBe(false);
    expect(metrics.wordCount).toBe(0);
  });
});
