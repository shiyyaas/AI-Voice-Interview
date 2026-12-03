import { createHmac, timingSafeEqual } from 'node:crypto';

export const DEFAULT_SHARE_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface ShareTokenPayload {
  sid: string;
  exp: number;
}

export interface ShareTokenOptions {
  secret?: string;
  ttlSeconds?: number;
  now?: number;
}

export type ShareTokenVerification =
  | { ok: true; sessionId: string; expiresAt: string }
  | { ok: false; error: string };

function resolveSecret(explicit?: string): string {
  const secret = explicit ?? process.env.SHARE_TOKEN_SECRET;
  if (!secret) {
    throw new Error('SHARE_TOKEN_SECRET is not configured.');
  }
  return secret;
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createShareToken(
  sessionId: string,
  options: ShareTokenOptions = {}
): { token: string; expiresAt: string } {
  const secret = resolveSecret(options.secret);
  const now = options.now ?? Date.now();
  const ttlSeconds = options.ttlSeconds ?? DEFAULT_SHARE_TTL_SECONDS;
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const payload = Buffer.from(JSON.stringify({ sid: sessionId, exp })).toString('base64url');
  return {
    token: `${payload}.${sign(payload, secret)}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyShareToken(
  token: string,
  options: { secret?: string; now?: number } = {}
): ShareTokenVerification {
  let secret: string;
  try {
    secret = resolveSecret(options.secret);
  } catch {
    return { ok: false, error: 'Sharing is not configured.' };
  }

  const [payload, signature] = token.split('.');
  if (!payload || !signature) return { ok: false, error: 'Malformed share token.' };

  const expected = sign(payload, secret);
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return { ok: false, error: 'Invalid share token.' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as ShareTokenPayload;
    if (!parsed.sid || !Number.isFinite(parsed.exp)) {
      return { ok: false, error: 'Invalid share token payload.' };
    }
    const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
    if (parsed.exp < nowSeconds) return { ok: false, error: 'Share link has expired.' };
    return {
      ok: true,
      sessionId: parsed.sid,
      expiresAt: new Date(parsed.exp * 1000).toISOString(),
    };
  } catch {
    return { ok: false, error: 'Invalid share token payload.' };
  }
}
