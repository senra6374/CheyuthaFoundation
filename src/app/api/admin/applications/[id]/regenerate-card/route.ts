import { NextRequest, NextResponse, after } from 'next/server';
import {
  createServerSupabaseClient,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { generateMembershipCardPdf } from '@/lib/server/pdf-card';
import { sendPaymentApprovedCardEmail } from '@/lib/server/mailer';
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
      return NextResponse.json({ ok: false, error: 'Member not found' }, { status: 404 });
    }

    if (member.membership_status !== 'approved' || !member.member_id) {
      return NextResponse.json(
        { ok: false, error: 'Card can only be regenerated for approved members.' },
        { status: 400 }
      );
    }

    const contentTypeHeader = request.headers.get('content-type') || '';
    const isMultipart = contentTypeHeader.includes('multipart/form-data');

    let pdfBase64: string | undefined;
    let pdfFileBlob: Blob | null = null;
    let sendEmail = false;
    let asyncEmail = false;

    if (isMultipart) {
      const fd = await request.formData();
      const file = fd.get('pdfFile');
      pdfFileBlob = file instanceof Blob && file.size > 0 ? file : null;
      sendEmail = fd.get('sendEmail') === 'true';
      asyncEmail = fd.get('asyncEmail') === 'true';
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        pdfBase64?: string;
        sendEmail?: boolean;
        asyncEmail?: boolean;
      };
      pdfBase64 = body.pdfBase64;
      sendEmail = Boolean(body.sendEmail);
      asyncEmail = Boolean(body.asyncEmail);
    }

    const issueIso = member.issued_at || member.created_at;
    let expiryIso = member.expires_at;
    if (!expiryIso) {
      const d = new Date(issueIso);
      d.setFullYear(d.getFullYear() + 1);
      expiryIso = d.toISOString();
    }

    const issueDateStr = formatLongDate(issueIso);
    const expiryDateStr = formatLongDate(expiryIso);
    const verifyUrl = `${request.nextUrl.origin}/verify?id=${encodeURIComponent(member.member_id)}`;

    let pdfBuffer: Uint8Array | Buffer;
    if (pdfFileBlob) {
      pdfBuffer = Buffer.from(await pdfFileBlob.arrayBuffer());
    } else if (pdfBase64 && typeof pdfBase64 === 'string') {
      pdfBuffer = Buffer.from(pdfBase64, 'base64');
    } else {
      let photoBytes: Uint8Array | null = null;
      if (member.selfie_path) {
        const { data: photoBlob } = await supabase.storage
          .from('selfie')
          .download(member.selfie_path);
        if (photoBlob) {
          photoBytes = new Uint8Array(await photoBlob.arrayBuffer());
        }
      }
      pdfBuffer = await generateMembershipCardPdf({
        memberId: member.member_id,
        fullName: member.full_name,
        age: member.age ?? '—',
        gender: member.gender || '—',
        issueDate: issueDateStr,
        expiryDate: expiryDateStr,
        verifyUrl,
        photoBytes,
      });
    }

    const cardPdfPath = `${member.member_id}/card.pdf`;
    const { error: uploadErr } = await supabase.storage
      .from('cards')
      .upload(cardPdfPath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
        cacheControl: '3600',
      });

    if (uploadErr) {
      throw new Error(`Card PDF upload failed: ${uploadErr.message}`);
    }

    const [, { data: signed }] = await Promise.all([
      supabase
        .from('members')
        .update({
          card_pdf_path: cardPdfPath,
          issued_at: issueIso,
          expires_at: expiryIso,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id),
      supabase.storage.from('cards').createSignedUrl(cardPdfPath, 300),
    ]);

    let emailSent = false;
    let emailError: string | null = null;
    let emailQueued = false;

    if (sendEmail && member.email) {
      const mailConfigured = Boolean(
        (process.env.GMAIL_USER || '').trim() &&
          (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '')
      );

      if (asyncEmail && mailConfigured) {
        emailQueued = true;
        emailSent = true;
        const emailPdfBuffer = Buffer.from(pdfBuffer);
        const signedDownloadUrl = signed?.signedUrl || undefined;
        after(async () => {
          const errMsg = await sendPaymentApprovedCardEmail({
            email: member.email,
            fullName: member.full_name,
            memberId: member.member_id,
            applicationId: member.application_id,
            issueDate: issueDateStr,
            expiryDate: expiryDateStr,
            pdfBuffer: emailPdfBuffer,
            cardDownloadUrl: signedDownloadUrl,
          });
          const sent = !errMsg;
          await supabase
            .from('members')
            .update({
              email_sent: sent,
              email_sent_at: sent ? new Date().toISOString() : null,
              email_error: errMsg,
            })
            .eq('id', id);
        });
      } else {
        emailError = await sendPaymentApprovedCardEmail({
          email: member.email,
          fullName: member.full_name,
          memberId: member.member_id,
          applicationId: member.application_id,
          issueDate: issueDateStr,
          expiryDate: expiryDateStr,
          pdfBuffer: Buffer.from(pdfBuffer),
          cardDownloadUrl: signed?.signedUrl || undefined,
        });
        emailSent = !emailError;

        await supabase
          .from('members')
          .update({
            email_sent: emailSent,
            email_sent_at: emailSent ? new Date().toISOString() : null,
            email_error: emailError,
          })
          .eq('id', id);
      }
    }

    return NextResponse.json({
      ok: true,
      cardPdfPath,
      signedUrl: signed?.signedUrl || null,
      emailSent,
      emailQueued,
      emailError,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
