import { describe, it, expect } from 'vitest';
import {
  extractCompetency,
  formatRelativeDate,
  guestRecordToPortfolio,
  historySessionToPortfolio,
  strongestAndWeakest,
  type HistorySession,
  type StoredGuestSession,
} from '@/lib/interview/history';

const fallback = {
  syntaxAccuracy: 60,
  systemArchitecture: 61,
  verbalCommunication: 62,
  problemSolving: 63,
  codeQuality: 64,
};

describe('history helpers', () => {
  it('extracts competency scores from detailed critique with clamping', () => {
    expect(
      extractCompetency(
        { competency_scores: { syntaxAccuracy: 120, systemArchitecture: -5 } },
        fallback
      )
    ).toEqual({
      syntaxAccuracy: 100,
      systemArchitecture: 0,
      verbalCommunication: 62,
      problemSolving: 63,
      codeQuality: 64,
    });
  });

  it('falls back when detailed critique is malformed', () => {
    expect(extractCompetency(null, fallback)).toEqual(fallback);
    expect(extractCompetency({ competency_scores: 'nope' }, fallback)).toEqual(fallback);
  });

  it('formats relative dates and preserves unparseable values', () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    expect(formatRelativeDate(twoHoursAgo)).toBe('2 hours ago');
    expect(formatRelativeDate('Just now')).toBe('Just now');
    expect(formatRelativeDate(null)).toBe('Unknown date');
  });

  it('maps an authenticated history session to portfolio data', () => {
    const session: HistorySession = {
      id: 'session-1',
      configId: 'config-1',
      roleTitle: 'Backend Engineer',
      status: 'completed',
      startedAt: null,
      endedAt: null,
      durationSeconds: 240,
      createdAt: new Date().toISOString(),
      transcript: [{ role: 'assistant', content: 'Tell me about caching.' }],
      feedback: {
        overallScore: 80,
        technicalScore: 82,
        communicationScore: 78,
        confidenceScore: 81,
        strengths: ['Clear'],
        weaknesses: ['Metrics'],
        suggestedExercises: ['Practice TTLs'],
        keyTakeaways: 'Solid.',
        competencyScores: {
          syntaxAccuracy: 83,
          systemArchitecture: 79,
          verbalCommunication: 78,
          problemSolving: 80,
          codeQuality: 82,
        },
      },
    };

    const portfolio = historySessionToPortfolio(session);
    expect(portfolio.sessionId).toBe('session-1');
    expect(portfolio.evaluation.overall_score).toBe(80);
    expect(Array.isArray(portfolio.transcript)).toBe(true);
    expect(portfolio.candidateType).toBe('Registered Candidate');
  });

  it('synthesizes a portfolio for legacy guest records without stored evaluation', () => {
    const legacy: StoredGuestSession = {
      sessionId: 'guest-legacy',
      roleTitle: 'Frontend Engineer',
      date: 'Just now',
      overallScore: 70,
      technicalScore: 72,
      communicationScore: 68,
    };

    const portfolio = guestRecordToPortfolio(legacy);
    expect(portfolio.evaluation.overall_score).toBe(70);
    expect(portfolio.evaluation.technical_score).toBe(72);
    expect(portfolio.evaluation.competency_scores.syntaxAccuracy).toBe(72);
    expect(typeof portfolio.transcript).toBe('string');
    expect(portfolio.date).toBe('Just now');
  });

  it('identifies strongest and weakest competency dimensions', () => {
    const result = strongestAndWeakest({
      syntaxAccuracy: 90,
      systemArchitecture: 70,
      verbalCommunication: 60,
      problemSolving: 80,
      codeQuality: 75,
    });

    expect(result.strongest.key).toBe('syntaxAccuracy');
    expect(result.strongest.score).toBe(90);
    expect(result.weakest.key).toBe('verbalCommunication');
    expect(result.weakest.score).toBe(60);
  });
});
