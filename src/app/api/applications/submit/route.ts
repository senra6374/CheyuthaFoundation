import { NextRequest, NextResponse, after } from 'next/server';
import { createServerSupabaseClient } from '@/lib/server/supabase-admin';
import { sendApplicationReceivedEmail } from '@/lib/server/mailer';

const MOBILE_REGEX = /^[6-9]\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    const applicationId = String(body.applicationId || '').trim();
    const fullName = String(body.fullName || '').trim();
    const gender = String(body.gender || '').trim();
    const age = Number(body.age);
    const relation = String(body.relation || '').trim();
    const mobile = String(body.mobile || '').trim();
    const email = String(body.email || '').trim();
    const address = String(body.address || '').trim();
    const anyQuery = String(body.anyQuery || '').trim() || null;
    const aadharPath = body.aadharPath ? String(body.aadharPath).trim() : null;
    const selfiePath = String(body.selfiePath || '').trim();
    const paymentScreenshotPath = String(body.paymentScreenshotPath || '').trim();
    const paymentConfirmed = Boolean(body.paymentConfirmed);
    const consent = Boolean(body.consent);

    if (
      !applicationId ||
      fullName.length < 3 ||
      !gender ||
      !Number.isInteger(age) ||
      age < 1 ||
      age > 120 ||
      !relation ||
      !MOBILE_REGEX.test(mobile) ||
      !EMAIL_REGEX.test(email) ||
      address.length < 10 ||
      !selfiePath ||
      !paymentScreenshotPath ||
      !paymentConfirmed ||
      !consent
    ) {
      return NextResponse.json(
        { ok: false, error: 'Invalid or incomplete application submission.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();

    // Prevent duplicate submission with the same applicationId
    const { data: existing } = await supabase
      .from('members')
      .select('id, application_id, email_status')
      .eq('application_id', applicationId)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({
        ok: true,
        duplicate: true,
        applicationId,
        emailSent: existing.email_status === 'sent',
      });
    }

    const { error: insertErr } = await supabase.from('members').insert([
      {
        application_id: applicationId,
        member_id: null,
        full_name: fullName,
        gender,
        age,
        relation,
        mobile_number: mobile,
        email,
        address,
        any_query: anyQuery,
        aadhar_path: aadharPath,
        selfie_path: selfiePath,
        payment_screenshot_path: paymentScreenshotPath,
        card_pdf_path: null,
        payment_amount: 250,
        membership_duration_years: 1,
        payment_status: 'under_review',
        membership_status: 'pending_approval',
        status: 'inactive',
        email_status: 'pending',
      },
    ]);

    if (insertErr) {
      return NextResponse.json(
        { ok: false, error: `Database insert failed: ${insertErr.message}` },
        { status: 500 }
      );
    }

    const origin = request.nextUrl.origin;
    const statusUrl = `${origin}/status?id=${encodeURIComponent(applicationId)}`;

    const mailConfigured = Boolean(
      (process.env.GMAIL_USER || '').trim() &&
        (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '')
    );

    if (mailConfigured) {
      after(async () => {
        let emailSent = false;
        let emailError: string | null = null;
        try {
          await sendApplicationReceivedEmail({
            fullName,
            email,
            applicationId,
            statusUrl,
          });
          emailSent = true;
        } catch (mailErr) {
          emailError = mailErr instanceof Error ? mailErr.message : String(mailErr);
          console.error('Application confirmation email failed:', emailError);
        }

        await supabase
          .from('members')
          .update({
            email_status: emailSent ? 'sent' : 'failed',
            email_error: emailError,
          })
          .eq('application_id', applicationId);
      });
    } else {
      await supabase
        .from('members')
        .update({
          email_status: 'failed',
          email_error: 'Server mail configuration missing (GMAIL_USER or GMAIL_APP_PASSWORD)',
        })
        .eq('application_id', applicationId);
    }

    return NextResponse.json({
      ok: true,
      applicationId,
      emailSent: mailConfigured,
      emailQueued: mailConfigured,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
