import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/supabase/auth', () => ({
  resolveRequestAuth: vi.fn(async () => ({ userId: 'user-1', token: 'token-1', invalidToken: false })),
}));
vi.mock('@/lib/supabase/server', () => ({
  getSupabaseServerClient: vi.fn(),
}));
vi.mock('@/lib/interview/session-access', () => ({
  guestTokenFromRequest: vi.fn(() => undefined),
  loadSessionForRequest: vi.fn(),
}));

import { getSupabaseServerClient } from '@/lib/supabase/server';
import { loadSessionForRequest } from '@/lib/interview/session-access';
import { POST as postTelemetry } from '@/app/api/interviews/[id]/telemetry/route';
import { GET as getResume } from '@/app/api/interviews/[id]/resume/route';
import { POST as postShare } from '@/app/api/interviews/[id]/share/route';

const SESSION_ID = '11111111-2222-4333-8444-555555555555';

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    user_id: 'user-1',
    config_id: 'config-1',
    session_status: 'completed',
    transcript: [{ role: 'assistant', content: 'Tell me about caching.' }],
    metadata: { existing: true },
    guest_token_hash: null,
    started_at: null,
    ended_at: null,
    duration_seconds: 0,
    ...overrides,
  };
}

function request(method: string, body?: Record<string, unknown>) {
  return new NextRequest(`http://localhost/api/interviews/${SESSION_ID}`, {
    method,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

describe('product routes', () => {
  beforeEach(() => {
    vi.mocked(loadSessionForRequest).mockResolvedValue({
      ok: true,
      session: session() as never,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    delete process.env.SHARE_TOKEN_SECRET;
  });

  it('records sanitized telemetry metrics', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn(() => ({ eq }));
    vi.mocked(getSupabaseServerClient).mockReturnValue({ from: () => ({ update }) } as never);

    const res = await postTelemetry(
      request('POST', {
        metrics: [
          { name: 'first_audio', durationMs: 850, recordedAt: '2026-01-01T00:00:00.000Z' },
          { name: 'unknown', durationMs: 20 },
        ],
        source: 'vapi',
      }),
      { params: { id: SESSION_ID } }
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, recorded: 2 });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          existing: true,
          latency: expect.any(Array),
          latencySource: 'vapi',
        }),
      })
    );
  });

  it('returns a resume descriptor and transcript', async () => {
    vi.mocked(loadSessionForRequest).mockResolvedValue({
      ok: true,
      session: session({ session_status: 'interrupted' }) as never,
    });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { role_title: 'Backend Engineer', interview_type: 'technical', system_prompt: 'prompt' },
      error: null,
    });
    vi.mocked(getSupabaseServerClient).mockReturnValue({
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
    } as never);

    const res = await getResume(request('GET'), { params: { id: SESSION_ID } });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.resume.canResume).toBe(true);
    expect(data.transcript).toHaveLength(1);
  });

  it('creates a signed share link for a completed session', async () => {
    process.env.SHARE_TOKEN_SECRET = 'test-secret';
    vi.mocked(getSupabaseServerClient).mockReturnValue({} as never);

    const res = await postShare(request('POST', {}), { params: { id: SESSION_ID } });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.url).toContain('/share/');
    expect(data.expiresAt).toEqual(expect.any(String));
  });

  it('rejects sharing an incomplete session', async () => {
    vi.mocked(loadSessionForRequest).mockResolvedValue({
      ok: true,
      session: session({ session_status: 'active' }) as never,
    });
    vi.mocked(getSupabaseServerClient).mockReturnValue({} as never);

    const res = await postShare(request('POST', {}), { params: { id: SESSION_ID } });
    expect(res.status).toBe(409);
  });
});
