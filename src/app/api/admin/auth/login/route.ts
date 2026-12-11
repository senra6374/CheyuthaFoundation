import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_HINT_COOKIE,
  ADMIN_REFRESH_COOKIE,
  createServerSupabaseClient,
  isSupabaseNetworkError,
} from '@/lib/server/supabase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';

export async function POST(request: NextRequest) {
  const rateLimited = await checkRateLimit(request, {
    keyPrefix: 'admin-login',
    limit: 15,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const email = String(body.email || '').trim();
    const password = String(body.password || '');

    if (!email || !password) {
      return NextResponse.json(
        { ok: false, error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      if (isSupabaseNetworkError(error)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Unable to reach authentication service (Supabase host unreachable). Please verify the Supabase project is active and SUPABASE_URL is configured.',
          },
          { status: 502 }
        );
      }
      return NextResponse.json(
        { ok: false, error: error.message || 'Invalid credentials. Please try again.' },
        { status: 401 }
      );
    }

    if (!data.session || !data.user) {
      return NextResponse.json(
        { ok: false, error: 'Authentication succeeded without an active session.' },
        { status: 401 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600,
        user: {
          id: data.user.id,
          email: data.user.email || email,
        },
      },
    });

    const isProd = process.env.NODE_ENV === 'production';
    res.cookies.set(ADMIN_ACCESS_COOKIE, data.session.access_token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24,
    });
    if (data.session.refresh_token) {
      res.cookies.set(ADMIN_REFRESH_COOKIE, data.session.refresh_token, {
        httpOnly: true,
        secure: isProd,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
    }
    res.cookies.set(ADMIN_HINT_COOKIE, '1', {
      httpOnly: false,
      secure: isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch (err) {
    const isNet = isSupabaseNetworkError(err);
    const message = isNet
      ? 'Unable to reach authentication service (Supabase host unreachable). Please verify the Supabase project is active and SUPABASE_URL is configured.'
      : err instanceof Error
        ? err.message
        : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: isNet ? 502 : 500 });
  }
}
