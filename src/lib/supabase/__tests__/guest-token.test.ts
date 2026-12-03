import { describe, it, expect } from 'vitest';
import { createGuestToken, guestTokenMatches, hashGuestToken } from '@/lib/supabase/guest-token';

describe('guest tokens', () => {
  it('creates a token and matching hash', () => {
    const { token, hash } = createGuestToken();
    expect(token.length).toBeGreaterThan(20);
    expect(hash).toBe(hashGuestToken(token));
    expect(hash).toHaveLength(64);
    expect(guestTokenMatches(token, hash)).toBe(true);
  });

  it('rejects a different token', () => {
    const first = createGuestToken();
    const second = createGuestToken();
    expect(guestTokenMatches(second.token, first.hash)).toBe(false);
  });

  it('rejects missing tokens and hashes', () => {
    const { token, hash } = createGuestToken();
    expect(guestTokenMatches(null, hash)).toBe(false);
    expect(guestTokenMatches(token, null)).toBe(false);
    expect(guestTokenMatches('', '')).toBe(false);
  });
});
