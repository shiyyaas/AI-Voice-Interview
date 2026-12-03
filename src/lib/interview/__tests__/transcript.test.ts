import { describe, it, expect } from 'vitest';
import {
  mergeTranscripts,
  normalizeTranscriptInput,
  normalizeTranscriptRole,
} from '@/lib/interview/transcript';

describe('normalizeTranscriptInput', () => {
  it('parses labelled transcript strings into segments', () => {
    const result = normalizeTranscriptInput(
      'Interviewer: Tell me about caching.\nCandidate: I used TTLs.'
    );
    expect(result.segments).toEqual([
      { role: 'assistant', content: 'Tell me about caching.' },
      { role: 'user', content: 'I used TTLs.' },
    ]);
    expect(result.text).toContain('Candidate: I used TTLs.');
  });

  it('normalizes array payloads from Vapi and stored sessions', () => {
    const result = normalizeTranscriptInput([
      { role: 'bot', text: 'Hello', started_at_ms: 1000 },
      { role: 'user', transcript: 'Hi', start: 2 },
      { role: 'user', content: '   ' },
    ]);
    expect(result.segments).toEqual([
      { role: 'assistant', content: 'Hello', timestamp: 1000 },
      { role: 'user', content: 'Hi', timestamp: 2 },
    ]);
  });

  it('returns an empty transcript for unsupported input', () => {
    expect(normalizeTranscriptInput(null)).toEqual({ segments: [], text: '' });
    expect(normalizeTranscriptInput(42)).toEqual({ segments: [], text: '' });
  });

  it('normalizes roles consistently', () => {
    expect(normalizeTranscriptRole('interviewer')).toBe('assistant');
    expect(normalizeTranscriptRole('assistant')).toBe('assistant');
    expect(normalizeTranscriptRole('candidate')).toBe('user');
    expect(normalizeTranscriptRole(undefined)).toBe('user');
  });
});

describe('mergeTranscripts', () => {
  it('appends incoming segments and rebuilds the text', () => {
    const merged = mergeTranscripts(
      normalizeTranscriptInput([{ role: 'assistant', content: 'Question?' }]),
      normalizeTranscriptInput([{ role: 'user', content: 'Answer.' }])
    );
    expect(merged.segments).toHaveLength(2);
    expect(merged.text).toContain('Interviewer: Question?');
    expect(merged.text).toContain('Candidate: Answer.');
  });
});
