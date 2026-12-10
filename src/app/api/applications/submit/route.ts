import { NextRequest, NextResponse, after } from 'next/server';
import {
  createServerSupabaseClient,
  createServiceRoleSupabaseClient,
  getPublicOrigin,
  isSupabaseNetworkError,
  ServerConfigError,
} from '@/lib/server/supabase-admin';
import { sendApplicationReceivedEmail, isMailConfigured } from '@/lib/server/mailer';
import {
  logOtpSecurityEvent,
  normalizeEmail,
  parseAndVerifyVerificationToken,
} from '@/lib/server/email-otp';
import { getClientIp, checkRateLimit } from '@/lib/server/rate-limit';
import { CONFIG, resolveMembershipPlan } from '@/lib/config';

const MOBILE_REGEX = /^[6-9]\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APP_ID_REGEX = /^[A-Za-z0-9_-]{4,32}$/;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const rateLimited = await checkRateLimit(request, {
    keyPrefix: 'applications-submit',
    limit: 5,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const contentTypeHeader = request.headers.get('content-type') || '';
    const isMultipart = contentTypeHeader.includes('multipart/form-data');

    let applicationId = '';
    let fullName = '';
    let gender = '';
    let age = NaN;
    let relation = '';
    let mobile = '';
    let email = '';
    let address = '';
    let anyQuery: string | null = null;
    let hospitalName: string | null = null;
    let doctorName: string | null = null;
    let membershipPlanInput: string | number | null = null;
    let aadharPath: string | null = null;
    let selfiePath = '';
    let paymentScreenshotPath = '';
    let paymentConfirmed = false;
    let consent = false;
    let emailVerifiedToken = '';

    let selfieFile: Blob | null = null;
    let aadharFile: Blob | null = null;
    let paymentFile: Blob | null = null;
    let paymentExt = 'jpg';

    if (isMultipart) {
      const fd = await request.formData();
      applicationId = String(fd.get('applicationId') || '').trim();
      fullName = String(fd.get('fullName') || '').trim();
      gender = String(fd.get('gender') || '').trim();
      age = Number(fd.get('age'));
      relation = String(fd.get('relation') || '').trim();
      mobile = String(fd.get('mobile') || '').trim();
      email = String(fd.get('email') || '').trim();
      address = String(fd.get('address') || '').trim();
      anyQuery = String(fd.get('anyQuery') || '').trim().slice(0, 500) || null;
      hospitalName = String(fd.get('hospitalName') || '').trim().slice(0, 150) || null;
      doctorName = String(fd.get('doctorName') || '').trim().slice(0, 150) || null;
      membershipPlanInput = String(fd.get('membershipPlan') || fd.get('durationYears') || '1_year').trim();
      paymentConfirmed = fd.get('paymentConfirmed') === 'true';
      consent = fd.get('consent') === 'true';
      emailVerifiedToken = String(
        fd.get('verificationToken') || fd.get('emailVerifiedToken') || ''
      ).trim();
      paymentExt = String(fd.get('paymentExt') || 'jpg')
        .trim()
        .replace(/[^a-z0-9]/gi, '') || 'jpg';

      const s = fd.get('selfieFile');
      const a = fd.get('aadharFile');
      const p = fd.get('paymentFile');
      selfieFile = s instanceof Blob && s.size > 0 ? s : null;
      aadharFile = a instanceof Blob && a.size > 0 ? a : null;
      paymentFile = p instanceof Blob && p.size > 0 ? p : null;

      selfiePath = selfieFile ? `${applicationId}/selfie.jpg` : '';
      aadharPath = aadharFile ? `${applicationId}/aadhar.jpg` : null;
      paymentScreenshotPath = paymentFile ? `${applicationId}/payment.${paymentExt}` : '';
    } else {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      applicationId = String(body.applicationId || '').trim();
      fullName = String(body.fullName || '').trim();
      gender = String(body.gender || '').trim();
      age = Number(body.age);
      relation = String(body.relation || '').trim();
      mobile = String(body.mobile || '').trim();
      email = String(body.email || '').trim();
      address = String(body.address || '').trim();
      anyQuery = String(body.anyQuery || '').trim().slice(0, 500) || null;
      hospitalName = String(body.hospitalName || '').trim().slice(0, 150) || null;
      doctorName = String(body.doctorName || '').trim().slice(0, 150) || null;
      membershipPlanInput =
        (body.membershipPlan as string | undefined) ||
        (body.durationYears as string | number | undefined) ||
        '1_year';
      aadharPath = body.aadharPath ? String(body.aadharPath).trim() : null;
      selfiePath = String(body.selfiePath || '').trim();
      paymentScreenshotPath = String(body.paymentScreenshotPath || '').trim();
      paymentConfirmed = Boolean(body.paymentConfirmed);
      consent = Boolean(body.consent);
      emailVerifiedToken = String(
        body.verificationToken || body.emailVerifiedToken || ''
      ).trim();
    }

    if (
      !APP_ID_REGEX.test(applicationId) ||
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
      selfiePath.includes('..') ||
      selfiePath.startsWith('/') ||
      !selfiePath.startsWith(`${applicationId}/`) ||
      (aadharPath &&
        (aadharPath.includes('..') ||
          aadharPath.startsWith('/') ||
          !aadharPath.startsWith(`${applicationId}/`))) ||
      !paymentScreenshotPath ||
      paymentScreenshotPath.includes('..') ||
      paymentScreenshotPath.startsWith('/') ||
      !paymentScreenshotPath.startsWith(`${applicationId}/`) ||
      !paymentConfirmed ||
      !consent
    ) {
      return NextResponse.json(
        { ok: false, error: 'Invalid or incomplete application submission.' },
        { status: 400 }
      );
    }

    const normalizedEmail = normalizeEmail(email);
    const parsedVerification = parseAndVerifyVerificationToken(
      emailVerifiedToken,
      normalizedEmail
    );
    if (!parsedVerification.ok) {
      return NextResponse.json(
        {
          ok: false,
          success: false,
          code: parsedVerification.code,
          message: parsedVerification.message,
          error: parsedVerification.message,
        },
        { status: parsedVerification.code === 'SERVER_CONFIGURATION_ERROR' ? 500 : 400 }
      );
    }

    const serviceSupabase = createServiceRoleSupabaseClient();
    const supabase = createServerSupabaseClient();
    const ip = getClientIp(request);

    // Check idempotency before consuming verification token so network retries never fail cleanly
    const { data: existingApp } = await supabase
      .from('members')
      .select('id')
      .eq('application_id', applicationId)
      .maybeSingle();

    if (existingApp) {
      return NextResponse.json({
        ok: true,
        success: true,
        duplicate: true,
        applicationId,
        emailSent: true,
        message: 'Application already submitted.',
        data: { applicationId, duplicate: true },
      });
    }

    const uploadedObjects: Array<{ bucket: string; path: string }> = [];
    let verificationConsumed = false;

    const cleanupUploads = async () => {
      await Promise.all(
        uploadedObjects.map(({ bucket, path }) =>
          supabase.storage.from(bucket).remove([path]).catch(() => {})
        )
      );
    };

    const releaseVerification = async () => {
      if (!verificationConsumed) return;
      verificationConsumed = false;
      try {
        await serviceSupabase.rpc('release_email_verification', {
          p_verification_id: parsedVerification.verificationId,
          p_application_id: applicationId,
        });
      } catch {
        // Non-fatal fallback
      }
    };

    const { data: consumeData, error: consumeErr } = await serviceSupabase.rpc(
      'consume_email_verification',
      {
        p_verification_id: parsedVerification.verificationId,
        p_email: normalizedEmail,
        p_token_hash: parsedVerification.tokenHash,
        p_application_id: applicationId,
      }
    );

    if (consumeErr) {
      console.error('consume_email_verification RPC error:', consumeErr.message);
      return NextResponse.json(
        {
          ok: false,
          success: false,
          code: 'SERVER_CONFIGURATION_ERROR',
          message: 'Unable to validate email verification right now. Please try again.',
          error: 'Unable to validate email verification right now. Please try again.',
        },
        { status: 500 }
      );
    }

    const consumeRow = Array.isArray(consumeData) ? consumeData[0] : consumeData;
    const consumeStatus = String(consumeRow?.status || '');

    if (consumeStatus === 'EMAIL_MISMATCH') {
      return NextResponse.json(
        {
          ok: false,
          success: false,
          code: 'EMAIL_MISMATCH',
          message: 'Email address does not match the verified email.',
          error: 'Email address does not match the verified email.',
        },
        { status: 400 }
      );
    }
    if (consumeStatus === 'EXPIRED') {
      return NextResponse.json(
        {
          ok: false,
          success: false,
          code: 'VERIFICATION_EXPIRED',
          message: 'Email verification expired. Please verify your email again.',
          error: 'Email verification expired. Please verify your email again.',
        },
        { status: 400 }
      );
    }
    if (consumeStatus === 'ALREADY_USED') {
      await logOtpSecurityEvent(serviceSupabase, {
        eventType: 'verification_replay_blocked',
        email: normalizedEmail,
        ipAddress: ip,
        metadata: { verificationId: parsedVerification.verificationId, applicationId },
      });
      return NextResponse.json(
        {
          ok: false,
          success: false,
          code: 'VERIFICATION_ALREADY_USED',
          message: 'This email verification has already been used. Please verify your email again.',
          error: 'This email verification has already been used. Please verify your email again.',
        },
        { status: 409 }
      );
    }
    if (consumeStatus !== 'OK') {
      return NextResponse.json(
        {
          ok: false,
          success: false,
          code: 'INVALID_VERIFICATION',
          message: 'Invalid email verification token. Please verify your email again.',
          error: 'Invalid email verification token. Please verify your email again.',
        },
        { status: 400 }
      );
    }

    verificationConsumed = true;

    if (isMultipart) {
      if (!selfieFile || !paymentFile) {
        await releaseVerification();
        return NextResponse.json(
          { ok: false, error: 'Passport photo and payment screenshot files are required.' },
          { status: 400 }
        );
      }
      if (
        selfieFile.size > MAX_UPLOAD_BYTES ||
        paymentFile.size > MAX_UPLOAD_BYTES ||
        (aadharFile && aadharFile.size > MAX_UPLOAD_BYTES)
      ) {
        await releaseVerification();
        return NextResponse.json(
          { ok: false, error: 'Uploaded files must be under 10MB.' },
          { status: 400 }
        );
      }

      const uploadOne = async (bucket: string, path: string, blob: Blob, fallbackType: string) => {
        const buffer = Buffer.from(await blob.arrayBuffer());
        const { error } = await supabase.storage.from(bucket).upload(path, buffer, {
          contentType: blob.type || fallbackType,
          upsert: true,
          cacheControl: '3600',
        });
        if (error) {
          const detail = isSupabaseNetworkError(error)
            ? `${error.message} — Supabase storage host is unreachable`
            : error.message;
          throw new Error(`Storage upload failed (${bucket}/${path}): ${detail}`);
        }
        uploadedObjects.push({ bucket, path });
      };

      try {
        await Promise.all([
          uploadOne(CONFIG.BUCKET_SELFIE, selfiePath, selfieFile, 'image/jpeg'),
          aadharFile && aadharPath
            ? uploadOne(CONFIG.BUCKET_AADHAR, aadharPath, aadharFile, 'image/jpeg')
            : Promise.resolve(),
          uploadOne(
            CONFIG.BUCKET_PAYMENTS,
            paymentScreenshotPath,
            paymentFile,
            paymentExt === 'pdf' ? 'application/pdf' : 'image/jpeg'
          ),
        ]);
      } catch (uploadErr) {
        await cleanupUploads();
        await releaseVerification();
        throw uploadErr;
      }
    }

    const selectedPlan = resolveMembershipPlan(membershipPlanInput);

    const { error: insertErr } = await supabase.from('members').insert([
      {
        application_id: applicationId,
        member_id: null,
        full_name: fullName,
        gender,
        age,
        relation,
        mobile_number: mobile,
        email: normalizedEmail,
        address,
        any_query: anyQuery,
        hospital_name: hospitalName,
        doctor_name: doctorName,
        aadhar_path: aadharPath,
        selfie_path: selfiePath,
        payment_screenshot_path: paymentScreenshotPath,
        card_pdf_path: null,
        payment_amount: selectedPlan.amount,
        membership_duration_years: selectedPlan.durationYears,
        payment_status: 'under_review',
        membership_status: 'pending_approval',
        status: 'inactive',
        email_status: 'pending',
      },
    ]);

    if (insertErr) {
      if (insertErr.code === '23505') {
        return NextResponse.json({
          ok: true,
          success: true,
          duplicate: true,
          applicationId,
          emailSent: true,
          message: 'Application already submitted.',
          data: { applicationId, duplicate: true },
        });
      }
      await cleanupUploads();
      await releaseVerification();
      console.error('Database insert failed on submit:', insertErr.message);
      return NextResponse.json(
        {
          ok: false,
          success: false,
          code: 'SERVER_CONFIGURATION_ERROR',
          message: 'Could not save your application right now. Please try again.',
          error: 'Could not save your application right now. Please try again.',
        },
        { status: 500 }
      );
    }

    const origin = getPublicOrigin(request);
    const statusUrl = `${origin}/status?id=${encodeURIComponent(applicationId)}`;

    const mailConfigured = isMailConfigured();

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
            paymentAmount: selectedPlan.amount,
            durationYears: selectedPlan.durationYears,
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
      success: true,
      applicationId,
      emailSent: mailConfigured,
      emailQueued: mailConfigured,
      message: 'Application submitted successfully.',
      data: {
        applicationId,
        emailSent: mailConfigured,
        emailQueued: mailConfigured,
      },
    });
  } catch (err) {
    if (err instanceof ServerConfigError) {
      return NextResponse.json(
        {
          ok: false,
          success: false,
          code: 'SERVER_CONFIGURATION_ERROR',
          message: err.message,
          error: err.message,
        },
        { status: 500 }
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, success: false, error: message, message }, { status: 500 });
  }
}
