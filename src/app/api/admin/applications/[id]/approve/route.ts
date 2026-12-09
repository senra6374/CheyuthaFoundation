import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  getPublicOrigin,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { generateMembershipCardPdf } from '@/lib/server/pdf-card';
import { sendPaymentApprovedCardEmail } from '@/lib/server/mailer';
import { formatLongDate } from '@/lib/utils/format';

async function generateNextMemberId(
  supabase: ReturnType<typeof createServerSupabaseClient>
): Promise<string> {
  const yearPrefix = String(new Date().getFullYear()).slice(-2);
  const prefix = `CF${yearPrefix}`;

  const { data, error } = await supabase
    .from('members')
    .select('member_id')
    .like('member_id', `${prefix}%`)
    .order('member_id', { ascending: false })
    .limit(1);

  if (error) {
    throw new Error(`Member ID generation failed: ${error.message}`);
  }

  let nextNum = 1;
  if (data && data.length > 0 && data[0].member_id) {
    const lastSeq = parseInt(String(data[0].member_id).slice(4), 10);
    if (!isNaN(lastSeq)) nextNum = lastSeq + 1;
  }

  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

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
    const [{ data: member, error: fetchErr }, generatedId, body] = await Promise.all([
      supabase.from('members').select('*').eq('id', id).maybeSingle(),
      generateNextMemberId(supabase),
      request.json().catch(() => ({})) as Promise<{
        deferPdf?: boolean;
        skipPhotoUrl?: boolean;
      }>,
    ]);

    if (fetchErr || !member) {
      return NextResponse.json({ ok: false, error: 'Application not found' }, { status: 404 });
    }

    if (member.membership_status === 'approved' && member.card_pdf_path) {
      return NextResponse.json({
        ok: true,
        alreadyApproved: true,
        memberId: member.member_id,
      });
    }

    let memberId: string = member.member_id || generatedId;
    const durationYears = Number(member.membership_duration_years) === 10 ? 10 : 1;
    const paymentAmount = Number(member.payment_amount) === 1000 ? 1000 : 250;
    const now = new Date();
    const expiry = new Date(now);
    expiry.setFullYear(expiry.getFullYear() + durationYears);

    if (body.deferPdf) {
      let updateErr: { code?: string; message: string } | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0 && !member.member_id) {
          memberId = await generateNextMemberId(supabase);
        }
        const res = await supabase
          .from('members')
          .update({
            member_id: memberId,
            payment_status: 'verified',
            membership_status: 'approved',
            status: 'active',
            verified_at: member.verified_at || now.toISOString(),
            approved_at: now.toISOString(),
            issued_at: now.toISOString(),
            expires_at: expiry.toISOString(),
            verified_by: admin.user.email || admin.user.id,
            rejection_reason: null,
            rejected_at: null,
            updated_at: now.toISOString(),
          })
          .eq('id', id);
        updateErr = res.error;
        if (!updateErr || updateErr.code !== '23505' || member.member_id) break;
      }

      if (updateErr) {
        throw new Error(`Database update failed: ${updateErr.message}`);
      }

      const signedSelfieRes =
        !body.skipPhotoUrl && member.selfie_path
          ? await supabase.storage.from('selfie').createSignedUrl(member.selfie_path, 300)
          : { data: null };

      return NextResponse.json({
        ok: true,
        memberId,
        issuedAt: now.toISOString(),
        expiresAt: expiry.toISOString(),
        photoUrl: signedSelfieRes.data?.signedUrl || null,
      });
    }

    // Fetch member passport photo only for synchronous server-side PDF fallback
    let photoBytes: Uint8Array | null = null;
    if (member.selfie_path) {
      const { data: photoBlob } = await supabase.storage
        .from('selfie')
        .download(member.selfie_path);
      if (photoBlob) {
        photoBytes = new Uint8Array(await photoBlob.arrayBuffer());
      }
    }

    const issueDateStr = formatLongDate(now.toISOString());
    const expiryDateStr = formatLongDate(expiry.toISOString());
    const verifyUrl = `${getPublicOrigin(request)}/verify?id=${encodeURIComponent(memberId)}`;

    const pdfBuffer = await generateMembershipCardPdf({
      memberId,
      fullName: member.full_name,
      age: member.age ?? '—',
      gender: member.gender || '—',
      issueDate: issueDateStr,
      expiryDate: expiryDateStr,
      verifyUrl,
      durationYears,
      photoBytes,
    });

    const cardPdfPath = `${memberId}/card.pdf`;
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

    const nowIso = now.toISOString();
    const expiryIso = expiry.toISOString();

    const { error: updateErr } = await supabase
      .from('members')
      .update({
        member_id: memberId,
        card_pdf_path: cardPdfPath,
        payment_status: 'verified',
        membership_status: 'approved',
        status: 'active',
        rejection_reason: null,
        verified_at: nowIso,
        approved_at: nowIso,
        issued_at: nowIso,
        expires_at: expiryIso,
        verified_by: admin.user.email || admin.user.id,
        updated_at: nowIso,
      })
      .eq('id', id);

    if (updateErr) {
      throw new Error(`Database update failed: ${updateErr.message}`);
    }

    const statusUrl = `${getPublicOrigin(request)}/status?id=${encodeURIComponent(
      member.application_id || memberId
    )}`;

    let emailSent = false;
    let emailError: string | null = null;
    try {
      await sendPaymentApprovedCardEmail({
        fullName: member.full_name,
        email: member.email,
        memberId,
        applicationId: member.application_id || memberId,
        issueDate: issueDateStr,
        expiryDate: expiryDateStr,
        pdfBuffer,
        statusUrl,
        paymentAmount,
        durationYears,
      });
      emailSent = true;
    } catch (mailErr) {
      emailError = mailErr instanceof Error ? mailErr.message : String(mailErr);
      console.error('Approval email failed:', emailError);
    }

    await supabase
      .from('members')
      .update({
        email_status: emailSent ? 'sent' : 'failed',
        email_error: emailError,
      })
      .eq('id', id);

    return NextResponse.json({
      ok: true,
      memberId,
      cardPdfPath,
      emailSent,
      emailError,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
