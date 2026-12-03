import type { VoiceMessage } from '@/lib/voice/types';
import { normalizeTranscriptInput } from './transcript';

export interface ResumeDescriptor {
  canResume: boolean;
  nextAction: 'resume_call' | 'review_feedback' | 'start_new';
  reason: string;
}

export function describeResumeState(status: string, hasTranscript: boolean): ResumeDescriptor {
  if (status === 'active' || status === 'interrupted' || status === 'connecting') {
    return {
      canResume: true,
      nextAction: 'resume_call',
      reason: hasTranscript
        ? 'The session can resume with its saved transcript.'
        : 'The session can resume, but no transcript has been saved yet.',
    };
  }
  if (status === 'completed') {
    return {
      canResume: false,
      nextAction: 'review_feedback',
      reason: 'The interview is complete. Review the saved feedback instead.',
    };
  }
  return {
    canResume: false,
    nextAction: 'start_new',
    reason: 'This session cannot be resumed. Start a new interview.',
  };
}

export function resumeTranscript(raw: unknown): VoiceMessage[] {
  const normalized = normalizeTranscriptInput(raw);
  return normalized.segments.map((segment, index) => ({
    id: `resume-${index + 1}`,
    role: segment.role,
    content: segment.content,
    timestamp:
      typeof segment.timestamp === 'number'
        ? segment.timestamp
        : typeof segment.timestamp === 'string'
          ? Date.parse(segment.timestamp) || Date.now()
          : Date.now(),
  }));
}
