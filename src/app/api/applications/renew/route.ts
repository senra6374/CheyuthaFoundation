import { NextRequest, NextResponse, after } from 'next/server';
import { createServerSupabaseClient, getPublicOrigin } from '@/lib/server/supabase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { resolveMembershipPlan } from '@/lib/config';
import { isMailConfigured, sendRenewalReceivedEmail } from '@/lib/server/mailer';

const SAFE_PATH_REGEX = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/;

export async function POST(request: NextRequest) {
  const rateLimited = await checkRateLimit(request, {
    keyPrefix: 'applications-renew',
    limit: 5,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const rawIdentifier = String(body.identifier || body.memberId || body.applicationId || '')
      .trim()
      .toUpperCase();
    const rawPlan = String(body.plan || '').trim();
    const paymentScreenshotPath = String(body.paymentScreenshotPath || '').trim();

    if (!rawIdentifier) {
      return NextResponse.json(
        { ok: false, error: 'Member ID or Application ID is required.' },
        { status: 400 }
      );
    }

    if (rawPlan !== '1_year' && rawPlan !== '10_year') {
      return NextResponse.json(
        { ok: false, error: 'Please select a valid renewal plan (1 Year ₹250 or 10 Years ₹1,000).' },
        { status: 400 }
      );
    }

    if (
      !paymentScreenshotPath ||
      paymentScreenshotPath.includes('..') ||
      paymentScreenshotPath.startsWith('/') ||
      !SAFE_PATH_REGEX.test(paymentScreenshotPath)
    ) {
      return NextResponse.json(
        { ok: false, error: 'A valid renewal UPI payment screenshot is required.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();
    const lookupCol = rawIdentifier.startsWith('APP') ? 'application_id' : 'member_id';
    const { data: member, error: fetchErr } = await supabase
      .from('members')
      .select('id, application_id, member_id, full_name, email, membership_status, renewal_status')
      .eq(lookupCol, rawIdentifier)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ ok: false, error: fetchErr.message }, { status: 500 });
    }

    if (!member) {
      return NextResponse.json({ ok: false, error: 'Membership record not found.' }, { status: 404 });
    }

    if (member.membership_status !== 'approved' || !member.member_id) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Renewal is only available for approved members with an issued Member ID.',
        },
        { status: 400 }
      );
    }

    const allowedPrefixes = [
      `${member.member_id}-renew-`,
      ...(member.application_id ? [`${member.application_id}-renew-`] : []),
    ];
    if (!allowedPrefixes.some((prefix) => paymentScreenshotPath.startsWith(prefix))) {
      return NextResponse.json(
        { ok: false, error: 'Payment screenshot path does not match this membership record.' },
        { status: 400 }
      );
    }

    if (member.renewal_status === 'pending_review') {
      return NextResponse.json(
        {
          ok: false,
          error: 'A renewal payment for this membership is already under admin review.',
        },
        { status: 409 }
      );
    }

    const planInfo = resolveMembershipPlan(rawPlan);
    const nowIso = new Date().toISOString();

    const { error: updateErr } = await supabase
      .from('members')
      .update({
        renewal_status: 'pending_review',
        renewal_plan_years: planInfo.durationYears,
        renewal_amount: planInfo.amount,
        renewal_payment_path: paymentScreenshotPath,
        renewal_requested_at: nowIso,
        renewal_rejection_reason: null,
        updated_at: nowIso,
      })
      .eq('id', member.id);

    if (updateErr) {
      return NextResponse.json(
        { ok: false, error: `Failed to submit renewal request: ${updateErr.message}` },
        { status: 500 }
      );
    }

    const statusUrl = `${getPublicOrigin(request)}/status?id=${encodeURIComponent(member.member_id)}`;
    if (isMailConfigured() && member.email) {
      after(async () => {
        try {
          await sendRenewalReceivedEmail({
            fullName: member.full_name,
            email: member.email,
            memberId: member.member_id,
            statusUrl,
            paymentAmount: planInfo.amount,
            durationYears: planInfo.durationYears,
          });
        } catch (mailErr) {
          console.error('Renewal confirmation email failed:', mailErr);
        }
      });
    }

    return NextResponse.json({
      ok: true,
      memberId: member.member_id,
      renewalStatus: 'pending_review',
      planYears: planInfo.durationYears,
      amount: planInfo.amount,
      statusUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
