import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as historyRouteHandler } from '@/app/api/interview/history/route';
import * as supabaseServer from '@/lib/supabase/server';
import * as authModule from '@/lib/supabase/auth';

const SESSION_ID = '11111111-2222-4333-8444-555555555555';

function makeSupabaseMock(sessions: unknown[] = []) {
  const range = vi.fn().mockResolvedValue({ data: sessions, error: null });
  const order = vi.fn(() => ({ range }));
  const eq = vi.fn(() => ({ order }));
  const sessionSelect = vi.fn(() => ({ eq }));

  const configIn = vi.fn().mockResolvedValue({
    data: [{ id: 'config-1', role_title: 'Backend Engineer' }],
    error: null,
  });
  const configSelect = vi.fn(() => ({ in: configIn }));

  const feedbackOrder = vi.fn().mockResolvedValue({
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
        dimensions: [
          { name: 'technical_accuracy', score: 4, justification: 'Good', evidence: 'B-tree', improvement: 'More' },
          { name: 'structure', score: 3, justification: 'Good', evidence: 'First', improvement: 'More' },
          { name: 'relevance', score: 4, justification: 'Good', evidence: 'Index', improvement: 'More' },
          { name: 'communication', score: 3, justification: 'Good', evidence: 'Because', improvement: 'More' },
          { name: 'confidence', score: 3, justification: 'Good', evidence: 'I think', improvement: 'More' },
        ],
        improvements: ['Add metrics', 'Discuss failures', 'Give examples'],
        model_version: 'deterministic-rubric-v1',
        interview_type: 'technical',
      },
    ],
    error: null,
  });
  const feedbackIn = vi.fn(() => ({ order: feedbackOrder }));
  const feedbackSelect = vi.fn(() => ({ in: feedbackIn }));

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'interview_sessions') return { select: sessionSelect };
      if (table === 'interview_configs') return { select: configSelect };
      if (table === 'interview_feedback') return { select: feedbackSelect };
      return {};
    }),
  };

  return { client, range };
}

const session = {
  id: SESSION_ID,
  config_id: 'config-1',
  session_status: 'completed',
  started_at: '2025-01-01T12:00:00.000Z',
  ended_at: '2025-01-01T12:05:00.000Z',
  duration_seconds: 300,
  transcript: [{ role: 'user', text: 'Hello', timestamp: 1000 }],
  created_at: '2025-01-01T12:00:00.000Z',
};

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
    const res = await historyRouteHandler(new NextRequest('http://localhost/api/interview/history'));
    expect(res.status).toBe(401);
  });

  it('returns mapped sessions with canonical feedback and pagination', async () => {
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'user-1',
      token: 'token-1',
      invalidToken: false,
    });
    const { client } = makeSupabaseMock([session]);
    vi.spyOn(supabaseServer, 'getSupabaseAnonClient').mockReturnValue(client as any);

    const res = await historyRouteHandler(
      new NextRequest('http://localhost/api/interview/history?limit=25&offset=0', {
        headers: { authorization: 'Bearer token-1' },
      })
    );
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.pagination).toEqual({ limit: 25, offset: 0, hasMore: false });
    expect(data.sessions).toHaveLength(1);
    expect(data.sessions[0]).toMatchObject({
      id: SESSION_ID,
      roleTitle: 'Backend Engineer',
      status: 'completed',
      durationSeconds: 300,
      feedback: {
        overallScore: 82,
        dimensions: expect.any(Array),
        improvements: ['Add metrics', 'Discuss failures', 'Give examples'],
        modelVersion: 'deterministic-rubric-v1',
        interviewType: 'technical',
      },
    });
    expect(data.sessions[0].feedback.dimensions).toHaveLength(5);
  });

  it('returns an empty list when the user has no sessions', async () => {
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'user-1',
      token: 'token-1',
      invalidToken: false,
    });
    const { client } = makeSupabaseMock([]);
    vi.spyOn(supabaseServer, 'getSupabaseAnonClient').mockReturnValue(client as any);

    const res = await historyRouteHandler(
      new NextRequest('http://localhost/api/interview/history', {
        headers: { authorization: 'Bearer token-1' },
      })
    );
    expect(res.status).toBe(200);
    expect((await res.json()).sessions).toEqual([]);
  });
});
