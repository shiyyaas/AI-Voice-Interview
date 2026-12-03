import type { VoiceMessage } from './types';

export function mergeTranscriptMessage(
  previous: VoiceMessage[],
  message: VoiceMessage
): VoiceMessage[] {
  const last = previous[previous.length - 1];
  // A final segment replaces the pending partial from the same role.
  if (last && last.role === message.role && (last.isPartial || message.isPartial)) {
    return [...previous.slice(0, -1), message];
  }
  return [...previous, message];
}
