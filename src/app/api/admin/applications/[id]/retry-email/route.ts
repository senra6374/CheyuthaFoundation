import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  getPublicOrigin,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import {
  sendApplicationReceivedEmail,
  sendPaymentApprovedCardEmail,
  sendPaymentRejectedEmail,
} from '@/lib/server/mailer';
import { formatLongDate } from '@/lib/utils/format';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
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

    const applicationId = member.application_id || member.member_id || id;
    const statusUrl = `${getPublicOrigin(request)}/status?id=${encodeURIComponent(applicationId)}`;

    const durationYears = Number(member.membership_duration_years) === 10 ? 10 : 1;
    const paymentAmount = Number(member.payment_amount) === 1000 ? 1000 : 250;

    if (member.membership_status === 'approved' && member.card_pdf_path) {
      const { data: pdfBlob, error: dlErr } = await supabase.storage
        .from('cards')
        .download(member.card_pdf_path);
      if (dlErr || !pdfBlob) {
        throw new Error('Could not download existing card PDF from storage');
      }
      const pdfBuffer = Buffer.from(await pdfBlob.arrayBuffer());

      const issueIso = member.issued_at || member.created_at;
      let expiryIso = member.expires_at;
      if (!expiryIso && issueIso) {
        const d = new Date(issueIso);
        d.setFullYear(d.getFullYear() + durationYears);
        expiryIso = d.toISOString();
      }

      await sendPaymentApprovedCardEmail({
        fullName: member.full_name,
        email: member.email,
        memberId: member.member_id,
        applicationId,
        issueDate: formatLongDate(issueIso),
        expiryDate: formatLongDate(expiryIso),
        pdfBuffer,
        statusUrl,
        paymentAmount,
        durationYears,
      });
    } else if (member.payment_status === 'rejected') {
      await sendPaymentRejectedEmail({
        fullName: member.full_name,
        email: member.email,
        applicationId,
        rejectionReason: member.rejection_reason || 'Payment verification failed.',
        resubmitUrl: statusUrl,
        paymentAmount,
      });
    } else {
      await sendApplicationReceivedEmail({
        fullName: member.full_name,
        email: member.email,
        applicationId,
        statusUrl,
        paymentAmount,
        durationYears,
      });
    }

    await supabase
      .from('members')
      .update({ email_status: 'sent', email_error: null })
      .eq('id', id);

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase
      .from('members')
      .update({ email_status: 'failed', email_error: message })
      .eq('id', id);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
