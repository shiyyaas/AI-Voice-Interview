import type { NextRequest } from 'next/server';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_TRACKED_KEYS = 10_000;

/**
 * Fixed-window in-memory limiter. This is per-process only; use a shared store
 * (Redis/Upstash) when running more than one instance.
 *
 * When the key map is full and every bucket is still active, the bucket whose
 * window ends soonest is evicted so the map stays within MAX_TRACKED_KEYS.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number = Date.now()
): RateLimitResult {
  const bucket = buckets.get(key);

  if (!bucket || now >= bucket.resetAt) {
    if (!bucket && buckets.size >= MAX_TRACKED_KEYS) {
      buckets.forEach((existing, existingKey) => {
        if (now >= existing.resetAt) buckets.delete(existingKey);
      });

      if (buckets.size >= MAX_TRACKED_KEYS) {
        let soonestKey = null as string | null;
        let soonestResetAt = Infinity;
        buckets.forEach((existing, existingKey) => {
          if (existing.resetAt < soonestResetAt) {
            soonestResetAt = existing.resetAt;
            soonestKey = existingKey;
          }
        });
        if (soonestKey !== null) buckets.delete(soonestKey);
      }
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  bucket.count += 1;
  return { allowed: true, remaining: limit - bucket.count, retryAfterSeconds: 0 };
}

/**
 * Number of reverse proxies in front of the app that append to X-Forwarded-For.
 * Defaults to 1 (a single ingress/platform proxy). Set TRUSTED_PROXY_HOPS=0 when
 * no proxy is in front of the app; forwarding headers are then ignored entirely.
 */
function trustedProxyHops(): number {
  const raw = process.env.TRUSTED_PROXY_HOPS;
  if (raw === undefined || raw === '') return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 1;
}

/**
 * Returns the client address as seen by the trusted proxy. Entries to the left
 * of the trusted hops are client-supplied and can be forged, so they are never used.
 */
export function clientIdentifier(req: NextRequest): string {
  const hops = trustedProxyHops();
  if (hops === 0) return 'anonymous';

  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const entries = forwarded
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const trusted = entries[entries.length - hops];
    if (trusted) return trusted;
  }

  return req.headers.get('x-real-ip')?.trim() || 'anonymous';
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'Retry-After': String(result.retryAfterSeconds),
    'X-RateLimit-Remaining': String(result.remaining),
  };
}

export function resetRateLimits(): void {
  buckets.clear();
}

export function trackedRateLimitKeyCount(): number {
  return buckets.size;
}
