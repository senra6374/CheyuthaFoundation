import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';

export class ServerConfigError extends Error {
  readonly code = 'SERVER_CONFIGURATION_ERROR';
  constructor(message: string) {
    super(message);
    this.name = 'ServerConfigError';
  }
}

export function getServerSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!url || !key) {
    throw new Error('Server Supabase configuration missing (SUPABASE_URL or key)');
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid SUPABASE_URL configuration');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Invalid SUPABASE_URL protocol');
  }

  return { url, key };
}

export const ADMIN_ACCESS_COOKIE = 'cf_admin_access_token';
export const ADMIN_REFRESH_COOKIE = 'cf_admin_refresh_token';
export const ADMIN_HINT_COOKIE = 'cf_admin_hint';

const clientCache = new Map<string, SupabaseClient>();

function getCachedClient(url: string, key: string): SupabaseClient {
  const cacheKey = `${url}::${key}`;
  let client = clientCache.get(cacheKey);
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    clientCache.set(cacheKey, client);
  }
  return client;
}

export function isSupabaseNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const cause = err instanceof Error && 'cause' in err ? String((err as { cause?: unknown }).cause) : '';
  const combined = `${msg} ${cause}`.toLowerCase();
  return (
    combined.includes('fetch failed') ||
    combined.includes('enotfound') ||
    combined.includes('econnrefused') ||
    combined.includes('etimedout') ||
    combined.includes('network')
  );
}

export function getPublicOrigin(request: NextRequest): string {
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  return request.nextUrl.origin;
}

export function createServerSupabaseClient(accessToken?: string): SupabaseClient {
  const { url, key } = getServerSupabaseConfig();
  const hasServiceRole = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());
  const useUserToken = Boolean(accessToken && !hasServiceRole);

  if (!useUserToken) {
    return getCachedClient(url, key);
  }

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Strictly requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (never falls back to anon key).
 * Use for locked-down server-only tables such as email_otp_challenges and email_verifications.
 */
export function createServiceRoleSupabaseClient(): SupabaseClient {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!url || !serviceKey) {
    throw new ServerConfigError(
      'Server Supabase service role configuration is missing (SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ServerConfigError('Invalid SUPABASE_URL configuration.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ServerConfigError('Invalid SUPABASE_URL protocol.');
  }

  return getCachedClient(url, serviceKey);
}

export async function verifyAdminRequest(
  request: NextRequest
): Promise<{ user: User; token: string } | null> {
  const authHeader = request.headers.get('authorization') || '';
  let token = '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    token = request.cookies.get(ADMIN_ACCESS_COOKIE)?.value?.trim() || '';
  }
  if (!token) return null;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }

  return { user: data.user, token };
}
