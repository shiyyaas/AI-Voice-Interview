import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function hashGuestToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createGuestToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashGuestToken(token) };
}

export function guestTokenMatches(
  token: string | null | undefined,
  storedHash: string | null | undefined
): boolean {
  if (!token || !storedHash) return false;
  const candidate = Buffer.from(hashGuestToken(token), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  if (candidate.length !== expected.length || expected.length === 0) return false;
  return timingSafeEqual(candidate, expected);
}
