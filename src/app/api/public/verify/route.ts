import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/server/supabase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';

export async function GET(request: NextRequest) {
  const rawId = (request.nextUrl.searchParams.get('id') || '').trim().toUpperCase();

  if (!rawId) {
    return NextResponse.json({ ok: false, error: 'Please enter a Member ID.' }, { status: 400 });
  }

  if (!/^CF\d{6,}$/.test(rawId)) {
    return NextResponse.json(
      { ok: false, error: 'Invalid format. Member IDs look like CF260000.' },
      { status: 400 }
    );
  }

  const rateLimited = await checkRateLimit(request, {
    keyPrefix: 'public-verify',
    limit: 30,
    windowMs: 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from('members')
      .select('full_name, member_id, status, membership_status, membership_duration_years, created_at, issued_at, expires_at')
      .eq('member_id', rawId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ ok: true, member: null });
    }

    const issueDate = data.issued_at || data.created_at;
    let expiryDate = data.expires_at;
    if (!expiryDate && issueDate) {
      const years = Number(data.membership_duration_years) === 10 ? 10 : 1;
      const d = new Date(issueDate);
      d.setFullYear(d.getFullYear() + years);
      expiryDate = d.toISOString();
    }

    let cardStatus: 'Active' | 'Expired' | 'Revoked' = 'Active';
    if (data.status !== 'active' || data.membership_status === 'rejected') {
      cardStatus = 'Revoked';
    } else if (expiryDate && new Date(expiryDate).getTime() < Date.now()) {
      cardStatus = 'Expired';
    }

    // Only expose non-sensitive public verification fields
    return NextResponse.json({
      ok: true,
      member: {
        full_name: data.full_name,
        member_id: data.member_id,
        issue_date: issueDate,
        expiry_date: expiryDate,
        card_status: cardStatus,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
