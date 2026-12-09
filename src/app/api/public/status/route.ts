import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/server/supabase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { CONFIG } from '@/lib/config';

export async function GET(request: NextRequest) {
  const rateLimited = await checkRateLimit(request, {
    keyPrefix: 'public-status',
    limit: 30,
    windowMs: 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const raw = (request.nextUrl.searchParams.get('q') || '').trim();
  if (!raw) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Please enter your Application ID, Member ID, or 10-digit Mobile Number.',
      },
      { status: 400 }
    );
  }

  try {
    const supabase = createServerSupabaseClient();
    const normalized = raw.toUpperCase();
    const selectCols =
      'id, application_id, member_id, full_name, payment_amount, membership_duration_years, payment_status, membership_status, status, rejection_reason, card_pdf_path, created_at, verified_at, approved_at, rejected_at, issued_at, expires_at, renewal_status, renewal_plan_years, renewal_amount, renewal_requested_at, renewal_rejection_reason, last_renewed_at, renewal_count';

    let q = supabase.from('members').select(selectCols);
    if (/^[6-9]\d{9}$/.test(raw)) {
      q = q.eq('mobile_number', raw).order('created_at', { ascending: false }).limit(1);
    } else if (normalized.startsWith('APP')) {
      q = q.eq('application_id', normalized).limit(1);
    } else {
      q = q.eq('member_id', normalized).limit(1);
    }

    const { data, error } = await q;
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    if (!data || data.length === 0) {
      return NextResponse.json({ ok: true, member: null, cardUrl: null });
    }

    const member = data[0];
    let cardUrl: string | null = null;
    if (member.membership_status === 'approved' && member.card_pdf_path) {
      const { data: signed } = await supabase.storage
        .from(CONFIG.BUCKET_CARDS)
        .createSignedUrl(member.card_pdf_path, 3600);
      cardUrl = signed?.signedUrl || null;
    }

    return NextResponse.json({ ok: true, member, cardUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
