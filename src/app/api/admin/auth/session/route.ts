import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseNetworkError, verifyAdminRequest } from '@/lib/server/supabase-admin';

export async function GET(request: NextRequest) {
  try {
    const admin = await verifyAdminRequest(request);
    if (!admin) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({
      ok: true,
      access_token: admin.token,
      user: {
        id: admin.user.id,
        email: admin.user.email || '',
      },
    });
  } catch (err) {
    const isNet = isSupabaseNetworkError(err);
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: isNet ? 502 : 500 });
  }
}
