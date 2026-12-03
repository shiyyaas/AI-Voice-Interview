import { describe, it, expect } from 'vitest';
import { createShareToken, verifyShareToken } from '@/lib/share/share-token';

const SECRET = 'test-share-secret';
const SESSION_ID = '11111111-2222-4333-8444-555555555555';

describe('share tokens', () => {
  it('round-trips a valid token', () => {
    const { token } = createShareToken(SESSION_ID, { secret: SECRET });
    const result = verifyShareToken(token, { secret: SECRET });
    expect(result).toMatchObject({ ok: true, sessionId: SESSION_ID });
  });

  it('rejects tampering', () => {
    const { token } = createShareToken(SESSION_ID, { secret: SECRET });
    const tampered = `${token.slice(0, -1)}x`;
    expect(verifyShareToken(tampered, { secret: SECRET }).ok).toBe(false);
  });

  it('rejects an expired token', () => {
    const { token } = createShareToken(SESSION_ID, {
      secret: SECRET,
      now: Date.now() - 10_000,
      ttlSeconds: 1,
    });
    expect(verifyShareToken(token, { secret: SECRET }).ok).toBe(false);
  });

  it('rejects malformed tokens', () => {
    expect(verifyShareToken('not-a-token', { secret: SECRET }).ok).toBe(false);
  });
});
