import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as historyRouteHandler } from '@/app/api/interview/history/route';
import * as supabaseServer from '@/lib/supabase/server';
import * as authModule from '@/lib/supabase/auth';

const SESSION_ID = '11111111-2222-4333-8444-555555555555';

function makeSupabaseMock() {
  const limit = vi.fn().mockResolvedValue({
    data: [
      {
        id: SESSION_ID,
        config_id: 'config-1',
        session_status: 'completed',
        started_at: '2025-01-01T12:00:00.000Z',
        ended_at: '2025-01-01T12:05:00.000Z',
        duration_seconds: 300,
        transcript: [{ role: 'user', content: 'Hello' }],
        created_at: '2025-01-01T12:00:00.000Z',
      },
    ],
    error: null,
  });
  const order = vi.fn(() => ({ limit }));
  const eq = vi.fn(() => ({ order }));
  const sessionSelect = vi.fn(() => ({ eq }));

  const configIn = vi.fn().mockResolvedValue({
    data: [{ id: 'config-1', role_title: 'Backend Engineer' }],
    error: null,
  });
  const configSelect = vi.fn(() => ({ in: configIn }));

  const feedbackIn = vi.fn().mockResolvedValue({
    data: [
      {
        session_id: SESSION_ID,
        overall_score: 82,
        technical_score: 84,
        communication_score: 78,
        confidence_score: 80,
        strengths: ['Clear structure'],
        weaknesses: ['More metrics'],
        key_takeaways: 'Good foundation.',
        detailed_critique: {
          competency_scores: {
            syntaxAccuracy: 85,
            systemArchitecture: 80,
            verbalCommunication: 78,
            problemSolving: 82,
            codeQuality: 81,
          },
          suggested_exercises: ['Practice capacity estimates'],
        },
      },
    ],
    error: null,
  });
  const feedbackSelect = vi.fn(() => ({ in: feedbackIn }));

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'interview_sessions') return { select: sessionSelect };
      if (table === 'interview_configs') return { select: configSelect };
      if (table === 'interview_feedback') return { select: feedbackSelect };
      return {};
    }),
  };

  return { client, limit, configIn, feedbackIn };
}

describe('GET /api/interview/history', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requires authentication', async () => {
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: null,
      token: null,
      invalidToken: false,
    });

    const req = new NextRequest('http://localhost/api/interview/history');
    const res = await historyRouteHandler(req);

    expect(res.status).toBe(401);
  });

  it('returns mapped sessions with config titles and feedback', async () => {
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'user-1',
      token: 'token-1',
      invalidToken: false,
    });
    const { client } = makeSupabaseMock();
    vi.spyOn(supabaseServer, 'getSupabaseAnonClient').mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/interview/history', {
      headers: { authorization: 'Bearer token-1' },
    });
    const res = await historyRouteHandler(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.sessions).toHaveLength(1);
    expect(data.sessions[0]).toMatchObject({
      id: SESSION_ID,
      roleTitle: 'Backend Engineer',
      status: 'completed',
      durationSeconds: 300,
      feedback: {
        overallScore: 82,
        technicalScore: 84,
        communicationScore: 78,
        keyTakeaways: 'Good foundation.',
        suggestedExercises: ['Practice capacity estimates'],
        competencyScores: {
          syntaxAccuracy: 85,
          systemArchitecture: 80,
          verbalCommunication: 78,
          problemSolving: 82,
          codeQuality: 81,
        },
      },
    });
  });

  it('returns an empty list when the user has no sessions', async () => {
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'user-1',
      token: 'token-1',
      invalidToken: false,
    });

    const limit = vi.fn().mockResolvedValue({ data: [], error: null });
    const order = vi.fn(() => ({ limit }));
    const eq = vi.fn(() => ({ order }));
    const client = {
      from: vi.fn(() => ({ select: vi.fn(() => ({ eq })) })),
    };
    vi.spyOn(supabaseServer, 'getSupabaseAnonClient').mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/interview/history', {
      headers: { authorization: 'Bearer token-1' },
    });
    const res = await historyRouteHandler(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.sessions).toEqual([]);
  });
});
