import { createHash, randomBytes, timingSafeEqual } from 'crypto';

/**
 * Guest interview sessions have no user_id, so ownership cannot be proven from
 * the session row alone. On creation the server issues a random token, returns
 * it once to the browser, and stores only its SHA-256 hash in session metadata.
 * Later routes must present the token before reading or writing a guest session.
 */
export const GUEST_TOKEN_HASH_KEY = 'guestTokenHash';

export function createGuestToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashGuestToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function guestMetadataWithToken(token: string): Record<string, string> {
  return { [GUEST_TOKEN_HASH_KEY]: hashGuestToken(token) };
}

export function guestTokenMatches(metadata: unknown, presented: unknown): boolean {
  if (typeof presented !== 'string' || !presented) return false;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return false;

  const stored = (metadata as Record<string, unknown>)[GUEST_TOKEN_HASH_KEY];
  if (typeof stored !== 'string' || !stored) return false;

  const storedBuf = Buffer.from(stored);
  const presentedBuf = Buffer.from(hashGuestToken(presented));
  return storedBuf.length === presentedBuf.length && timingSafeEqual(storedBuf, presentedBuf);
}
