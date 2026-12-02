import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { initiateVapiCall } from '@/lib/interview/vapi-server';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitHeaders,
} from '@/lib/rate-limit';
import { guestTokenMatches } from '@/lib/interview/guest-session';
import type {
  InitiateVapiSessionRequest,
  InitiateVapiSessionResponse,
} from '@/lib/interview/types';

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

    const supabase = getSupabaseServerClient();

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

    // 1. Fetch target session record
    const { data: session, error: sessionError } = await supabase
      .from('interview_sessions')
      .select('id, config_id, session_status, vapi_call_id, started_at, user_id, metadata')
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

    if ((session.user_id ?? null) !== (auth.userId ?? null)) {
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id,
          vapi_call_id: '',
          error: 'You do not have access to this interview session.',
        },
        { status: 403 }
      );
    }

    // Guest sessions have no owner id, so the per-session credential is the only proof of ownership.
    if (!session.user_id && !guestTokenMatches(session.metadata, guest_token)) {
      return NextResponse.json<InitiateVapiSessionResponse>(
        {
          success: false,
          session_id,
          vapi_call_id: '',
          error: 'You do not have access to this interview session.',
        },
        { status: 403 }
      );
    }

    // 2a. Browser-started call: attach the Vapi call id to the existing session.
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

      const callId = vapi_call_id.trim();

      // A session can be linked to one call only. Re-sending the same id is a no-op.
      if (session.vapi_call_id) {
        if (session.vapi_call_id === callId) {
          return NextResponse.json<InitiateVapiSessionResponse>(
            {
              success: true,
              session_id,
              vapi_call_id: callId,
              assistant_id: assistant_id || null,
            },
            { status: 200 }
          );
        }
        return NextResponse.json<InitiateVapiSessionResponse>(
          {
            success: false,
            session_id,
            vapi_call_id: '',
            error: 'This interview session is already linked to a different call.',
          },
          { status: 409 }
        );
      }

      if (!['idle', 'connecting'].includes(session.session_status)) {
        return NextResponse.json<InitiateVapiSessionResponse>(
          {
            success: false,
            session_id,
            vapi_call_id: '',
            error: `This interview session is ${session.session_status} and cannot accept a call.`,
          },
          { status: 409 }
        );
      }

      // Conditional write so two concurrent link requests cannot both succeed.
      const { data: linkedRows, error: linkError } = await supabase
        .from('interview_sessions')
        .update({
          vapi_call_id: callId,
          session_status: 'active',
          started_at: session.started_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', session_id)
        .is('vapi_call_id', null)
        .in('session_status', ['idle', 'connecting'])
        .select('id');

      if (!linkError && (!linkedRows || linkedRows.length === 0)) {
        return NextResponse.json<InitiateVapiSessionResponse>(
          {
            success: false,
            session_id,
            vapi_call_id: '',
            error: 'This interview session was modified concurrently. Please retry.',
          },
          { status: 409 }
        );
      }

      if (linkError) {
        if (linkError.code === '23505') {
          return NextResponse.json<InitiateVapiSessionResponse>(
            {
              success: false,
              session_id,
              vapi_call_id: '',
              error: 'This call is already linked to another interview session.',
            },
            { status: 409 }
          );
        }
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

    // 2b. Resolve system prompt from request or from linked config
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

    // 3. Initiate outbound handshake to Vapi with agent config structure
    const vapiResult = await initiateVapiCall({
      systemPrompt: resolvedSystemPrompt,
      assistantId: resolvedAssistantId,
      customerPhoneNumber: customer_phone_number,
      metadata: {
        sessionId: session_id,
        configId: effectiveConfigId || null,
      },
    });

    const vapiCallId = vapiResult.callId;

    // 4. Save resulting vapi_call_id back into interview_sessions record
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
  } catch (error: any) {
    console.error('[InterviewStartRoute] Error initiating Vapi session:', error);
    return NextResponse.json<InitiateVapiSessionResponse>(
      {
        success: false,
        session_id: '',
        vapi_call_id: '',
        error: error.message || 'Internal server error initiating voice agent session.',
      },
      { status: 500 }
    );
  }
}
