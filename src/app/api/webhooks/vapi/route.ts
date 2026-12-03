import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import type { VapiEndOfCallReportPayload, VapiTranscriptSegment } from '@/lib/interview/types';
import type { Json } from '@/lib/supabase/types';

export const runtime = 'nodejs';

interface NormalizedSegment {
  role: 'assistant' | 'user';
  content: string;
  timestamp?: number | string;
}

function getExpectedWebhookSecret(): string | undefined {
  return (
    process.env.VAPI_WEBHOOK_SECRET ||
    process.env.VAPI_SECRET_KEY ||
    process.env.WEBHOOK_SECRET
  );
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length || leftBuffer.length === 0) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

function verifySignature(rawBody: string, secret: string, signature: string): boolean {
  const provided = signature.replace(/^sha256=/i, '').trim();
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  return constantTimeEqual(provided.toLowerCase(), expected.toLowerCase());
}

function normalizeSegment(segment: VapiTranscriptSegment): NormalizedSegment | null {
  const contentCandidate = segment.text ?? segment.transcript ?? (segment as { content?: unknown }).content;
  if (typeof contentCandidate !== 'string' || !contentCandidate.trim()) return null;
  const timestampCandidate =
    segment.timestamp ??
    (segment as { started_at_ms?: unknown }).started_at_ms ??
    segment.start;
  return {
    role: segment.role === 'assistant' || segment.role === 'bot' ? 'assistant' : 'user',
    content: contentCandidate.trim(),
    ...(typeof timestampCandidate === 'number' || typeof timestampCandidate === 'string'
      ? { timestamp: timestampCandidate }
      : {}),
  };
}

export async function POST(req: NextRequest) {
  try {
    const expectedSecret = getExpectedWebhookSecret();
    if (!expectedSecret) {
      return NextResponse.json(
        { error: 'Service Unavailable: VAPI_WEBHOOK_SECRET is not configured.' },
        { status: 503 }
      );
    }

    const rawBody = await req.text();
    const sharedSecret =
      req.headers.get('x-vapi-secret') ||
      req.headers.get('authorization')?.replace('Bearer ', '') ||
      '';
    const signature = req.headers.get('x-vapi-signature') || '';

    const authorized = signature
      ? verifySignature(rawBody, expectedSecret, signature)
      : sharedSecret
        ? constantTimeEqual(sharedSecret, expectedSecret)
        : false;

    if (!authorized) {
      return NextResponse.json(
        { error: 'Unauthorized: Invalid or missing webhook credentials.' },
        { status: 401 }
      );
    }

    let payload: VapiEndOfCallReportPayload;
    try {
      payload = JSON.parse(rawBody) as VapiEndOfCallReportPayload;
    } catch {
      return NextResponse.json(
        { error: 'Bad Request: Malformed JSON payload.' },
        { status: 400 }
      );
    }

    if (!payload || typeof payload !== 'object') {
      return NextResponse.json(
        { error: 'Bad Request: Payload must be a non-empty JSON object.' },
        { status: 400 }
      );
    }

    const message = payload.message || payload;
    const messageType = message.type || payload.type;

    if (messageType !== 'end-of-call-report') {
      return NextResponse.json({
        received: true,
        message: `Event type "${messageType}" acknowledged. No action required.`,
      });
    }

    const callData = message.call || payload.call;
    const vapiCallId = callData?.id || (message as { callId?: string }).callId || (payload as { callId?: string }).callId;

    if (!vapiCallId || typeof vapiCallId !== 'string') {
      return NextResponse.json(
        { error: 'Invalid payload: Missing or invalid call ID in end-of-call-report.' },
        { status: 400 }
      );
    }

    const artifact = message.artifact || payload.artifact;
    let rawSegments: VapiTranscriptSegment[] = [];

    if (artifact && Array.isArray(artifact.transcriptSegments)) {
      rawSegments = artifact.transcriptSegments;
    } else if (artifact && Array.isArray(artifact.messages)) {
      rawSegments = artifact.messages.map((item) => ({
        role: item.role || 'unknown',
        text: item.message || item.content || '',
        timestamp: item.time || Date.now(),
      }));
    } else if (artifact?.transcript && typeof artifact.transcript === 'string') {
      rawSegments = [{ role: 'transcript', text: artifact.transcript, timestamp: Date.now() }];
    }

    const transcriptSegments = rawSegments
      .map(normalizeSegment)
      .filter((segment): segment is NormalizedSegment => segment !== null);

    const rawStartedAt = callData?.startedAt;
    const rawEndedAt = callData?.endedAt;
    const startedAt =
      typeof rawStartedAt === 'string' || typeof rawStartedAt === 'number'
        ? new Date(rawStartedAt).toISOString()
        : null;
    const endedAt =
      typeof rawEndedAt === 'string' || typeof rawEndedAt === 'number'
        ? new Date(rawEndedAt).toISOString()
        : new Date().toISOString();
    let durationSeconds = 0;

    if (startedAt && endedAt) {
      durationSeconds = Math.max(
        0,
        Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000)
      );
    }

    const supabase = getSupabaseServerClient();

    const { data: session, error: queryError } = await supabase
      .from('interview_sessions')
      .select('id, metadata, session_status')
      .eq('vapi_call_id', vapiCallId)
      .maybeSingle();

    if (queryError) {
      console.error('[VapiWebhook] Error querying session for call ID:', queryError);
      return NextResponse.json(
        { error: `Database error querying session: ${queryError.message}` },
        { status: 500 }
      );
    }

    if (!session) {
      console.warn(`[VapiWebhook] No interview_session found for vapi_call_id: ${vapiCallId}`);
      return NextResponse.json(
        {
          received: true,
          warning: `Session for vapi_call_id ${vapiCallId} not found in database.`,
        },
        { status: 200 }
      );
    }

    const existingMetadata =
      session.metadata && typeof session.metadata === 'object' && !Array.isArray(session.metadata)
        ? { ...(session.metadata as Record<string, unknown>) }
        : {};
    delete existingMetadata.recordingUrl;
    delete existingMetadata.stereoRecordingUrl;

    const updatedMetadata = {
      ...existingMetadata,
      endedReason: message.endedReason || (payload as { endedReason?: string }).endedReason || 'completed',
      analysis: message.analysis || (payload as { analysis?: unknown }).analysis || null,
      vapiCost: callData?.cost || null,
      webhookProcessedAt: new Date().toISOString(),
    };

    const { error: updateError } = await supabase
      .from('interview_sessions')
      .update({
        session_status: 'completed',
        transcript: transcriptSegments as unknown as Json,
        metadata: updatedMetadata as unknown as Json,
        ended_at: endedAt,
        updated_at: new Date().toISOString(),
        ...(startedAt ? { started_at: startedAt } : {}),
        ...(durationSeconds > 0 ? { duration_seconds: durationSeconds } : {}),
      })
      .eq('id', session.id);

    if (updateError) {
      console.error('[VapiWebhook] Failed to atomically update session record:', updateError);
      return NextResponse.json(
        { error: `Database transaction error: ${updateError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        session_id: session.id,
        vapi_call_id: vapiCallId,
        status: 'completed',
        transcriptSegmentsCount: transcriptSegments.length,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error('[VapiWebhook] Uncaught error handling webhook:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error processing webhook.' },
      { status: 500 }
    );
  }
}
