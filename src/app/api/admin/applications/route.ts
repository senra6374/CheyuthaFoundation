import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';

const VALID_PAYMENT_STATUSES = new Set(['under_review', 'verified', 'rejected']);
const VALID_MEMBERSHIP_STATUSES = new Set(['pending_approval', 'approved', 'rejected']);

export async function GET(request: NextRequest) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const paymentStatus = request.nextUrl.searchParams.get('paymentStatus') || '';
    const membershipStatus = request.nextUrl.searchParams.get('membershipStatus') || '';

    if (paymentStatus && !VALID_PAYMENT_STATUSES.has(paymentStatus)) {
      return NextResponse.json({ ok: false, error: 'Invalid paymentStatus filter.' }, { status: 400 });
    }
    if (membershipStatus && !VALID_MEMBERSHIP_STATUSES.has(membershipStatus)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid membershipStatus filter.' },
        { status: 400 }
      );
    }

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
