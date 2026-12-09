import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';

export async function GET(request: NextRequest) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const paymentStatus = request.nextUrl.searchParams.get('paymentStatus') || '';
    const membershipStatus = request.nextUrl.searchParams.get('membershipStatus') || '';

    const supabase = createServerSupabaseClient(admin.token);
    let q = supabase.from('members').select('*').order('created_at', { ascending: false });

    if (paymentStatus) q = q.eq('payment_status', paymentStatus);
    if (membershipStatus) q = q.eq('membership_status', membershipStatus);

    const { data, error } = await q;
    if (error) {
      return NextResponse.json(
        { ok: false, error: `Failed to fetch applications: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, members: data || [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
