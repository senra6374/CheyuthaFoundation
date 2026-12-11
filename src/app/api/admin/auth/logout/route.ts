import { NextResponse } from 'next/server';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_HINT_COOKIE,
  ADMIN_REFRESH_COOKIE,
} from '@/lib/server/supabase-admin';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ADMIN_ACCESS_COOKIE);
  res.cookies.delete(ADMIN_REFRESH_COOKIE);
  res.cookies.delete(ADMIN_HINT_COOKIE);
  return res;
}
