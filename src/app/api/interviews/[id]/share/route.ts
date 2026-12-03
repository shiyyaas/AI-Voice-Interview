import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveRequestAuth } from '@/lib/supabase/auth';
import { guestTokenFromRequest, loadSessionForRequest } from '@/lib/interview/session-access';
import { createShareToken } from '@/lib/share/share-token';

interface RouteContext {
  params: { id: string };
}

export async function POST(req: NextRequest, { params }: RouteContext) {
  const auth = await resolveRequestAuth(req);
  if (auth.invalidToken) {
    return NextResponse.json({ success: false, error: 'Invalid token.' }, { status: 401 });
  }

  let body: { guestToken?: string } = {};
  try {
    body = (await req.json()) as { guestToken?: string };
  } catch {
    body = {};
  }

  const supabase = getSupabaseServerClient(auth.token ?? undefined);
  const loaded = await loadSessionForRequest(
    supabase,
    params.id,
    auth.userId,
    guestTokenFromRequest(req, body.guestToken)
  );
  if (!loaded.ok) {
    return NextResponse.json({ success: false, error: loaded.error }, { status: loaded.status });
  }
  if (loaded.session.session_status !== 'completed') {
    return NextResponse.json(
      { success: false, error: 'Only completed interviews can be shared.' },
      { status: 409 }
    );
  }

  try {
    const { token, expiresAt } = createShareToken(params.id);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
    return NextResponse.json({
      success: true,
      url: `${baseUrl.replace(/\/$/, '')}/share/${token}`,
      expiresAt,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Sharing is not configured on this deployment.',
      },
      { status: 503 }
    );
  }
}
