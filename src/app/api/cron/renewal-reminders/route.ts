import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  getPublicOrigin,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { sendBatchRenewalReminders } from '@/lib/server/renewal-reminders';

function matchesCronSecret(request: NextRequest): boolean {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!cronSecret) return false;
  const auth = request.headers.get('authorization') || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return false;
  const provided = auth.slice(7).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(cronSecret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleReminderBatch(request: NextRequest) {
  const isCron = matchesCronSecret(request);
  const admin = isCron ? null : await verifyAdminRequest(request);
  if (!isCron && !admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body =
      request.method === 'POST'
        ? ((await request.json().catch(() => ({}))) as { daysBefore?: number; dryRun?: boolean })
        : {};
    const daysParam = request.nextUrl.searchParams.get('daysBefore');
    const dryParam = request.nextUrl.searchParams.get('dryRun');

    const daysBefore = body.daysBefore ?? (daysParam ? Number(daysParam) : 30);
    const dryRun = body.dryRun ?? dryParam === 'true';

    const supabase = createServerSupabaseClient(admin?.token);
    const origin = getPublicOrigin(request);

    const summary = await sendBatchRenewalReminders({
      supabase,
      origin,
      daysBefore: Number.isFinite(daysBefore) ? daysBefore : 30,
      dryRun: Boolean(dryRun),
    });

    return NextResponse.json({
      ok: true,
      ...summary,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handleReminderBatch(request);
}

export async function POST(request: NextRequest) {
  return handleReminderBatch(request);
}
