import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  getServerSupabaseConfig,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { generateMembershipCardPdf } from '@/lib/server/pdf-card';
import { sendPaymentApprovedCardEmail } from '@/lib/server/mailer';
import { formatLongDate } from '@/lib/utils/format';

async function generateNextMemberId(): Promise<string> {
  const { url, key } = getServerSupabaseConfig();
  const res = await fetch(`${url}/functions/v1/create-member-id`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(`Member ID generation failed (${res.status})`);
  }
  const json = (await res.json()) as { memberId?: string };
  if (!json.memberId) {
    throw new Error('Invalid response from create-member-id function');
  }
  return json.memberId;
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

    if (member.membership_status === 'approved' && member.card_pdf_path) {
      return NextResponse.json({
        ok: true,
        alreadyApproved: true,
        memberId: member.member_id,
      });
    }

    const body = (await request.json().catch(() => ({}))) as {
      deferPdf?: boolean;
      skipPhotoUrl?: boolean;
    };

    const [memberId, signedSelfieRes] = await Promise.all([
      member.member_id ? Promise.resolve(member.member_id as string) : generateNextMemberId(),
      body.deferPdf && !body.skipPhotoUrl && member.selfie_path
        ? supabase.storage.from('selfie').createSignedUrl(member.selfie_path, 300)
        : Promise.resolve({ data: null }),
    ]);

    const now = new Date();
    const expiry = new Date(now);
    expiry.setFullYear(expiry.getFullYear() + 1);

    if (body.deferPdf) {
      const { error: updateErr } = await supabase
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

      if (updateErr) {
        throw new Error(`Database update failed: ${updateErr.message}`);
      }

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
    const verifyUrl = `${request.nextUrl.origin}/verify?id=${encodeURIComponent(memberId)}`;

    const pdfBuffer = await generateMembershipCardPdf({
      memberId,
      fullName: member.full_name,
      age: member.age ?? '—',
      gender: member.gender || '—',
      issueDate: issueDateStr,
      expiryDate: expiryDateStr,
      verifyUrl,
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

    const { data: signedData } = await supabase.storage
      .from('cards')
      .createSignedUrl(cardPdfPath, 31536000);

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
        cardDownloadUrl: signedData?.signedUrl,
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
