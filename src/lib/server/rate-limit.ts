import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabaseClient } from '@/lib/server/supabase-admin';

export interface RateLimitOptions {
  /** Namespace prefix for the endpoint (e.g. 'submit', 'verify', 'status') */
  keyPrefix: string;
  /** Maximum requests allowed within windowMs */
  limit: number;
  /** Time window in milliseconds */
  windowMs: number;
  /** Optional custom discriminator appended to IP or used with customKey */
  keySuffix?: string;
  /** When true, key is scoped strictly to keyPrefix + keySuffix (without IP) */
  perSuffixOnly?: boolean;
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const MAX_MEMORY_ENTRIES = 5000;
const memoryStore = new Map<string, MemoryBucket>();

/**
 * Extracts client IP carefully:
 * Prefers single-value platform headers (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`)
 * before falling back to the first hop of `x-forwarded-for`.
 */
export function getClientIp(request: NextRequest): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (vercelIp) return vercelIp;
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

function checkMemoryRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const existing = memoryStore.get(key);

  if (!existing || now >= existing.resetAt) {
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
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSec: Math.ceil(windowMs / 1000),
    };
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

async function checkPostgresRateLimit(key: string, limit: number, windowMs: number) {
  const supabase = createServiceRoleSupabaseClient();
  const { data, error } = await supabase.rpc('check_and_increment_rate_limit', {
    p_key: key,
    p_limit: limit,
    p_window_ms: windowMs,
  });
  if (error || !data) {
    throw new Error(error?.message || 'Postgres rate limit RPC failed');
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.allowed !== 'boolean') {
    throw new Error('Malformed Postgres rate limit RPC response');
  }
  return {
    allowed: Boolean(row.allowed),
    remaining: Number(row.remaining ?? 0),
    retryAfterSec: Math.max(1, Number(row.retry_after_sec ?? 1)),
  };
}

/**
 * Shared production rate limiter:
 * 1. Uses Upstash Redis REST when UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN are set.
 * 2. Otherwise uses persistent Supabase PostgreSQL RPC `check_and_increment_rate_limit` across serverless instances.
 * 3. Falls back to in-memory limiter if external storage is unavailable during local unit execution.
 */
export async function checkRateLimit(
  request: NextRequest,
  options: RateLimitOptions,
  extraHeaders?: Record<string, string>
): Promise<NextResponse | null> {
  const ip = getClientIp(request);
  const key = options.perSuffixOnly && options.keySuffix
    ? `rl:${options.keyPrefix}:${options.keySuffix}`
    : options.keySuffix
    ? `rl:${options.keyPrefix}:${ip}:${options.keySuffix}`
    : `rl:${options.keyPrefix}:${ip}`;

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
      try {
        outcome = await checkPostgresRateLimit(key, options.limit, options.windowMs);
      } catch {
        outcome = checkMemoryRateLimit(key, options.limit, options.windowMs);
      }
    }
  } else {
    try {
      outcome = await checkPostgresRateLimit(key, options.limit, options.windowMs);
    } catch {
      outcome = checkMemoryRateLimit(key, options.limit, options.windowMs);
    }
  }

  if (outcome.allowed) {
    return null;
  }

  const msg = `Too many requests. Please try again in ${outcome.retryAfterSec} seconds.`;
  return NextResponse.json(
    {
      success: false,
      ok: false,
      message: msg,
      error: msg,
      code: 'RATE_LIMIT_EXCEEDED',
      data: {
        retryAfterSeconds: outcome.retryAfterSec,
      },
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
