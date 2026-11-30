import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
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
  const supabase = createServerSupabaseClient();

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
    const statusUrl = `${request.nextUrl.origin}/status?id=${encodeURIComponent(applicationId)}`;

    if (member.membership_status === 'approved' && member.card_pdf_path) {
      const { data: pdfBlob, error: dlErr } = await supabase.storage
        .from('cards')
        .download(member.card_pdf_path);
      if (dlErr || !pdfBlob) {
        throw new Error('Could not download existing card PDF from storage');
      }
      const pdfBuffer = Buffer.from(await pdfBlob.arrayBuffer());
      const { data: signedData } = await supabase.storage
        .from('cards')
        .createSignedUrl(member.card_pdf_path, 31536000);

      await sendPaymentApprovedCardEmail({
        fullName: member.full_name,
        email: member.email,
        memberId: member.member_id,
        applicationId,
        issueDate: formatLongDate(member.issued_at || member.created_at),
        expiryDate: formatLongDate(member.expires_at),
        pdfBuffer,
        cardDownloadUrl: signedData?.signedUrl,
      });
    } else if (member.payment_status === 'rejected') {
      await sendPaymentRejectedEmail({
        fullName: member.full_name,
        email: member.email,
        applicationId,
        rejectionReason: member.rejection_reason || 'Payment verification failed.',
        resubmitUrl: statusUrl,
      });
    } else {
      await sendApplicationReceivedEmail({
        fullName: member.full_name,
        email: member.email,
        applicationId,
        statusUrl,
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
