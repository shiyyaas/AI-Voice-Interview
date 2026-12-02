import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Guest interview sessions have no owning user (`user_id` is null). Without a
 * credential, any anonymous requester holding a session UUID could modify it.
 * The server issues an HMAC over the session id at creation time; guest writes
 * must present it back in the `x-guest-session-token` header.
 */
export const GUEST_SESSION_TOKEN_HEADER = 'x-guest-session-token';

function getGuestSecret(): string {
  const secret = process.env.GUEST_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('GUEST_SESSION_SECRET is not configured.');
  }
  return secret;
}

export function issueGuestSessionToken(sessionId: string): string {
  return createHmac('sha256', getGuestSecret())
    .update(`guest-session:${sessionId}`)
    .digest('hex');
}

export function verifyGuestSessionToken(sessionId: string, token: string | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const expected = Buffer.from(issueGuestSessionToken(sessionId), 'utf8');
  const provided = Buffer.from(token, 'utf8');
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(expected, provided);
}
