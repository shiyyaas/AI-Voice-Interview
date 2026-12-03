import { describe, it, expect } from 'vitest';
import { mergeTranscriptMessage } from '@/lib/voice/messages';
import type { VoiceMessage } from '@/lib/voice/types';

const base = { id: '1', role: 'assistant' as const, content: 'Hello', timestamp: 1 };

describe('mergeTranscriptMessage', () => {
  it('replaces a partial message with the final message from the same role', () => {
    const partial: VoiceMessage = { ...base, content: 'Hel', isPartial: true };
    const final: VoiceMessage = { ...base, content: 'Hello there', isPartial: false };
    const result = mergeTranscriptMessage([partial], final);
    expect(result).toHaveLength(1);
    expect(result[0].content).toBe('Hello there');
    expect(result[0].isPartial).toBe(false);
  });

  it('replaces a final message when a partial arrives for the same role', () => {
    const final: VoiceMessage = { ...base, content: 'Hello there', isPartial: false };
    const partial: VoiceMessage = { ...base, id: '2', content: 'Hello', isPartial: true };
    const result = mergeTranscriptMessage([final], partial);
    expect(result).toHaveLength(1);
    expect(result[0].content).toBe('Hello');
  });

  it('appends messages from different roles', () => {
    const assistant: VoiceMessage = { ...base, content: 'Question?' };
    const user: VoiceMessage = { ...base, id: '2', role: 'user', content: 'Answer.' };
    const result = mergeTranscriptMessage([assistant], user);
    expect(result).toHaveLength(2);
  });

  it('appends consecutive final messages from the same role', () => {
    const first: VoiceMessage = { ...base, content: 'One.' };
    const second: VoiceMessage = { ...base, id: '2', content: 'Two.' };
    const result = mergeTranscriptMessage([first], second);
    expect(result).toHaveLength(2);
  });
});
