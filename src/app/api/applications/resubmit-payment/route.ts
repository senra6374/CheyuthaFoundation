import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/server/supabase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';

export async function POST(request: NextRequest) {
  const rateLimited = await checkRateLimit(request, {
    keyPrefix: 'applications-resubmit',
    limit: 5,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const applicationId = String(body.applicationId || '').trim();
    const paymentScreenshotPath = String(body.paymentScreenshotPath || '').trim();

    if (
      !applicationId ||
      !paymentScreenshotPath ||
      paymentScreenshotPath.includes('..') ||
      paymentScreenshotPath.startsWith('/') ||
      !paymentScreenshotPath.startsWith(applicationId)
    ) {
      return NextResponse.json(
        { ok: false, error: 'Valid Application ID and payment screenshot path are required.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();
    const { data: updatedRows, error: updateErr } = await supabase
      .from('members')
      .update({
        payment_screenshot_path: paymentScreenshotPath,
        payment_status: 'under_review',
        membership_status: 'pending_approval',
        rejection_reason: null,
        rejected_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('application_id', applicationId)
      .eq('payment_status', 'rejected')
      .select('id');

    if (updateErr) {
      return NextResponse.json(
        { ok: false, error: `Failed to update payment screenshot: ${updateErr.message}` },
        { status: 500 }
      );
    }

    if (!updatedRows || updatedRows.length === 0) {
      const { data: existing } = await supabase
        .from('members')
        .select('id')
        .eq('application_id', applicationId)
        .maybeSingle();

      if (!existing) {
        return NextResponse.json(
          { ok: false, error: 'Application not found.' },
          { status: 404 }
        );
      }

      return NextResponse.json(
        { ok: false, error: 'Payment resubmission is only allowed for rejected payments.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
