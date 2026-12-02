import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as evaluateRouteHandler } from '@/app/api/interview/evaluate/route';
import * as supabaseServer from '@/lib/supabase/server';
import { hashGuestToken } from '@/lib/interview/guest-session';

const SESSION_ID = '11111111-2222-4333-8444-555555555555';
const GUEST_TOKEN = 'guest-token-for-tests';

function makeSupabaseMock(ownerUserId: string | null = null) {
  const sessionEq = vi.fn().mockResolvedValue({ error: null });
  const sessionUpdate = vi.fn(() => ({ eq: sessionEq }));
  const sessionMaybeSingle = vi.fn().mockResolvedValue({
    data: { user_id: ownerUserId },
    error: null,
  });
  const sessionSelect = vi.fn(() => ({
    eq: vi.fn(() => ({ maybeSingle: sessionMaybeSingle })),
  }));
  const feedbackSingle = vi.fn().mockResolvedValue({ data: { id: 'feedback-1' }, error: null });
  const feedbackInsert = vi.fn(() => ({
    select: vi.fn(() => ({ single: feedbackSingle })),
  }));

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'interview_sessions') {
        return { select: sessionSelect, update: sessionUpdate };
      }
      if (table === 'interview_feedback') return { insert: feedbackInsert };
      return {};
    }),
  };

  return { client, sessionUpdate, sessionEq, feedbackInsert };
}

describe('POST /api/interview/evaluate', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects an empty transcript', async () => {
    const req = new NextRequest('http://localhost/api/interview/evaluate', {
      method: 'POST',
      body: JSON.stringify({ transcript: [] }),
    });

    const res = await evaluateRouteHandler(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.success).toBe(false);
  });

  it('evaluates a transcript without persisting when no session id is given', async () => {
    const req = new NextRequest('http://localhost/api/interview/evaluate', {
      method: 'POST',
      body: JSON.stringify({
        transcript: [
          { role: 'assistant', content: 'Explain idempotency.' },
          { role: 'user', content: 'Use idempotency keys with a deduplication store.' },
        ],
        roleTitle: 'Backend Engineer',
      }),
    });

    const res = await evaluateRouteHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.feedbackId).toBeNull();
    expect(data.evaluation.overall_score).toBeGreaterThanOrEqual(0);
    expect(data.evaluation.competency_scores).toBeDefined();
  });

  it('persists session status and feedback for a UUID session', async () => {
    const { client, sessionUpdate, feedbackInsert } = makeSupabaseMock();
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/interview/evaluate', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: SESSION_ID,
        guestToken: GUEST_TOKEN,
        transcript: 'Interviewer: Explain caching.\nCandidate: Use read-through caching with TTLs.',
        roleTitle: 'Backend Engineer',
      }),
    });

    const res = await evaluateRouteHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.success).toBe(true);
    expect(data.feedbackId).toBe('feedback-1');
    expect(sessionUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ session_status: 'completed' })
    );
    expect(feedbackInsert).toHaveBeenCalledWith(
      expect.objectContaining({ session_id: SESSION_ID, user_id: null })
    );
  });

  it('skips persistence for a non-UUID guest id', async () => {
    const spy = vi.spyOn(supabaseServer, 'getSupabaseServerClient');

    const req = new NextRequest('http://localhost/api/interview/evaluate', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 'guest-1234',
        transcript: 'Interviewer: Hi.\nCandidate: Hello.',
      }),
    });

    const res = await evaluateRouteHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.feedbackId).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('refuses to persist feedback for a session owned by another user', async () => {
    const { client, sessionUpdate, feedbackInsert } = makeSupabaseMock('other-user-id');
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const req = new NextRequest('http://localhost/api/interview/evaluate', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: SESSION_ID,
        transcript: 'Interviewer: Hi.\nCandidate: Hello.',
      }),
    });

    const res = await evaluateRouteHandler(req);
    expect(res.status).toBe(403);
    expect(sessionUpdate).not.toHaveBeenCalled();
    expect(feedbackInsert).not.toHaveBeenCalled();
  });
});
