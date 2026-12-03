export interface NormalizedSegment {
  role: 'assistant' | 'user';
  content: string;
  timestamp?: number | string;
}

export interface NormalizedTranscript {
  segments: NormalizedSegment[];
  text: string;
}

export function normalizeTranscriptRole(value: unknown): 'assistant' | 'user' {
  const normalized = typeof value === 'string' ? value.toLowerCase() : '';
  return normalized === 'assistant' || normalized === 'bot' || normalized === 'interviewer'
    ? 'assistant'
    : 'user';
}

export function normalizeTranscriptInput(value: unknown): NormalizedTranscript {
  if (typeof value === 'string') {
    const text = value.trim();
    return {
      text,
      segments: text
        ? text
            .replace(/\s+(?=(?:Interviewer|Candidate|Assistant|User)\s*:)/gi, '\n')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
              const match = line.match(/^(interviewer|candidate|assistant|user)\s*:\s*(.*)$/i);
              return {
                role: normalizeTranscriptRole(match?.[1]),
                content: match ? match[2].trim() : line,
              };
            })
        : [],
    };
  }

  if (!Array.isArray(value)) {
    return { segments: [], text: '' };
  }

  const segments: NormalizedSegment[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const contentCandidate = record.content ?? record.text ?? record.transcript;
    if (typeof contentCandidate !== 'string' || !contentCandidate.trim()) continue;
    const timestampCandidate = record.timestamp ?? record.started_at_ms ?? record.start;
    segments.push({
      role: normalizeTranscriptRole(record.role),
      content: contentCandidate.trim(),
      ...(typeof timestampCandidate === 'number' || typeof timestampCandidate === 'string'
        ? { timestamp: timestampCandidate }
        : {}),
    });
  }

  return {
    segments,
    text: segments
      .map((segment) => `${segment.role === 'assistant' ? 'Interviewer' : 'Candidate'}: ${segment.content}`)
      .join('\n\n'),
  };
}

export function mergeTranscripts(
  existing: NormalizedTranscript,
  incoming: NormalizedTranscript
): NormalizedTranscript {
  const segments = [...existing.segments, ...incoming.segments];
  return {
    segments,
    text: segments
      .map((segment) => `${segment.role === 'assistant' ? 'Interviewer' : 'Candidate'}: ${segment.content}`)
      .join('\n\n'),
  };
}
