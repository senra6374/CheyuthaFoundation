import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { buildWeeklyReportWorkbook } from '@/lib/server/excel-report';
import type { Member } from '@/types/member';

const VALID_RANGES = new Set(['7d', 'week', '30d', 'all']);
const VALID_PAYMENT_STATUSES = new Set(['under_review', 'verified', 'rejected']);
const VALID_MEMBERSHIP_STATUSES = new Set(['pending_approval', 'approved', 'rejected']);

function getIstMidnightDaysAgo(now: Date, daysAgo: number): Date {
  const istNowStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD
  const istMidnight = new Date(`${istNowStr}T00:00:00+05:30`);
  istMidnight.setUTCDate(istMidnight.getUTCDate() - daysAgo);
  return istMidnight;
}

function resolveDateRange(range: string, now: Date): { startDate: Date | null; label: string } {
  if (range === 'all') {
    return { startDate: null, label: 'All Applications' };
  }
  if (range === '30d') {
    return {
      startDate: getIstMidnightDaysAgo(now, 29),
      label: 'Last 30 Days',
    };
  }
  if (range === 'week') {
    const istDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const istMidnight = new Date(`${istDateStr}T00:00:00+05:30`);
    const istWeekday = new Date(istMidnight.getTime() + 5.5 * 60 * 60 * 1000).getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = istWeekday === 0 ? 6 : istWeekday - 1;
    istMidnight.setUTCDate(istMidnight.getUTCDate() - diffToMon);
    return { startDate: istMidnight, label: 'This Week (Mon–Today)' };
  }
  return {
    startDate: getIstMidnightDaysAgo(now, 6),
    label: 'Last 7 Days (Weekly)',
  };
}

export async function GET(request: NextRequest) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const range = (request.nextUrl.searchParams.get('range') || '7d').trim();
    const paymentStatus = (request.nextUrl.searchParams.get('paymentStatus') || '').trim();
    const membershipStatus = (request.nextUrl.searchParams.get('membershipStatus') || '').trim();

    if (!VALID_RANGES.has(range)) {
      return NextResponse.json({ ok: false, error: 'Invalid report range.' }, { status: 400 });
    }
    if (paymentStatus && !VALID_PAYMENT_STATUSES.has(paymentStatus)) {
      return NextResponse.json({ ok: false, error: 'Invalid paymentStatus filter.' }, { status: 400 });
    }
    if (membershipStatus && !VALID_MEMBERSHIP_STATUSES.has(membershipStatus)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid membershipStatus filter.' },
        { status: 400 }
      );
    }

    const now = new Date();
    const { startDate, label } = resolveDateRange(range, now);

    const supabase = createServerSupabaseClient(admin.token);
    let q = supabase
      .from('members')
      .select(
        'id, application_id, member_id, full_name, gender, age, relation, mobile_number, email, address, any_query, hospital_name, doctor_name, payment_amount, membership_duration_years, payment_status, membership_status, status, rejection_reason, verified_by, created_at, verified_at, approved_at, rejected_at, issued_at, expires_at'
      )
      .order('created_at', { ascending: false });

    if (startDate) {
      q = q.gte('created_at', startDate.toISOString());
    }
    if (paymentStatus) {
      q = q.eq('payment_status', paymentStatus);
    }
    if (membershipStatus) {
      q = q.eq('membership_status', membershipStatus);
    }

    const { data, error } = await q;
    if (error) {
      return NextResponse.json(
        { ok: false, error: `Failed to fetch report data: ${error.message}` },
        { status: 500 }
      );
    }

    const workbookBuffer = await buildWeeklyReportWorkbook((data || []) as Member[], {
      rangeLabel: label,
      startDate,
      endDate: now,
      paymentStatus: paymentStatus || undefined,
      membershipStatus: membershipStatus || undefined,
    });

    const dateStamp = now.toISOString().slice(0, 10);
    const filename = `cheyutha-weekly-report-${dateStamp}.xlsx`;

    return new NextResponse(new Uint8Array(workbookBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(workbookBuffer.byteLength),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
