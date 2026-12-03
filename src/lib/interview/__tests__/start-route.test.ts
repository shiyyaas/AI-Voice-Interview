import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as startRouteHandler } from '@/app/api/interview/start/route';
import * as supabaseServer from '@/lib/supabase/server';
import * as vapiServer from '@/lib/interview/vapi-server';
import * as authModule from '@/lib/supabase/auth';

describe('POST /api/interview/start API Route', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: 'user-1',
      token: 'token-1',
      invalidToken: false,
    });
  });

  it('rejects missing session_id', async () => {
    const req = new NextRequest('http://localhost/api/interview/start', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    const res = await startRouteHandler(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.success).toBe(false);
    expect(data.error).toContain('session_id');
  });

  it('returns 404 if session is not found', async () => {
    const mockSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: null,
              error: null,
            }),
          })),
        })),
      })),
    };

    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(mockSupabase as any);

    const req = new NextRequest('http://localhost/api/interview/start', {
      method: 'POST',
      body: JSON.stringify({ session_id: 'non-existent-uuid' }),
    });

    const res = await startRouteHandler(req);
    expect(res.status).toBe(404);
  });

  it('performs Vapi handshake and persists vapi_call_id to session', async () => {
    const sessionId = 'session-1234';
    const configId = 'config-5678';
    const expectedCallId = 'vapi-call-999';

    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'interview_sessions') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: sessionId,
                    user_id: 'user-1',
                    guest_token_hash: null,
                    config_id: configId,
                    session_status: 'idle',
                    vapi_call_id: null,
                  },
                  error: null,
                }),
              })),
            })),
            update: updateMock,
          };
        }
        if (table === 'interview_configs') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    system_prompt: 'Mock Interview Prompt instructions.',
                    vapi_assistant_id: 'asst-123',
                  },
                  error: null,
                }),
              })),
            })),
          };
        }
        return {} as any;
      }),
    };

    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(vapiServer, 'initiateVapiCall').mockResolvedValue({
      callId: expectedCallId,
      webCallUrl: 'https://vapi.ai/call/vapi-call-999',
      token: 'tok-123',
      rawResponse: { id: expectedCallId },
    });

    const req = new NextRequest('http://localhost/api/interview/start', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    });

    const res = await startRouteHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.vapi_call_id).toBe(expectedCallId);
    expect(data.session_id).toBe(sessionId);

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        vapi_call_id: expectedCallId,
        session_status: 'connecting',
      })
    );
  });

  it('links a browser-started call without initiating a new Vapi call', async () => {
    const sessionId = 'session-link-1';
    const callId = 'vapi-call-browser-1';

    const updateEq = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: updateEq }));

    const mockSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: sessionId,
                user_id: 'user-1',
                guest_token_hash: null,
                config_id: null,
                session_status: 'idle',
                vapi_call_id: null,
                started_at: null,
              },
              error: null,
            }),
          })),
        })),
        update: updateMock,
      })),
    };

    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(mockSupabase as any);
    const initiateSpy = vi.spyOn(vapiServer, 'initiateVapiCall');

    const req = new NextRequest('http://localhost/api/interview/start', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId, vapi_call_id: callId }),
    });

    const res = await startRouteHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.vapi_call_id).toBe(callId);
    expect(initiateSpy).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        vapi_call_id: callId,
        session_status: 'active',
      })
    );
  });

  it('rejects a guest session without a guest token', async () => {
    vi.spyOn(authModule, 'resolveRequestAuth').mockResolvedValue({
      userId: null,
      token: null,
      invalidToken: false,
    });

    const mockSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'session-guest',
                user_id: null,
                guest_token_hash: 'hash',
                config_id: null,
                session_status: 'idle',
                vapi_call_id: null,
                started_at: null,
              },
              error: null,
            }),
          })),
        })),
        update: vi.fn(),
      })),
    };
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(mockSupabase as any);

    const req = new NextRequest('http://localhost/api/interview/start', {
      method: 'POST',
      body: JSON.stringify({ session_id: 'session-guest' }),
    });
    const res = await startRouteHandler(req);
    expect(res.status).toBe(403);
  });

  it('returns 503 when the voice provider is not configured', async () => {
    const updateMock = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }));
    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'interview_sessions') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'session-1',
                    user_id: 'user-1',
                    guest_token_hash: null,
                    config_id: 'config-1',
                    session_status: 'idle',
                    vapi_call_id: null,
                    started_at: null,
                  },
                  error: null,
                }),
              })),
            })),
            update: updateMock,
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { system_prompt: 'Prompt', vapi_assistant_id: 'asst-1' },
                error: null,
              }),
            })),
          })),
        };
      }),
    };
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(vapiServer, 'initiateVapiCall').mockRejectedValue(
      new vapiServer.VoiceProviderNotConfiguredError()
    );

    const req = new NextRequest('http://localhost/api/interview/start', {
      method: 'POST',
      body: JSON.stringify({ session_id: 'session-1' }),
    });
    const res = await startRouteHandler(req);
    expect(res.status).toBe(503);
  });
});
