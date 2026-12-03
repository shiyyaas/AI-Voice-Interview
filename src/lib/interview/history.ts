import type { EvaluationPayload } from '@/lib/evaluation/evaluator';
import type { PortfolioExportData } from '@/lib/export/session-portfolio';
import type { CompetencyMetrics } from '@/lib/supabase/types';
import type { VoiceMessage } from '@/lib/voice/types';
import {
  DIMENSION_NAMES,
  dimensionLabel,
  isDimensionName,
  type DimensionName,
} from '@/lib/evaluation/dimensions';
import type { CanonicalDimension } from '@/lib/evaluation/rubric';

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
  dimensions?: CanonicalDimension[];
  improvements?: string[];
  modelVersion?: string;
  interviewType?: string;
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
  schemaVersion?: number;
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

export function extractDimensions(value: unknown): CanonicalDimension[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): CanonicalDimension | null => {
      if (!item || typeof item !== 'object') return null;
      const record = item as Record<string, unknown>;
      if (!isDimensionName(record.name)) return null;
      const score = Number(record.score);
      if (!Number.isFinite(score)) return null;
      return {
        name: record.name,
        score: Math.min(5, Math.max(1, Math.round(score))),
        justification: typeof record.justification === 'string' ? record.justification : '',
        evidence: typeof record.evidence === 'string' ? record.evidence : '',
        improvement: typeof record.improvement === 'string' ? record.improvement : '',
      };
    })
    .filter((item): item is CanonicalDimension => item !== null);
}

function timestampToMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1_000_000_000_000 ? Math.round(value * 1000) : Math.round(value);
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return timestampToMs(numeric);
  }
  return null;
}

export function transcriptToVoiceMessages(value: unknown): VoiceMessage[] | string {
  if (typeof value === 'string' && value.trim()) return value;

  if (Array.isArray(value)) {
    const messages = value
      .map((item, index): VoiceMessage | null => {
        if (!item || typeof item !== 'object') return null;
        const record = item as {
          role?: unknown;
          content?: unknown;
          text?: unknown;
          transcript?: unknown;
          timestamp?: unknown;
          started_at_ms?: unknown;
          start?: unknown;
        };
        const content =
          typeof record.content === 'string'
            ? record.content
            : typeof record.text === 'string'
              ? record.text
              : typeof record.transcript === 'string'
                ? record.transcript
                : null;
        if (!content || !content.trim()) return null;

        const role: VoiceMessage['role'] =
          record.role === 'assistant' || record.role === 'bot' || record.role === 'interviewer'
            ? 'assistant'
            : 'user';
        const timestamp =
          timestampToMs(record.timestamp) ??
          timestampToMs(record.started_at_ms) ??
          timestampToMs(record.start) ??
          Date.now();

        return {
          id: String(index + 1),
          role,
          content: content.trim(),
          timestamp,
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

  const diffMs = Math.max(0, Date.now() - timestamp);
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
  const overall = clampScore(feedback?.overallScore, 0);
  const technical = clampScore(feedback?.technicalScore, overall);
  const communication = clampScore(feedback?.communicationScore, overall);

  return {
    sessionId: session.id,
    roleTitle: session.roleTitle,
    candidateType: 'Registered Candidate',
    date: formatRelativeDate(session.endedAt ?? session.startedAt ?? session.createdAt),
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
      dimensions: feedback?.dimensions,
      improvements: feedback?.improvements,
      model_version: feedback?.modelVersion,
      interview_type: feedback?.interviewType as PortfolioExportData['evaluation']['interview_type'],
    },
    transcript: transcriptToVoiceMessages(session.transcript),
  };
}

export function guestRecordToPortfolio(record: StoredGuestSession): PortfolioExportData {
  const overall = clampScore(record.overallScore, 0);
  const technical = clampScore(record.technicalScore, overall);
  const communication = clampScore(record.communicationScore, overall);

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
    const overall = clampScore(record.overallScore, 0);
    const technical = clampScore(record.technicalScore, overall);
    const communication = clampScore(record.communicationScore, overall);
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

export type DimensionAverages = Record<DimensionName, number>;

export const EMPTY_DIMENSION_AVERAGES: DimensionAverages = {
  technical_accuracy: 0,
  structure: 0,
  relevance: 0,
  communication: 0,
  confidence: 0,
};

function averageDimensionList(dimensionLists: CanonicalDimension[][]): DimensionAverages {
  const lists = dimensionLists.filter((list) => list.length > 0);
  if (lists.length === 0) return { ...EMPTY_DIMENSION_AVERAGES };

  const totals = { ...EMPTY_DIMENSION_AVERAGES };
  const counts = { ...EMPTY_DIMENSION_AVERAGES };

  for (const list of lists) {
    for (const dimension of list) {
      totals[dimension.name] += dimension.score;
      counts[dimension.name] += 1;
    }
  }

  return Object.fromEntries(
    DIMENSION_NAMES.map((name) => [
      name,
      counts[name] > 0 ? Math.round((totals[name] / counts[name]) * 100) / 100 : 0,
    ])
  ) as DimensionAverages;
}

export function averageDimensions(sessions: HistorySession[]): DimensionAverages {
  return averageDimensionList(
    sessions.map((session) => session.feedback?.dimensions ?? []).filter((list) => list.length > 0)
  );
}

export function averageGuestDimensions(records: StoredGuestSession[]): DimensionAverages {
  return averageDimensionList(
    records.map((record) => record.evaluation?.dimensions ?? []).filter((list) => list.length > 0)
  );
}

export function strongestAndWeakestDimensions(metrics: DimensionAverages): {
  strongest: { name: DimensionName; label: string; score: number };
  weakest: { name: DimensionName; label: string; score: number };
} {
  const entries = DIMENSION_NAMES.map((name) => ({
    name,
    label: dimensionLabel(name),
    score: metrics[name],
  }));
  const sorted = [...entries].sort((a, b) => b.score - a.score);
  return { strongest: sorted[0], weakest: sorted[sorted.length - 1] };
}
