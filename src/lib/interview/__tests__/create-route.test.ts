import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as createRouteHandler } from '@/app/api/interview/create/route';
import * as supabaseServer from '@/lib/supabase/server';
import * as authModule from '@/lib/supabase/auth';
import { resetRateLimits } from '@/lib/rate-limit';

function makeSupabaseMock(options: { sessionData?: unknown } = {}) {
  const configSingle = vi.fn().mockResolvedValue({ data: { id: 'config-1' }, error: null });
  const configInsert = vi.fn(() => ({ select: () => ({ single: configSingle }) }));
  const configUpdateSingle = vi.fn().mockResolvedValue({ data: { id: 'config-1' }, error: null });
  const configUpdate = vi.fn(() => ({ eq: () => ({ select: () => ({ single: configUpdateSingle }) }) }));
  const configMaybeSingle = vi.fn().mockResolvedValue({ data: { user_id: null }, error: null });
  const configSelect = vi.fn(() => ({ eq: () => ({ maybeSingle: configMaybeSingle }) }));

  const sessionInsertSingle = vi.fn().mockResolvedValue({ data: { id: 'session-1' }, error: null });
  const sessionInsert = vi.fn(() => ({ select: () => ({ single: sessionInsertSingle }) }));
  const sessionUpdateEq = vi.fn().mockResolvedValue({ error: null });
  const sessionUpdate = vi.fn(() => ({ eq: sessionUpdateEq }));
  const sessionMaybeSingle = vi.fn().mockResolvedValue({ data: options.sessionData ?? null, error: null });
  const sessionSelect = vi.fn(() => ({ eq: () => ({ maybeSingle: sessionMaybeSingle }) }));

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'interview_configs') {
        return { insert: configInsert, update: configUpdate, select: configSelect };
      }
      if (table === 'interview_sessions') {
        return { insert: sessionInsert, update: sessionUpdate, select: sessionSelect };
      }
      return {};
    }),
  };

  return { client, configInsert, sessionInsert, sessionUpdateEq };
}

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/interview/create', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

const validBody = {
  job_role: 'Full Stack Engineer',
  experience_level: 'senior',
  tech_stack: ['Next.js', 'PostgreSQL'],
  question_count: 7,
  duration_minutes: 15,
  interview_type: 'technical',
};

describe('POST /api/interview/create API Route', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetRateLimits();
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: null,
      token: null,
      invalidToken: false,
    });
  });

  it('returns a clear 503 when Supabase is not configured', async () => {
    const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;

    const res = await createRouteHandler(makeRequest(validBody));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toContain('Supabase is not configured');

    process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
  });

  it('accepts system_design interviews', async () => {
    const { client } = makeSupabaseMock();
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await createRouteHandler(makeRequest({ ...validBody, interview_type: 'system_design' }));
    expect(res.status).toBe(201);
  });

  it('rejects invalid payloads missing job_role', async () => {
    const res = await createRouteHandler(makeRequest({ ...validBody, job_role: '' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('job_role');
  });

  it('rejects unknown roles', async () => {
    const res = await createRouteHandler(makeRequest({ ...validBody, job_role: 'Chief Wizard' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('Unknown role');
  });

  it('rejects invalid experience_level', async () => {
    const res = await createRouteHandler(makeRequest({ ...validBody, experience_level: 'wizard' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('experience_level');
  });

  it('rejects invalid question_count outside 6-10', async () => {
    const res = await createRouteHandler(makeRequest({ ...validBody, question_count: 5 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('question_count');
  });

  it('rejects invalid duration', async () => {
    const res = await createRouteHandler(makeRequest({ ...validBody, duration_minutes: 0 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('duration_minutes');
  });

  it('rejects invalid interview_type instead of silently defaulting', async () => {
    const res = await createRouteHandler(makeRequest({ ...validBody, interview_type: 'astrology' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('interview_type');
  });

  it('uses a role-derived default when tech_stack is empty', async () => {
    const { client, configInsert } = makeSupabaseMock();
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await createRouteHandler(makeRequest({ ...validBody, tech_stack: [] }));
    expect(res.status).toBe(201);
    const insertPayload = (configInsert.mock.calls[0] as unknown as [{ technical_stack: string[] }])[0];
    expect(insertPayload.technical_stack.length).toBeGreaterThan(0);
  });

  it('creates a config and session and returns a guest token', async () => {
    const { client } = makeSupabaseMock();
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await createRouteHandler(makeRequest(validBody));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.config_id).toBe('config-1');
    expect(data.session_id).toBe('session-1');
    expect(typeof data.guest_token).toBe('string');
    expect(data.duration_minutes).toBe(15);
    expect(data.question_count).toBe(7);
    expect(data.system_prompt).toContain("That covers all my technical questions");
  });

  it('returns 404 when a provided session_id does not exist', async () => {
    const { client } = makeSupabaseMock({ sessionData: null });
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(client as any);

    const res = await createRouteHandler(
      makeRequest({ ...validBody, session_id: '11111111-2222-4333-8444-555555555555' })
    );
    expect(res.status).toBe(404);
  });
});
