import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_HINT_COOKIE,
  ADMIN_REFRESH_COOKIE,
  createServerSupabaseClient,
  isSupabaseNetworkError,
} from '@/lib/server/supabase-admin';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const refreshToken =
      String(body.refreshToken || '').trim() ||
      request.cookies.get(ADMIN_REFRESH_COOKIE)?.value?.trim() ||
      '';

    if (!refreshToken) {
      return NextResponse.json(
        { ok: false, error: 'Refresh token missing.' },
        { status: 401 }
      );
    }

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });

    if (error || !data.session || !data.user) {
      if (error && isSupabaseNetworkError(error)) {
        return NextResponse.json(
          { ok: false, error: 'Unable to reach authentication service.' },
          { status: 502 }
        );
      }
      return NextResponse.json(
        { ok: false, error: error?.message || 'Session expired. Please sign in again.' },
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
          email: data.user.email || '',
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
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: isNet ? 502 : 500 });
  }
}
