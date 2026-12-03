import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as evaluateRouteHandler } from '@/app/api/interview/evaluate/route';
import * as supabaseServer from '@/lib/supabase/server';
import * as authModule from '@/lib/supabase/auth';
import { createGuestToken } from '@/lib/supabase/guest-token';

const SESSION_ID = '11111111-2222-4333-8444-555555555555';
const guest = createGuestToken();

function makeSupabaseMock(options: { session?: unknown } = {}) {
  const sessionMaybeSingle = vi.fn().mockResolvedValue({
    data: options.session ?? null,
    error: null,
  });
  const sessionSelect = vi.fn(() => ({ eq: () => ({ maybeSingle: sessionMaybeSingle }) }));
  const sessionUpdateEq = vi.fn().mockResolvedValue({ error: null });
  const sessionUpdate = vi.fn(() => ({ eq: sessionUpdateEq }));

  const feedbackSingle = vi.fn().mockResolvedValue({ data: { id: 'feedback-1' }, error: null });
  const feedbackUpsert = vi.fn(() => ({ select: () => ({ single: feedbackSingle }) }));

  const configMaybeSingle = vi.fn().mockResolvedValue({
    data: { role_title: 'Backend Engineer', interview_type: 'technical' },
    error: null,
  });
  const configSelect = vi.fn(() => ({ eq: () => ({ maybeSingle: configMaybeSingle }) }));

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'interview_sessions') return { select: sessionSelect, update: sessionUpdate };
      if (table === 'interview_feedback') return { upsert: feedbackUpsert };
      if (table === 'interview_configs') return { select: configSelect };
      return {};
    }),
  };

  return { client, sessionUpdate, feedbackUpsert, configSelect };
}

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    user_id: null,
    config_id: 'config-1',
    session_status: 'active',
    transcript: [],
    guest_token_hash: guest.hash,
    duration_seconds: 0,
    ...overrides,
  };
}

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/interview/evaluate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

const candidateTranscript = 'Interviewer: Explain caching.\nCandidate: Use read-through caching with TTLs because it reduces database latency.';

describe('POST /api/interview/evaluate', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: null,
      token: null,
      invalidToken: false,
    });
  });

  it('rejects an empty transcript', async () => {
    const res = await evaluateRouteHandler(makeRequest({ transcript: [] }));
    expect(res.status).toBe(400);
  });

  it('evaluates an ephemeral guest transcript without persistence', async () => {
    const res = await evaluateRouteHandler(
      makeRequest({ transcript: candidateTranscript, roleTitle: 'Backend Engineer' })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.feedbackId).toBeNull();
    expect(data.persisted).toBe(false);
    expect(data.evaluation.dimensions).toHaveLength(5);
  });

  it('skips persistence for a non-UUID guest id', async () => {
    const spy = vi.spyOn(supabaseServer, 'getSupabaseServerClient');
    const res = await evaluateRouteHandler(
      makeRequest({ sessionId: 'guest-1234', transcript: candidateTranscript })
    );
    expect(res.status).toBe(200);
    expect((await res.json()).feedbackId).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('persists session status and feedback for a valid guest session', async () => {
    const { client, sessionUpdate, feedbackUpsert } = makeSupabaseMock({ session: sessionRow() });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await evaluateRouteHandler(
      makeRequest({ sessionId: SESSION_ID, guestToken: guest.token, transcript: candidateTranscript })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.feedbackId).toBe('feedback-1');
    expect(data.persisted).toBe(true);

    expect(sessionUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ session_status: 'completed' })
    );
    expect(feedbackUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: SESSION_ID,
        dimensions: expect.any(Array),
        improvements: expect.any(Array),
        model_version: expect.any(String),
        interview_type: 'technical',
      }),
      { onConflict: 'session_id' }
    );
  });

  it('rejects a guest session without the guest token', async () => {
    const { client, sessionUpdate, feedbackUpsert } = makeSupabaseMock({ session: sessionRow() });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await evaluateRouteHandler(
      makeRequest({ sessionId: SESSION_ID, transcript: candidateTranscript })
    );
    expect(res.status).toBe(403);
    expect(sessionUpdate).not.toHaveBeenCalled();
    expect(feedbackUpsert).not.toHaveBeenCalled();
  });

  it('refuses to persist feedback for a session owned by another user', async () => {
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'other-user-id',
      token: 'token-1',
      invalidToken: false,
    });
    const { client, sessionUpdate, feedbackUpsert } = makeSupabaseMock({
      session: sessionRow({ user_id: 'owner-user-id', guest_token_hash: null }),
    });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await evaluateRouteHandler(
      makeRequest({ sessionId: SESSION_ID, transcript: candidateTranscript })
    );
    expect(res.status).toBe(403);
    expect(sessionUpdate).not.toHaveBeenCalled();
    expect(feedbackUpsert).not.toHaveBeenCalled();
  });

  it('returns 404 for an authenticated caller when the session is missing', async () => {
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'user-1',
      token: 'token-1',
      invalidToken: false,
    });
    const { client } = makeSupabaseMock({ session: null });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await evaluateRouteHandler(
      makeRequest({ sessionId: SESSION_ID, transcript: candidateTranscript })
    );
    expect(res.status).toBe(404);
  });

  it('rejects evaluation of an idle session', async () => {
    const { client } = makeSupabaseMock({ session: sessionRow({ session_status: 'idle' }) });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await evaluateRouteHandler(
      makeRequest({ sessionId: SESSION_ID, guestToken: guest.token, transcript: candidateTranscript })
    );
    expect(res.status).toBe(409);
  });

  it('rejects evaluation when only interviewer speech was captured', async () => {
    const { client } = makeSupabaseMock({ session: sessionRow() });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await evaluateRouteHandler(
      makeRequest({
        sessionId: SESSION_ID,
        guestToken: guest.token,
        transcript: 'Interviewer: Tell me about caching.',
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).reason).toBe('no_candidate_speech');
  });
});
