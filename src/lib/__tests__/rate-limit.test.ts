import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitHeaders,
  resetRateLimits,
} from '@/lib/rate-limit';

describe('checkRateLimit', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('allows requests up to the limit and blocks the next one', () => {
    const now = 1_000_000;

    expect(checkRateLimit('create:1.2.3.4', 3, 60_000, now).allowed).toBe(true);
    expect(checkRateLimit('create:1.2.3.4', 3, 60_000, now + 1).allowed).toBe(true);
    expect(checkRateLimit('create:1.2.3.4', 3, 60_000, now + 2).allowed).toBe(true);

    const blocked = checkRateLimit('create:1.2.3.4', 3, 60_000, now + 3);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('resets the window after it expires', () => {
    const now = 1_000_000;
    checkRateLimit('start:key', 1, 60_000, now);

    expect(checkRateLimit('start:key', 1, 60_000, now + 59_999).allowed).toBe(false);
    expect(checkRateLimit('start:key', 1, 60_000, now + 60_000).allowed).toBe(true);
  });

  it('tracks keys independently', () => {
    const now = 1_000_000;
    checkRateLimit('evaluate:a', 1, 60_000, now);

    expect(checkRateLimit('evaluate:a', 1, 60_000, now + 1).allowed).toBe(false);
    expect(checkRateLimit('evaluate:b', 1, 60_000, now + 1).allowed).toBe(true);
  });

  it('exposes retry metadata in headers', () => {
    expect(rateLimitHeaders({ allowed: false, remaining: 0, retryAfterSeconds: 12 })).toEqual({
      'Retry-After': '12',
      'X-RateLimit-Remaining': '0',
    });
  });
});

describe('clientIdentifier', () => {
  it('uses the first forwarded address', () => {
    const req = new NextRequest('http://localhost/api/test', {
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
    });
    expect(clientIdentifier(req)).toBe('203.0.113.7');
  });

  it('falls back to x-real-ip and then anonymous', () => {
    const realIp = new NextRequest('http://localhost/api/test', {
      headers: { 'x-real-ip': '198.51.100.9' },
    });
    expect(clientIdentifier(realIp)).toBe('198.51.100.9');

    const none = new NextRequest('http://localhost/api/test');
    expect(clientIdentifier(none)).toBe('anonymous');
  });
});
