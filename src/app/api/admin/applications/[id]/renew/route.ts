import { NextRequest, NextResponse, after } from 'next/server';
import {
  createServerSupabaseClient,
  getPublicOrigin,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { resolveMembershipPlan } from '@/lib/config';
import { calculateRenewalDates } from '@/lib/renewal';
import { generateMembershipCardPdf } from '@/lib/server/pdf-card';
import {
  isMailConfigured,
  sendMembershipRenewedCardEmail,
  sendRenewalRejectedEmail,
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
    const body = (await request.json().catch(() => ({}))) as {
      action?: 'approve' | 'reject';
      plan?: string;
      rejectionReason?: string;
      deferPdf?: boolean;
      skipPhotoUrl?: boolean;
    };

    const action = body.action === 'reject' ? 'reject' : 'approve';

    const { data: member, error: fetchErr } = await supabase
      .from('members')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !member) {
      return NextResponse.json({ ok: false, error: 'Member not found.' }, { status: 404 });
    }

    if (member.membership_status !== 'approved' || !member.member_id) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Membership renewal is only available for approved members with a Member ID.',
        },
        { status: 400 }
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const origin = getPublicOrigin(request);
    const verifiedBy = admin.user.email || admin.user.id;

    if (action === 'reject') {
      if (member.renewal_status !== 'pending_review') {
        return NextResponse.json(
          { ok: false, error: 'No pending renewal request to reject for this member.' },
          { status: 400 }
        );
      }

      const rejectionReason = String(body.rejectionReason || '').trim();
      if (rejectionReason.length < 3) {
        return NextResponse.json(
          { ok: false, error: 'Please provide a clear rejection reason.' },
          { status: 400 }
        );
      }

      const { error: updateErr } = await supabase
        .from('members')
        .update({
          renewal_status: 'rejected',
          renewal_rejection_reason: rejectionReason,
          verified_by: verifiedBy,
          updated_at: nowIso,
        })
        .eq('id', id);

      if (updateErr) {
        throw new Error(`Database update failed: ${updateErr.message}`);
      }

      const resubmitUrl = `${origin}/status?id=${encodeURIComponent(member.member_id)}`;
      const mailConfigured = isMailConfigured();
      if (mailConfigured && member.email) {
        after(async () => {
          let emailSent = false;
          let emailError: string | null = null;
          try {
            await sendRenewalRejectedEmail({
              fullName: member.full_name,
              email: member.email,
              memberId: member.member_id,
              rejectionReason,
              resubmitUrl,
              paymentAmount: Number(member.renewal_amount) === 1000 ? 1000 : 250,
            });
            emailSent = true;
          } catch (mailErr) {
            emailError = mailErr instanceof Error ? mailErr.message : String(mailErr);
            console.error('Renewal rejection email failed:', emailError);
          }

          await supabase
            .from('members')
            .update({
              email_status: emailSent ? 'sent' : 'failed',
              email_error: emailError,
            })
            .eq('id', id);
        });
      }

      return NextResponse.json({
        ok: true,
        action: 'reject',
        memberId: member.member_id,
        emailSent: mailConfigured && Boolean(member.email),
        emailQueued: mailConfigured && Boolean(member.email),
      });
    }

    if (body.plan && body.plan !== '1_year' && body.plan !== '10_year') {
      return NextResponse.json(
        { ok: false, error: 'Invalid renewal plan specified.' },
        { status: 400 }
      );
    }

    const planInfo = body.plan
      ? resolveMembershipPlan(body.plan)
      : resolveMembershipPlan(member.renewal_plan_years ?? member.membership_duration_years);

    const { issuedAt, expiresAt } = calculateRenewalDates(member, planInfo.durationYears, now);
    const nextRenewalCount = (Number(member.renewal_count) || 0) + 1;

    const renewalDbUpdate = {
      status: 'active',
      membership_status: 'approved',
      payment_status: 'verified',
      membership_duration_years: planInfo.durationYears,
      payment_amount: planInfo.amount,
      issued_at: issuedAt,
      expires_at: expiresAt,
      verified_at: nowIso,
      verified_by: verifiedBy,
      last_renewed_at: nowIso,
      renewal_count: nextRenewalCount,
      renewal_status: 'none',
      renewal_plan_years: null,
      renewal_amount: null,
      renewal_rejection_reason: null,
      renewal_reminder_30d_sent_at: null,
      renewal_reminder_expired_sent_at: null,
      rejection_reason: null,
      rejected_at: null,
      updated_at: nowIso,
    };

    if (body.deferPdf) {
      const { error: updateErr } = await supabase
        .from('members')
        .update(renewalDbUpdate)
        .eq('id', id);

      if (updateErr) {
        throw new Error(`Database update failed: ${updateErr.message}`);
      }

      const signedSelfieRes =
        !body.skipPhotoUrl && member.selfie_path
          ? await supabase.storage.from('selfie').createSignedUrl(member.selfie_path, 300)
          : { data: null };

      return NextResponse.json({
        ok: true,
        action: 'approve',
        memberId: member.member_id,
        issuedAt,
        expiresAt,
        durationYears: planInfo.durationYears,
        paymentAmount: planInfo.amount,
        renewalCount: nextRenewalCount,
        photoUrl: signedSelfieRes.data?.signedUrl || null,
      });
    }

    let photoBytes: Uint8Array | null = null;
    if (member.selfie_path) {
      const { data: photoBlob } = await supabase.storage
        .from('selfie')
        .download(member.selfie_path);
      if (photoBlob) {
        photoBytes = new Uint8Array(await photoBlob.arrayBuffer());
      }
    }

    const issueDateStr = formatLongDate(issuedAt);
    const expiryDateStr = formatLongDate(expiresAt);
    const verifyUrl = `${origin}/verify?id=${encodeURIComponent(member.member_id)}`;
    const statusUrl = `${origin}/status?id=${encodeURIComponent(member.member_id)}`;

    const pdfBuffer = await generateMembershipCardPdf({
      memberId: member.member_id,
      fullName: member.full_name,
      age: member.age ?? '—',
      gender: member.gender || '—',
      issueDate: issueDateStr,
      expiryDate: expiryDateStr,
      verifyUrl,
      durationYears: planInfo.durationYears,
      photoBytes,
    });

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

    const { error: updateErr } = await supabase
      .from('members')
      .update({
        ...renewalDbUpdate,
        card_pdf_path: cardPdfPath,
      })
      .eq('id', id);

    if (updateErr) {
      throw new Error(`Database update failed: ${updateErr.message}`);
    }

    let emailSent = false;
    let emailError: string | null = null;
    try {
      await sendMembershipRenewedCardEmail({
        fullName: member.full_name,
        email: member.email,
        memberId: member.member_id,
        applicationId: member.application_id || member.member_id,
        issueDate: issueDateStr,
        expiryDate: expiryDateStr,
        pdfBuffer,
        statusUrl,
        paymentAmount: planInfo.amount,
        durationYears: planInfo.durationYears,
      });
      emailSent = true;
    } catch (mailErr) {
      emailError = mailErr instanceof Error ? mailErr.message : String(mailErr);
      console.error('Renewal approval email failed:', emailError);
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
      action: 'approve',
      memberId: member.member_id,
      cardPdfPath,
      issuedAt,
      expiresAt,
      durationYears: planInfo.durationYears,
      paymentAmount: planInfo.amount,
      renewalCount: nextRenewalCount,
      emailSent,
      emailError,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
