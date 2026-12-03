import { guestTokenMatches } from './guest-token';

export type SessionAccessResult =
  | { ok: true }
  | { ok: false; status: 401 | 403; error: string };

export function checkSessionAccess(params: {
  sessionUserId: string | null;
  requesterUserId: string | null;
  guestTokenHash: string | null;
  guestToken?: string | null;
}): SessionAccessResult {
  const { sessionUserId, requesterUserId, guestTokenHash, guestToken } = params;

  if (sessionUserId) {
    if (!requesterUserId) {
      return { ok: false, status: 401, error: 'Authentication required for this session.' };
    }
    if (sessionUserId !== requesterUserId) {
      return { ok: false, status: 403, error: 'You do not have access to this interview session.' };
    }
    return { ok: true };
  }

  if (!guestTokenMatches(guestToken, guestTokenHash)) {
    return { ok: false, status: 403, error: 'A valid guest token is required for this session.' };
  }

  return { ok: true };
}
