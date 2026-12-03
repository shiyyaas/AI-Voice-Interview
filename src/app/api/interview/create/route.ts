import { NextRequest, NextResponse } from 'next/server';
import { generateInterviewPrompt } from '@/lib/interview/gemini';
import { getSupabaseServerClient, getSupabaseServerConfigError } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { createGuestToken } from '@/lib/supabase/guest-token';
import { checkSessionAccess } from '@/lib/supabase/ownership';
import { checkCostCaps } from '@/lib/cost/caps';
import { defaultTechStackForRole, findRoleDefinition, roleCatalogueTitles } from '@/lib/interview/roles';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitHeaders,
} from '@/lib/rate-limit';
import type {
  CreateInterviewConfigRequest,
  CreateInterviewConfigResponse,
  ExperienceLevel,
  InterviewType,
} from '@/lib/interview/types';

const VALID_EXPERIENCE_LEVELS: ExperienceLevel[] = [
  'intern',
  'junior',
  'mid',
  'senior',
  'lead',
  'executive',
];

const VALID_INTERVIEW_TYPES: InterviewType[] = [
  'technical',
  'behavioral',
  'system_design',
  'mixed',
];

const MIN_QUESTIONS = 6;
const MAX_QUESTIONS = 10;
const MIN_DURATION_MINUTES = 1;
const MAX_DURATION_MINUTES = 120;

function badRequest(error: string): NextResponse<CreateInterviewConfigResponse> {
  return NextResponse.json<CreateInterviewConfigResponse>(
    { success: false, config_id: '', system_prompt: '', error },
    { status: 400 }
  );
}

export async function POST(req: NextRequest) {
  try {
    const rate = checkRateLimit(`create:${clientIdentifier(req)}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json<CreateInterviewConfigResponse>(
        {
          success: false,
          config_id: '',
          system_prompt: '',
          error: 'Too many interview creation requests. Please retry shortly.',
        },
        { status: 429, headers: rateLimitHeaders(rate) }
      );
    }

    const body = (await req.json()) as CreateInterviewConfigRequest;
    const {
      job_role,
      experience_level,
      tech_stack,
      question_count,
      session_id,
      interview_type = 'technical',
      duration_minutes = 15,
      guest_token,
    } = body;

    const auth = await resolveRequestAuth(req);
    if (auth.invalidToken) {
      return NextResponse.json<CreateInterviewConfigResponse>(
        {
          success: false,
          config_id: '',
          system_prompt: '',
          error: 'Invalid or expired authentication token.',
        },
        { status: 401 }
      );
    }
    const userId = auth.userId;
    const configError = getSupabaseServerConfigError({ requireServiceRole: !userId });
    if (configError) {
      return NextResponse.json<CreateInterviewConfigResponse>(
        { success: false, config_id: '', system_prompt: '', error: configError },
        { status: 503 }
      );
    }

    const roleTitle = typeof job_role === 'string' ? job_role.trim() : '';
    if (!roleTitle) {
      return badRequest('Field "job_role" is required and must be a non-empty string.');
    }
    if (!findRoleDefinition(roleTitle)) {
      return badRequest(
        `Unknown role. Allowed roles: ${roleCatalogueTitles().join(', ')}`
      );
    }

    const normalizedExpLevel = (
      typeof experience_level === 'string' ? experience_level.toLowerCase().trim() : ''
    ) as ExperienceLevel;
    if (!VALID_EXPERIENCE_LEVELS.includes(normalizedExpLevel)) {
      return badRequest(
        `Invalid "experience_level". Allowed values: ${VALID_EXPERIENCE_LEVELS.join(', ')}`
      );
    }

    let sanitizedTechStack: string[];
    if (tech_stack === undefined || tech_stack === null) {
      sanitizedTechStack = defaultTechStackForRole(roleTitle);
    } else if (!Array.isArray(tech_stack)) {
      return badRequest('Field "tech_stack" must be an array of strings when provided.');
    } else {
      sanitizedTechStack = tech_stack
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim());
      if (sanitizedTechStack.length === 0) {
        sanitizedTechStack = defaultTechStackForRole(roleTitle);
      }
    }

    const parsedQuestionCount = question_count === undefined ? 7 : Number(question_count);
    if (
      !Number.isInteger(parsedQuestionCount) ||
      parsedQuestionCount < MIN_QUESTIONS ||
      parsedQuestionCount > MAX_QUESTIONS
    ) {
      return badRequest(
        `Field "question_count" must be an integer between ${MIN_QUESTIONS} and ${MAX_QUESTIONS}.`
      );
    }

    const parsedDuration = duration_minutes === undefined ? 15 : Number(duration_minutes);
    if (
      !Number.isInteger(parsedDuration) ||
      parsedDuration < MIN_DURATION_MINUTES ||
      parsedDuration > MAX_DURATION_MINUTES
    ) {
      return badRequest(
        `Field "duration_minutes" must be an integer between ${MIN_DURATION_MINUTES} and ${MAX_DURATION_MINUTES}.`
      );
    }

    if (!VALID_INTERVIEW_TYPES.includes(interview_type as InterviewType)) {
      return badRequest(
        `Invalid "interview_type". Allowed values: ${VALID_INTERVIEW_TYPES.join(', ')}`
      );
    }
    const normalizedInterviewType = interview_type as InterviewType;

    const costCap = checkCostCaps({
      durationMinutes: parsedDuration,
      questionCount: parsedQuestionCount,
    });
    if (!costCap.ok) {
      return NextResponse.json<CreateInterviewConfigResponse>(
        { success: false, config_id: '', system_prompt: '', error: costCap.error },
        { status: 429 }
      );
    }

    const systemPrompt = await generateInterviewPrompt({
      jobRole: roleTitle,
      experienceLevel: normalizedExpLevel,
      techStack: sanitizedTechStack,
      questionCount: parsedQuestionCount,
      interviewType: normalizedInterviewType,
      durationMinutes: parsedDuration,
    });

    const supabase = getSupabaseServerClient(auth.token ?? undefined);

    let targetSessionId = typeof session_id === 'string' && session_id.trim() ? session_id.trim() : undefined;
    let existingConfigId: string | null = null;
    let existingGuestTokenHash: string | null = null;

    if (targetSessionId) {
      const { data: sessionData, error: sessionFetchError } = await supabase
        .from('interview_sessions')
        .select('id, config_id, user_id, guest_token_hash')
        .eq('id', targetSessionId)
        .maybeSingle();

      if (sessionFetchError) {
        console.error('[InterviewCreateRoute] Error fetching session:', sessionFetchError);
        return NextResponse.json<CreateInterviewConfigResponse>(
          { success: false, config_id: '', system_prompt: '', error: 'Could not load the session.' },
          { status: 500 }
        );
      }

      if (!sessionData) {
        return NextResponse.json<CreateInterviewConfigResponse>(
          {
            success: false,
            config_id: '',
            system_prompt: '',
            error: `Interview session "${targetSessionId}" was not found.`,
          },
          { status: 404 }
        );
      }

      const access = checkSessionAccess({
        sessionUserId: sessionData.user_id,
        requesterUserId: userId,
        guestTokenHash: sessionData.guest_token_hash,
        guestToken: guest_token,
      });
      if (!access.ok) {
        return NextResponse.json<CreateInterviewConfigResponse>(
          { success: false, config_id: '', system_prompt: '', error: access.error },
          { status: access.status }
        );
      }

      existingConfigId = sessionData.config_id;
      existingGuestTokenHash = sessionData.guest_token_hash;
    }

    let configId = existingConfigId;

    if (configId) {
      const { data: configRow, error: configLookupError } = await supabase
        .from('interview_configs')
        .select('user_id')
        .eq('id', configId)
        .maybeSingle();

      if (configLookupError) {
        console.error('[InterviewCreateRoute] Error loading config:', configLookupError);
        return NextResponse.json<CreateInterviewConfigResponse>(
          { success: false, config_id: '', system_prompt: '', error: 'Could not load the interview config.' },
          { status: 500 }
        );
      }
      if (!configRow) {
        return NextResponse.json<CreateInterviewConfigResponse>(
          { success: false, config_id: '', system_prompt: '', error: 'Interview config not found.' },
          { status: 404 }
        );
      }
      if ((configRow.user_id ?? null) !== (userId ?? null)) {
        return NextResponse.json<CreateInterviewConfigResponse>(
          {
            success: false,
            config_id: '',
            system_prompt: '',
            error: 'You do not have access to this interview config.',
          },
          { status: 403 }
        );
      }

      const { data: updatedConfig, error: updateError } = await supabase
        .from('interview_configs')
        .update({
          role_title: roleTitle,
          experience_level: normalizedExpLevel,
          technical_stack: sanitizedTechStack,
          interview_type: normalizedInterviewType,
          system_prompt: systemPrompt,
          duration_minutes: parsedDuration,
          updated_at: new Date().toISOString(),
        })
        .eq('id', configId)
        .select('id')
        .single();

      if (updateError || !updatedConfig) {
        console.error('[InterviewCreateRoute] Failed to update interview config:', updateError);
        return NextResponse.json<CreateInterviewConfigResponse>(
          { success: false, config_id: '', system_prompt: '', error: 'Failed to update interview config.' },
          { status: 500 }
        );
      }
      configId = updatedConfig.id;
    } else {
      const { data: newConfig, error: insertError } = await supabase
        .from('interview_configs')
        .insert({
          user_id: userId,
          role_title: roleTitle,
          industry: 'Software Engineering',
          experience_level: normalizedExpLevel,
          technical_stack: sanitizedTechStack,
          interview_type: normalizedInterviewType,
          system_prompt: systemPrompt,
          duration_minutes: parsedDuration,
          is_template: false,
        })
        .select('id')
        .single();

      if (insertError || !newConfig) {
        console.error('[InterviewCreateRoute] Failed to insert interview config:', insertError);
        return NextResponse.json<CreateInterviewConfigResponse>(
          { success: false, config_id: '', system_prompt: '', error: 'Failed to create interview config.' },
          { status: 500 }
        );
      }
      configId = newConfig.id;
    }

    const issuedGuestToken = !userId && !existingGuestTokenHash ? createGuestToken() : null;

    if (targetSessionId) {
      const { error: sessionUpdateError } = await supabase
        .from('interview_sessions')
        .update({
          config_id: configId,
          updated_at: new Date().toISOString(),
          ...(issuedGuestToken ? { guest_token_hash: issuedGuestToken.hash } : {}),
        })
        .eq('id', targetSessionId);

      if (sessionUpdateError) {
        console.error('[InterviewCreateRoute] Could not update session with config_id:', sessionUpdateError);
        return NextResponse.json<CreateInterviewConfigResponse>(
          { success: false, config_id: '', system_prompt: '', error: 'Failed to link the session.' },
          { status: 500 }
        );
      }
    } else {
      const { data: newSession, error: newSessionError } = await supabase
        .from('interview_sessions')
        .insert({
          user_id: userId,
          config_id: configId,
          session_status: 'idle',
          guest_token_hash: issuedGuestToken?.hash ?? null,
        })
        .select('id')
        .single();

      if (newSessionError || !newSession) {
        console.error('[InterviewCreateRoute] Could not create new session:', newSessionError);
        return NextResponse.json<CreateInterviewConfigResponse>(
          { success: false, config_id: '', system_prompt: '', error: 'Failed to create the interview session.' },
          { status: 500 }
        );
      }
      targetSessionId = newSession.id;
    }

    return NextResponse.json<CreateInterviewConfigResponse>(
      {
        success: true,
        config_id: configId,
        session_id: targetSessionId,
        system_prompt: systemPrompt,
        guest_token:
          issuedGuestToken?.token ?? (existingGuestTokenHash && guest_token ? guest_token : null),
        duration_minutes: parsedDuration,
        question_count: parsedQuestionCount,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error('[InterviewCreateRoute] Unhandled error during interview creation:', error);
    return NextResponse.json<CreateInterviewConfigResponse>(
      {
        success: false,
        config_id: '',
        system_prompt: '',
        error: error instanceof Error ? error.message : 'Internal server error while creating interview configuration.',
      },
      { status: 500 }
    );
  }
}
