import { NextRequest, NextResponse, after } from 'next/server';
import {
  createServerSupabaseClient,
  getPublicOrigin,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { sendPaymentRejectedEmail } from '@/lib/server/mailer';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const rejectionReason = String(body.rejectionReason || '').trim();

  if (!rejectionReason || rejectionReason.length < 3) {
    return NextResponse.json(
      { ok: false, error: 'Please provide a clear rejection reason.' },
      { status: 400 }
    );
  }

  const supabase = createServerSupabaseClient(admin.token);

  try {
    const { data: member, error: fetchErr } = await supabase
      .from('members')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !member) {
      return NextResponse.json({ ok: false, error: 'Application not found' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await supabase
      .from('members')
      .update({
        payment_status: 'rejected',
        membership_status: 'rejected',
        status: 'inactive',
        rejection_reason: rejectionReason,
        rejected_at: nowIso,
        verified_by: admin.user.email || admin.user.id,
        updated_at: nowIso,
      })
      .eq('id', id);

    if (updateErr) {
      throw new Error(`Database update failed: ${updateErr.message}`);
    }

    const applicationId = member.application_id || member.member_id || id;
    const resubmitUrl = `${getPublicOrigin(request)}/status?id=${encodeURIComponent(applicationId)}`;

    const mailConfigured = Boolean(
      (process.env.GMAIL_USER || '').trim() &&
        (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '')
    );

    if (mailConfigured && member.email) {
      after(async () => {
        let emailSent = false;
        let emailError: string | null = null;
        try {
          await sendPaymentRejectedEmail({
            fullName: member.full_name,
            email: member.email,
            applicationId,
            rejectionReason,
            resubmitUrl,
          });
          emailSent = true;
        } catch (mailErr) {
          emailError = mailErr instanceof Error ? mailErr.message : String(mailErr);
          console.error('Rejection email failed:', emailError);
        }

        await supabase
          .from('members')
          .update({
            email_status: emailSent ? 'sent' : 'failed',
            email_error: emailError,
          })
          .eq('id', id);
      });
    } else {
      await supabase
        .from('members')
        .update({
          email_status: 'failed',
          email_error: 'Mail configuration or member email missing',
        })
        .eq('id', id);
    }

    return NextResponse.json({
      ok: true,
      emailSent: mailConfigured && Boolean(member.email),
      emailQueued: mailConfigured && Boolean(member.email),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
