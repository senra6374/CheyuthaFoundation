import { NextRequest, NextResponse } from 'next/server';

export interface RateLimitOptions {
  /** Namespace prefix for the endpoint (e.g. 'submit', 'verify', 'status') */
  keyPrefix: string;
  /** Maximum requests allowed within windowMs */
  limit: number;
  /** Time window in milliseconds */
  windowMs: number;
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const MAX_MEMORY_ENTRIES = 5000;
const memoryStore = new Map<string, MemoryBucket>();

/**
 * Extracts the best-effort client IP from Vercel / reverse-proxy headers.
 */
export function getClientIp(request: NextRequest): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

function checkMemoryRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const existing = memoryStore.get(key);

  if (!existing || now >= existing.resetAt) {
    // Evict expired entries if map grows large
    if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
      for (const [k, v] of memoryStore.entries()) {
        if (now >= v.resetAt) memoryStore.delete(k);
        if (memoryStore.size < MAX_MEMORY_ENTRIES) break;
      }
      if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
        memoryStore.clear();
      }
    }

    const resetAt = now + windowMs;
    memoryStore.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSec: Math.ceil(windowMs / 1000) };
  }

  existing.count += 1;
  const remaining = Math.max(0, limit - existing.count);
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));

  return {
    allowed: existing.count <= limit,
    remaining,
    retryAfterSec,
  };
}

async function checkUpstashRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  redisUrl: string,
  redisToken: string
) {
  const baseUrl = redisUrl.replace(/\/$/, '');
  const res = await fetch(`${baseUrl}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${redisToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([
      ['INCR', key],
      ['PTTL', key],
    ]),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Upstash HTTP ${res.status}`);
  }

  const results = (await res.json()) as Array<{ result?: number }>;
  const count = Number(results?.[0]?.result ?? 1);
  let pttl = Number(results?.[1]?.result ?? -1);

  if (count === 1 || pttl < 0) {
    await fetch(`${baseUrl}/pexpire/${encodeURIComponent(key)}/${windowMs}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${redisToken}` },
      cache: 'no-store',
    }).catch(() => {});
    pttl = windowMs;
  }

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSec: Math.max(1, Math.ceil(pttl / 1000)),
  };
}

/**
 * Hybrid per-IP rate limiter:
 * - Uses Upstash Redis REST globally across serverless instances when
 *   UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are configured.
 * - Automatically falls back to an in-memory fixed-window limiter otherwise.
 *
 * Returns a 429 NextResponse when the limit is exceeded, or null if allowed.
 */
export async function checkRateLimit(
  request: NextRequest,
  options: RateLimitOptions,
  extraHeaders?: Record<string, string>
): Promise<NextResponse | null> {
  const ip = getClientIp(request);
  const key = `rl:${options.keyPrefix}:${ip}`;

  const redisUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const redisToken = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();

  let outcome: { allowed: boolean; remaining: number; retryAfterSec: number };

  if (redisUrl && redisToken) {
    try {
      outcome = await checkUpstashRateLimit(
        key,
        options.limit,
        options.windowMs,
        redisUrl,
        redisToken
      );
    } catch {
      outcome = checkMemoryRateLimit(key, options.limit, options.windowMs);
    }
  } else {
    outcome = checkMemoryRateLimit(key, options.limit, options.windowMs);
  }

  if (outcome.allowed) {
    return null;
  }

  return NextResponse.json(
    {
      ok: false,
      error: `Too many requests. Please try again in ${outcome.retryAfterSec} seconds.`,
    },
    {
      status: 429,
      headers: {
        ...extraHeaders,
        'Retry-After': String(outcome.retryAfterSec),
        'X-RateLimit-Limit': String(options.limit),
        'X-RateLimit-Remaining': String(outcome.remaining),
      },
    }
  );
}
