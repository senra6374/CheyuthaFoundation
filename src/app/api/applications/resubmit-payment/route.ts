import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/server/supabase-admin';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const applicationId = String(body.applicationId || '').trim();
    const paymentScreenshotPath = String(body.paymentScreenshotPath || '').trim();

    if (!applicationId || !paymentScreenshotPath) {
      return NextResponse.json(
        { ok: false, error: 'Application ID and payment screenshot path are required.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();
    const { data: existing, error: fetchErr } = await supabase
      .from('members')
      .select('id, payment_status')
      .eq('application_id', applicationId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { ok: false, error: 'Application not found.' },
        { status: 404 }
      );
    }

    if (existing.payment_status !== 'rejected') {
      return NextResponse.json(
        { ok: false, error: 'Payment resubmission is only allowed for rejected payments.' },
        { status: 400 }
      );
    }

    const { error: updateErr } = await supabase
      .from('members')
      .update({
        payment_screenshot_path: paymentScreenshotPath,
        payment_status: 'under_review',
        membership_status: 'pending_approval',
        rejection_reason: null,
        rejected_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id);

    if (updateErr) {
      return NextResponse.json(
        { ok: false, error: `Failed to update payment screenshot: ${updateErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
