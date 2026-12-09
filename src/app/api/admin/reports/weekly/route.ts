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

function resolveDateRange(range: string, now: Date): { startDate: Date | null; label: string } {
  if (range === 'all') {
    return { startDate: null, label: 'All Applications' };
  }
  if (range === '30d') {
    return {
      startDate: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
      label: 'Last 30 Days',
    };
  }
  if (range === 'week') {
    // Start of current week (Monday 00:00:00 UTC/local IST boundary)
    const start = new Date(now);
    const day = start.getDay(); // 0=Sun .. 6=Sat
    const diffToMon = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - diffToMon);
    start.setHours(0, 0, 0, 0);
    return { startDate: start, label: 'This Week (Mon–Today)' };
  }
  return {
    startDate: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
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
    let q = supabase.from('members').select('*').order('created_at', { ascending: false });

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
