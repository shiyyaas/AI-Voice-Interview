import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { checkSessionAccess } from '@/lib/supabase/ownership';
import {
  initiateVapiCall,
  VoiceProviderNotConfiguredError,
} from '@/lib/interview/vapi-server';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitHeaders,
} from '@/lib/rate-limit';
import type {
  InitiateVapiSessionRequest,
  InitiateVapiSessionResponse,
} from '@/lib/interview/types';

const STARTABLE_STATUSES = new Set(['idle', 'connecting', 'active', 'interrupted']);

export async function POST(req: NextRequest) {
  try {
    const rate = checkRateLimit(`start:${clientIdentifier(req)}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id: '',
          vapi_call_id: '',
          error: 'Too many call start requests. Please retry shortly.',
        },
        { status: 429, headers: rateLimitHeaders(rate) }
      );
    }

    const body = (await req.json()) as InitiateVapiSessionRequest;
    const {
      session_id,
      config_id,
      system_prompt,
      assistant_id,
      customer_phone_number,
      vapi_call_id,
      guest_token,
    } = body;

    if (!session_id || typeof session_id !== 'string') {
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id: '',
          vapi_call_id: '',
          error: 'Field "session_id" is required and must be a valid UUID string.',
        },
        { status: 400 }
      );
    }

    const auth = await resolveRequestAuth(req);
    if (auth.invalidToken) {
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id,
          vapi_call_id: '',
          error: 'Invalid or expired authentication token.',
        },
        { status: 401 }
      );
    }

    const supabase = getSupabaseServerClient(auth.token ?? undefined);

    const { data: session, error: sessionError } = await supabase
      .from('interview_sessions')
      .select('id, config_id, session_status, vapi_call_id, started_at, user_id, guest_token_hash')
      .eq('id', session_id)
      .maybeSingle();

    if (sessionError) {
      console.error('[InterviewStartRoute] Failed to query session:', sessionError);
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id,
          vapi_call_id: '',
          error: `Database error querying session: ${sessionError.message}`,
        },
        { status: 500 }
      );
    }

    if (!session) {
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id,
          vapi_call_id: '',
          error: `Interview session "${session_id}" not found.`,
        },
        { status: 404 }
      );
    }

    const access = checkSessionAccess({
      sessionUserId: session.user_id,
      requesterUserId: auth.userId,
      guestTokenHash: session.guest_token_hash,
      guestToken: guest_token,
    });
    if (!access.ok) {
      return NextResponse.json<InitiateVapiSessionResponse>(
        { success: false, session_id, vapi_call_id: '', error: access.error },
        { status: access.status }
      );
    }

    if (!STARTABLE_STATUSES.has(session.session_status)) {
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id,
          vapi_call_id: '',
          error: `Interview session cannot be started from status "${session.session_status}".`,
        },
        { status: 409 }
      );
    }

    if (vapi_call_id) {
      if (typeof vapi_call_id !== 'string' || !vapi_call_id.trim()) {
        return NextResponse.json<InitiateVapiSessionResponse>(
          {
            success: false,
            session_id,
            vapi_call_id: '',
            error: 'Field "vapi_call_id" must be a non-empty string when provided.',
          },
          { status: 400 }
        );
      }

      const { error: linkError } = await supabase
        .from('interview_sessions')
        .update({
          vapi_call_id: vapi_call_id.trim(),
          session_status: 'active',
          started_at: session.started_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', session_id);

      if (linkError) {
        console.error('[InterviewStartRoute] Failed to link Vapi call to session:', linkError);
        return NextResponse.json<InitiateVapiSessionResponse>(
          {
            success: false,
            session_id,
            vapi_call_id: vapi_call_id.trim(),
            error: `Session link failed: ${linkError.message}`,
          },
          { status: 500 }
        );
      }

      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: true,
          session_id,
          vapi_call_id: vapi_call_id.trim(),
          assistant_id: assistant_id || null,
        },
        { status: 200 }
      );
    }

    let resolvedSystemPrompt = system_prompt;
    let resolvedAssistantId = assistant_id;
    const effectiveConfigId = config_id || session.config_id;

    if (!resolvedSystemPrompt && effectiveConfigId) {
      const { data: config, error: configError } = await supabase
        .from('interview_configs')
        .select('system_prompt, vapi_assistant_id')
        .eq('id', effectiveConfigId)
        .maybeSingle();

      if (configError) {
        console.warn('[InterviewStartRoute] Failed to query linked config:', configError);
      } else if (config) {
        resolvedSystemPrompt = config.system_prompt || undefined;
        if (!resolvedAssistantId) {
          resolvedAssistantId = config.vapi_assistant_id || undefined;
        }
      }
    }

    if (!resolvedSystemPrompt) {
      resolvedSystemPrompt =
        'You are a professional technical interviewer conducting a mock interview. Ask one direct question at a time.';
    }

    let vapiResult;
    try {
      vapiResult = await initiateVapiCall({
        systemPrompt: resolvedSystemPrompt,
        assistantId: resolvedAssistantId,
        customerPhoneNumber: customer_phone_number,
        metadata: {
          sessionId: session_id,
          configId: effectiveConfigId || null,
        },
      });
    } catch (providerError) {
      if (providerError instanceof VoiceProviderNotConfiguredError) {
        return NextResponse.json<InitiateVapiSessionResponse>(
          {
            success: false,
            session_id,
            vapi_call_id: '',
            provider: 'text',
            error: 'Voice provider is not configured. Continue in text mode at /interview/text.',
          },
          { status: 503 }
        );
      }
      throw providerError;
    }

    const vapiCallId = vapiResult.callId;

    const { error: sessionUpdateError } = await supabase
      .from('interview_sessions')
      .update({
        vapi_call_id: vapiCallId,
        session_status: 'connecting',
        started_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', session_id);

    if (sessionUpdateError) {
      console.error('[InterviewStartRoute] Failed to update session with vapi_call_id:', sessionUpdateError);
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id,
          vapi_call_id: vapiCallId,
          error: `Session update failed: ${sessionUpdateError.message}`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json<InitiateVapiSessionResponse>(
      {
        success: true,
        session_id,
        vapi_call_id: vapiCallId,
        web_call_url: vapiResult.webCallUrl,
        token: vapiResult.token,
        assistant_id: resolvedAssistantId,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error('[InterviewStartRoute] Error initiating Vapi session:', error);
    return NextResponse.json<InitiateVapiSessionResponse>(
      {
        success: false,
        session_id: '',
        vapi_call_id: '',
        error: error instanceof Error ? error.message : 'Internal server error initiating voice agent session.',
      },
      { status: 500 }
    );
  }
}
