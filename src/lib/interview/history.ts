import type { EvaluationPayload } from '@/lib/evaluation/evaluator';
import type { PortfolioExportData } from '@/lib/export/session-portfolio';
import type { CompetencyMetrics } from '@/lib/supabase/types';
import type { VoiceMessage } from '@/lib/voice/types';

export interface HistoryFeedback {
  overallScore: number;
  technicalScore: number;
  communicationScore: number;
  confidenceScore: number;
  strengths: string[];
  weaknesses: string[];
  suggestedExercises: string[];
  keyTakeaways: string;
  competencyScores: CompetencyMetrics;
}

export interface HistorySession {
  id: string;
  configId: string | null;
  roleTitle: string;
  status: string;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  createdAt: string;
  transcript: unknown;
  feedback: HistoryFeedback | null;
}

export interface StoredGuestSession {
  id?: string;
  sessionId: string;
  roleTitle: string;
  date: string;
  overallScore: number;
  technicalScore?: number;
  communicationScore?: number;
  evaluation?: EvaluationPayload;
  transcript?: unknown;
  durationSeconds?: number;
  candidateType?: string;
}

export const EMPTY_COMPETENCY: CompetencyMetrics = {
  syntaxAccuracy: 0,
  systemArchitecture: 0,
  verbalCommunication: 0,
  problemSolving: 0,
  codeQuality: 0,
};

function clampScore(value: unknown, fallback = 0): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(100, Math.max(0, Math.round(numeric)));
}

export function extractCompetency(
  detailedCritique: unknown,
  fallback: EvaluationPayload['competency_scores']
): CompetencyMetrics {
  if (!detailedCritique || typeof detailedCritique !== 'object') return fallback;

  const scores = (detailedCritique as { competency_scores?: unknown }).competency_scores;
  if (!scores || typeof scores !== 'object') return fallback;

  const candidate = scores as Partial<Record<keyof CompetencyMetrics, unknown>>;
  return {
    syntaxAccuracy: clampScore(candidate.syntaxAccuracy, fallback.syntaxAccuracy),
    systemArchitecture: clampScore(candidate.systemArchitecture, fallback.systemArchitecture),
    verbalCommunication: clampScore(candidate.verbalCommunication, fallback.verbalCommunication),
    problemSolving: clampScore(candidate.problemSolving, fallback.problemSolving),
    codeQuality: clampScore(candidate.codeQuality, fallback.codeQuality),
  };
}

export function extractStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function transcriptToVoiceMessages(value: unknown): VoiceMessage[] | string {
  if (typeof value === 'string' && value.trim()) return value;

  if (Array.isArray(value)) {
    const messages = value
      .map((item, index): VoiceMessage | null => {
        if (!item || typeof item !== 'object') return null;
        const record = item as { role?: unknown; content?: unknown; transcript?: unknown };
        const content =
          typeof record.content === 'string'
            ? record.content
            : typeof record.transcript === 'string'
              ? record.transcript
              : null;
        if (!content) return null;

        const role: VoiceMessage['role'] =
          record.role === 'assistant' || record.role === 'bot' ? 'assistant' : 'user';
        return {
          id: String(index + 1),
          role,
          content,
          timestamp: Date.now(),
        };
      })
      .filter((message): message is VoiceMessage => message !== null);

    if (messages.length > 0) return messages;
  }

  return 'Transcript unavailable for this session.';
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return 'Unknown date';
  const timestamp = new Date(iso).getTime();
  if (!Number.isFinite(timestamp)) return iso;

  const diffMs = Date.now() - timestamp;
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;

  return new Date(timestamp).toLocaleDateString();
}

export function historySessionToPortfolio(session: HistorySession): PortfolioExportData {
  const feedback = session.feedback;
  const overall = feedback?.overallScore ?? 0;
  const technical = feedback?.technicalScore ?? overall;
  const communication = feedback?.communicationScore ?? overall;

  return {
    sessionId: session.id,
    roleTitle: session.roleTitle,
    candidateType: 'Registered Candidate',
    date: formatRelativeDate(session.createdAt),
    durationSeconds: session.durationSeconds || undefined,
    evaluation: {
      overall_score: overall,
      technical_score: technical,
      communication_score: communication,
      confidence_score: feedback?.confidenceScore ?? overall,
      strengths: feedback?.strengths ?? [],
      weaknesses: feedback?.weaknesses ?? [],
      suggested_exercises: feedback?.suggestedExercises ?? [],
      key_takeaways: feedback?.keyTakeaways ?? '',
      competency_scores: feedback?.competencyScores ?? {
        syntaxAccuracy: technical,
        systemArchitecture: overall,
        verbalCommunication: communication,
        problemSolving: overall,
        codeQuality: technical,
      },
    },
    transcript: transcriptToVoiceMessages(session.transcript),
  };
}

export function guestRecordToPortfolio(record: StoredGuestSession): PortfolioExportData {
  const overall = record.overallScore;
  const technical = record.technicalScore ?? overall;
  const communication = record.communicationScore ?? overall;

  return {
    sessionId: record.sessionId || record.id || 'unknown-session',
    roleTitle: record.roleTitle,
    candidateType: record.candidateType || 'Guest Candidate',
    date: formatRelativeDate(record.date),
    durationSeconds: record.durationSeconds,
    evaluation:
      record.evaluation ?? {
        overall_score: overall,
        technical_score: technical,
        communication_score: communication,
        confidence_score: overall,
        strengths: ['Session completed successfully.'],
        weaknesses: ['Detailed critique was not stored for this older session.'],
        suggested_exercises: [],
        key_takeaways: `Recorded score of ${overall}% for ${record.roleTitle}.`,
        competency_scores: {
          syntaxAccuracy: technical,
          systemArchitecture: overall,
          verbalCommunication: communication,
          problemSolving: overall,
          codeQuality: technical,
        },
      },
    transcript: transcriptToVoiceMessages(record.transcript),
  };
}

export function averageCompetency(sessions: HistorySession[]): CompetencyMetrics {
  const withFeedback = sessions.filter((session) => session.feedback);
  if (withFeedback.length === 0) return EMPTY_COMPETENCY;

  const totals = { ...EMPTY_COMPETENCY };
  for (const session of withFeedback) {
    const scores = session.feedback!.competencyScores;
    totals.syntaxAccuracy += scores.syntaxAccuracy;
    totals.systemArchitecture += scores.systemArchitecture;
    totals.verbalCommunication += scores.verbalCommunication;
    totals.problemSolving += scores.problemSolving;
    totals.codeQuality += scores.codeQuality;
  }

  const count = withFeedback.length;
  return {
    syntaxAccuracy: Math.round(totals.syntaxAccuracy / count),
    systemArchitecture: Math.round(totals.systemArchitecture / count),
    verbalCommunication: Math.round(totals.verbalCommunication / count),
    problemSolving: Math.round(totals.problemSolving / count),
    codeQuality: Math.round(totals.codeQuality / count),
  };
}

export function averageGuestCompetency(records: StoredGuestSession[]): CompetencyMetrics {
  if (records.length === 0) return EMPTY_COMPETENCY;

  const totals = { ...EMPTY_COMPETENCY };
  for (const record of records) {
    const overall = record.overallScore;
    const technical = record.technicalScore ?? overall;
    const communication = record.communicationScore ?? overall;
    const scores = record.evaluation?.competency_scores ?? {
      syntaxAccuracy: technical,
      systemArchitecture: overall,
      verbalCommunication: communication,
      problemSolving: overall,
      codeQuality: technical,
    };

    totals.syntaxAccuracy += scores.syntaxAccuracy;
    totals.systemArchitecture += scores.systemArchitecture;
    totals.verbalCommunication += scores.verbalCommunication;
    totals.problemSolving += scores.problemSolving;
    totals.codeQuality += scores.codeQuality;
  }

  const count = records.length;
  return {
    syntaxAccuracy: Math.round(totals.syntaxAccuracy / count),
    systemArchitecture: Math.round(totals.systemArchitecture / count),
    verbalCommunication: Math.round(totals.verbalCommunication / count),
    problemSolving: Math.round(totals.problemSolving / count),
    codeQuality: Math.round(totals.codeQuality / count),
  };
}

export const COMPETENCY_LABELS: Record<keyof CompetencyMetrics, string> = {
  syntaxAccuracy: 'Syntax Accuracy',
  systemArchitecture: 'System Architecture',
  verbalCommunication: 'Verbal Communication',
  problemSolving: 'Problem Solving',
  codeQuality: 'Code Quality',
};

export function strongestAndWeakest(metrics: CompetencyMetrics): {
  strongest: { key: keyof CompetencyMetrics; label: string; score: number };
  weakest: { key: keyof CompetencyMetrics; label: string; score: number };
} {
  const entries = (Object.keys(metrics) as (keyof CompetencyMetrics)[]).map((key) => ({
    key,
    label: COMPETENCY_LABELS[key],
    score: metrics[key],
  }));

  const sorted = [...entries].sort((a, b) => b.score - a.score);
  return {
    strongest: sorted[0],
    weakest: sorted[sorted.length - 1],
  };
}
