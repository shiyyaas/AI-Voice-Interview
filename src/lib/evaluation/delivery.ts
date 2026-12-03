import type { VoiceMessage } from '@/lib/voice/types';

export const FILLER_WORDS = [
  'um',
  'uh',
  'like',
  'you know',
  'sort of',
  'kind of',
  'basically',
  'actually',
  'literally',
  'i mean',
  'right',
] as const;

const FILLER_PATTERN = new RegExp(`\\b(${FILLER_WORDS.join('|')})\\b`, 'gi');

export interface FillerWordCount {
  word: string;
  count: number;
}

export interface DeliveryMetrics {
  available: boolean;
  wordCount: number;
  wordsPerMinute: number | null;
  fillerCount: number;
  fillerRatePer100Words: number;
  longestGapSeconds: number | null;
  fillerWords: FillerWordCount[];
}

function round(value: number, digits = 0): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function candidateText(transcript: VoiceMessage[] | string): string {
  if (typeof transcript === 'string') return transcript.trim();
  return transcript
    .filter((message) => message.role === 'user')
    .map((message) => message.content)
    .join(' ')
    .trim();
}

function longestMessageGapSeconds(messages: VoiceMessage[]): number | null {
  const timestamps = messages
    .map((message) => message.timestamp)
    .filter((timestamp): timestamp is number => Number.isFinite(timestamp))
    .sort((a, b) => a - b);

  let longest = 0;
  for (let index = 1; index < timestamps.length; index += 1) {
    const gap = timestamps[index] - timestamps[index - 1];
    if (gap > longest && gap < 10 * 60 * 1000) longest = gap;
  }
  return timestamps.length >= 2 ? round(longest / 1000, 1) : null;
}

export function analyzeDelivery(
  transcript: VoiceMessage[] | string,
  durationSeconds?: number
): DeliveryMetrics {
  const text = candidateText(transcript);
  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  if (wordCount === 0) {
    return {
      available: false,
      wordCount: 0,
      wordsPerMinute: null,
      fillerCount: 0,
      fillerRatePer100Words: 0,
      longestGapSeconds: null,
      fillerWords: [],
    };
  }

  const counts: Record<string, number> = {};
  for (const match of text.match(FILLER_PATTERN) ?? []) {
    const word = match.toLowerCase();
    counts[word] = (counts[word] ?? 0) + 1;
  }
  const fillerWords = Object.entries(counts)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
  const fillerCount = fillerWords.reduce((total, item) => total + item.count, 0);
  const wordsPerMinute =
    typeof durationSeconds === 'number' && durationSeconds > 0
      ? round((wordCount / durationSeconds) * 60)
      : null;

  return {
    available: true,
    wordCount,
    wordsPerMinute,
    fillerCount,
    fillerRatePer100Words: round((fillerCount / wordCount) * 100, 1),
    longestGapSeconds: Array.isArray(transcript) ? longestMessageGapSeconds(transcript) : null,
    fillerWords,
  };
}
