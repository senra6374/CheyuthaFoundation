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
    let q = supabase
      .from('members')
      .select(
        'id, application_id, member_id, full_name, gender, age, relation, mobile_number, email, address, any_query, hospital_name, doctor_name, aadhar_path, selfie_path, payment_screenshot_path, card_pdf_path, payment_amount, membership_duration_years, payment_status, membership_status, rejection_reason, status, email_status, email_error, verified_at, approved_at, rejected_at, issued_at, expires_at, verified_by, renewal_reminder_30d_sent_at, renewal_reminder_expired_sent_at, created_at, updated_at'
      )
      .order('created_at', { ascending: false });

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
