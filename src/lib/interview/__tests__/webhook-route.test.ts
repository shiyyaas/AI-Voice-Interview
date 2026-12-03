import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as webhookRouteHandler } from '@/app/api/webhooks/vapi/route';
import * as supabaseServer from '@/lib/supabase/server';
import { createHmac } from 'node:crypto';

describe('POST /api/webhooks/vapi Edge Webhook', () => {
  const originalSecret = process.env.VAPI_WEBHOOK_SECRET;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.VAPI_WEBHOOK_SECRET = 'test-secret';
  });

  afterEach(() => {
    if (originalSecret) {
      process.env.VAPI_WEBHOOK_SECRET = originalSecret;
    } else {
      delete process.env.VAPI_WEBHOOK_SECRET;
    }
  });

  it('rejects request if secret does not match configured secret', async () => {
    process.env.VAPI_WEBHOOK_SECRET = 'secret-pass-123';

    const req = new NextRequest('http://localhost/api/webhooks/vapi', {
      method: 'POST',
      headers: {
        'x-vapi-secret': 'wrong-secret',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          type: 'end-of-call-report',
        },
      }),
    });

    const res = await webhookRouteHandler(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toContain('Unauthorized');
  });

  it('rejects requests when no webhook secret is configured', async () => {
    delete process.env.VAPI_WEBHOOK_SECRET;
    delete process.env.VAPI_SECRET_KEY;
    delete process.env.WEBHOOK_SECRET;

    const req = new NextRequest('http://localhost/api/webhooks/vapi', {
      method: 'POST',
      headers: {
        'x-vapi-secret': 'anything',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ message: { type: 'status-update' } }),
    });

    const res = await webhookRouteHandler(req);
    expect(res.status).toBe(503);
  });

  it('acknowledges non-end-of-call-report event without mutating database', async () => {
    const req = new NextRequest('http://localhost/api/webhooks/vapi', {
      method: 'POST',
      headers: {
        'x-vapi-secret': 'test-secret',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          type: 'status-update',
          status: 'in-progress',
        },
      }),
    });

    const res = await webhookRouteHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.received).toBe(true);
    expect(data.message).toContain('status-update');
  });

  it('rejects end-of-call-report missing call ID', async () => {
    const req = new NextRequest('http://localhost/api/webhooks/vapi', {
      method: 'POST',
      headers: {
        'x-vapi-secret': 'test-secret',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          type: 'end-of-call-report',
          call: {},
        },
      }),
    });

    const res = await webhookRouteHandler(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('call ID');
  });

  it('extracts transcriptSegments and atomically updates session to completed with transcript JSON', async () => {
    const vapiCallId = 'vapi-test-call-456';
    const sessionId = 'session-test-uuid-789';

    const mockSegments = [
      {
        role: 'assistant',
        transcript: 'Hello! Welcome to your technical interview.',
        timestamp: 1000,
      },
      {
        role: 'user',
        transcript: 'Hi, I am excited to be here.',
        timestamp: 3000,
      },
      {
        role: 'assistant',
        transcript: "Thank you for your time. That covers all my technical questions. I'm compiling your session breakdown now.",
        timestamp: 10000,
      },
    ];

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
                    session_status: 'active',
                    metadata: { initialKey: 'value' },
                  },
                  error: null,
                }),
              })),
            })),
            update: updateMock,
          };
        }
        return {} as any;
      }),
    };

    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(mockSupabase as any);

    const payload = {
      message: {
        type: 'end-of-call-report',
        call: {
          id: vapiCallId,
          startedAt: '2025-01-01T12:00:00.000Z',
          endedAt: '2025-01-01T12:05:00.000Z',
          cost: 0.12,
        },
        artifact: {
          transcriptSegments: mockSegments,
          recordingUrl: 'https://vapi-recordings.s3.amazonaws.com/rec-123.mp3',
        },
        endedReason: 'customer-ended-call',
        analysis: {
          summary: 'The candidate answered 5 technical questions successfully.',
        },
      },
    };

    const req = new NextRequest('http://localhost/api/webhooks/vapi', {
      method: 'POST',
      headers: {
        'x-vapi-secret': 'test-secret',
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const res = await webhookRouteHandler(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.session_id).toBe(sessionId);
    expect(data.vapi_call_id).toBe(vapiCallId);
    expect(data.status).toBe('completed');
    expect(data.transcriptSegmentsCount).toBe(3);

    const updatePayload = updateMock.mock.calls[0][0] as {
      transcript: unknown;
      metadata: Record<string, unknown>;
    };
    expect(updatePayload).toMatchObject({
      session_status: 'completed',
      transcript: [
        { role: 'assistant', content: 'Hello! Welcome to your technical interview.', timestamp: 1000 },
        { role: 'user', content: 'Hi, I am excited to be here.', timestamp: 3000 },
        {
          role: 'assistant',
          content:
            "Thank you for your time. That covers all my technical questions. I'm compiling your session breakdown now.",
          timestamp: 10000,
        },
      ],
      ended_at: '2025-01-01T12:05:00.000Z',
      duration_seconds: 300,
      metadata: expect.objectContaining({
        initialKey: 'value',
        endedReason: 'customer-ended-call',
        vapiCost: 0.12,
      }),
    });
    expect(updatePayload.metadata.recordingUrl).toBeUndefined();
    expect(updatePayload.metadata.stereoRecordingUrl).toBeUndefined();
  });

  it('accepts a valid HMAC signature over the raw body', async () => {
    const updateEq = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: updateEq }));
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: 'session-hmac', metadata: {}, session_status: 'active' },
      error: null,
    });
    const mockSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) })),
        update: updateMock,
      })),
    };
    vi.spyOn(supabaseServer, 'getSupabaseServerClient').mockReturnValue(mockSupabase as any);

    const payload = {
      message: {
        type: 'end-of-call-report',
        call: { id: 'call-hmac', startedAt: '2025-01-01T12:00:00.000Z', endedAt: '2025-01-01T12:01:00.000Z' },
        artifact: { transcriptSegments: [{ role: 'user', transcript: 'Hello', timestamp: 1 }] },
      },
    };
    const rawBody = JSON.stringify(payload);
    const signature = createHmac('sha256', 'test-secret').update(rawBody).digest('hex');

    const req = new NextRequest('http://localhost/api/webhooks/vapi', {
      method: 'POST',
      headers: {
        'x-vapi-signature': signature,
        'content-type': 'application/json',
      },
      body: rawBody,
    });

    const res = await webhookRouteHandler(req);
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalled();
  });
});
