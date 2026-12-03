import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/interviews/[id]/route';
import { POST as appendTranscript } from '@/app/api/interviews/[id]/transcript/route';
import { POST as voiceSession } from '@/app/api/voice/session/route';
import { POST as evaluateInterview } from '@/app/api/interviews/[id]/evaluate/route';
import * as supabaseServer from '@/lib/supabase/server';
import * as authModule from '@/lib/supabase/auth';
import { createGuestToken } from '@/lib/supabase/guest-token';

const SESSION_ID = '11111111-2222-4333-8444-555555555555';

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    user_id: 'user-1',
    config_id: 'config-1',
    session_status: 'idle',
    transcript: [],
    guest_token_hash: null,
    started_at: null,
    ended_at: null,
    duration_seconds: 0,
    ...overrides,
  };
}

function makeClient(options: {
  session?: unknown;
  updatedSession?: unknown;
  config?: unknown;
}) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: options.session ?? null, error: null });
  const sessionSelect = vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) }));

  const updateSingle = vi.fn().mockResolvedValue({
    data: options.updatedSession ?? options.session ?? null,
    error: null,
  });
  const updateEq = vi.fn(() => ({
    select: vi.fn(() => ({ single: updateSingle })),
    error: null,
  }));
  const update = vi.fn(() => ({ eq: updateEq }));

  const configMaybeSingle = vi.fn().mockResolvedValue({
    data: options.config ?? { role_title: 'Backend Engineer', interview_type: 'technical' },
    error: null,
  });
  const configSelect = vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: configMaybeSingle })) }));

  const feedbackSingle = vi.fn().mockResolvedValue({ data: { id: 'feedback-1' }, error: null });
  const feedbackUpsert = vi.fn(() => ({ select: () => ({ single: feedbackSingle }) }));

  const runsDeleteEq = vi.fn().mockResolvedValue({ error: null });
  const runsDelete = vi.fn(() => ({ eq: runsDeleteEq }));
  const runsInsert = vi.fn().mockResolvedValue({ error: null });

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'interview_sessions') return { select: sessionSelect, update };
      if (table === 'interview_configs') return { select: configSelect };
      if (table === 'interview_feedback') return { upsert: feedbackUpsert };
      if (table === 'evaluation_runs') return { delete: runsDelete, insert: runsInsert };
      return {};
    }),
  };

  return { client, update, feedbackUpsert, runsInsert };
}

function request(url: string, method: string, body: Record<string, unknown>) {
  return new NextRequest(url, { method, body: JSON.stringify(body) });
}

describe('canonical interview routes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'user-1',
      token: 'token-1',
      invalidToken: false,
    });
  });

  it('PATCH transitions idle to active and stamps started_at', async () => {
    const session = sessionRow();
    const updated = sessionRow({ session_status: 'active', started_at: '2025-01-01T00:00:00.000Z' });
    const { client, update } = makeClient({ session, updatedSession: updated });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await PATCH(
      request(`http://localhost/api/interviews/${SESSION_ID}`, 'PATCH', { status: 'active' }),
      { params: { id: SESSION_ID } }
    );
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ session_status: 'active', started_at: expect.any(String) })
    );
  });

  it('PATCH rejects an invalid terminal transition', async () => {
    const { client } = makeClient({ session: sessionRow({ session_status: 'completed' }) });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await PATCH(
      request(`http://localhost/api/interviews/${SESSION_ID}`, 'PATCH', { status: 'active' }),
      { params: { id: SESSION_ID } }
    );
    expect(res.status).toBe(409);
  });

  it('appends a transcript segment for an active session', async () => {
    const session = sessionRow({
      session_status: 'active',
      transcript: [{ role: 'assistant', content: 'Tell me about caching.' }],
    });
    const { client, update } = makeClient({ session });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await appendTranscript(
      request(`http://localhost/api/interviews/${SESSION_ID}/transcript`, 'POST', {
        role: 'user',
        content: 'I used TTLs.',
      }),
      { params: { id: SESSION_ID } }
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.appended).toBe(1);
    expect(data.totalSegments).toBe(2);
    const payload = (update.mock.calls[0] as unknown as [{ transcript: unknown[] }])[0];
    expect(payload.transcript).toHaveLength(2);
  });

  it('evaluates with repeated runs and stores the consistency report', async () => {
    const session = sessionRow({
      session_status: 'active',
      transcript: [
        {
          role: 'user',
          content: 'I used a read-through cache with TTLs because it reduced latency.',
        },
      ],
    });
    const { client, feedbackUpsert, runsInsert } = makeClient({ session });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await evaluateInterview(
      request(`http://localhost/api/interviews/${SESSION_ID}/evaluate`, 'POST', { runs: 2 }),
      { params: { id: SESSION_ID } }
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.consistency.runs).toBe(2);
    expect(data.evaluation.dimensions).toHaveLength(5);
    expect(feedbackUpsert).toHaveBeenCalled();
    expect(runsInsert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ run_number: 1 }),
        expect.objectContaining({ run_number: 2 }),
      ])
    );
  });

  it('rejects transcript appends on a completed session', async () => {
    const { client } = makeClient({ session: sessionRow({ session_status: 'completed' }) });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await appendTranscript(
      request(`http://localhost/api/interviews/${SESSION_ID}/transcript`, 'POST', {
        role: 'user',
        content: 'Late answer.',
      }),
      { params: { id: SESSION_ID } }
    );
    expect(res.status).toBe(409);
  });
});

describe('POST /api/voice/session', () => {
  const originalKey = process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY;
  const originalAssistant = process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'user-1',
      token: 'token-1',
      invalidToken: false,
    });
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY;
    else process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY = originalKey;
    if (originalAssistant === undefined) delete process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID;
    else process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID = originalAssistant;
  });

  it('reports text mode when the voice provider is not configured', async () => {
    delete process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY;
    delete process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID;
    const { client } = makeClient({ session: sessionRow() });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await voiceSession(
      request('http://localhost/api/voice/session', 'POST', { sessionId: SESSION_ID })
    );
    const data = await res.json();
    expect(data.provider).toBe('text');
    expect(data.configured).toBe(false);
    expect(data.publicKey).toBeNull();
  });

  it('returns only the public Vapi descriptor when configured', async () => {
    process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY = 'pk_test_123';
    process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID = 'asst_1';
    const { client } = makeClient({ session: sessionRow() });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await voiceSession(
      request('http://localhost/api/voice/session', 'POST', { sessionId: SESSION_ID })
    );
    const data = await res.json();
    expect(data.provider).toBe('vapi');
    expect(data.configured).toBe(true);
    expect(data.publicKey).toBe('pk_test_123');
    expect(data.assistantId).toBe('asst_1');
    expect(JSON.stringify(data)).not.toContain('private');
  });

  it('rejects a guest session with the wrong guest token', async () => {
    const guest = createGuestToken();
    const { client } = makeClient({
      session: sessionRow({ user_id: null, guest_token_hash: guest.hash }),
    });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await voiceSession(
      request('http://localhost/api/voice/session', 'POST', {
        sessionId: SESSION_ID,
        guestToken: 'wrong-token',
      })
    );
    expect(res.status).toBe(403);
  });
});
