import crypto from 'node:crypto';
import { after, NextRequest, NextResponse } from 'next/server';
import {
  createServiceRoleSupabaseClient,
  ServerConfigError,
} from '@/lib/server/supabase-admin';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import {
  computeOtpHmac,
  createVerificationCredential,
  generateSecureOtp,
  isValidUuid,
  logOtpSecurityEvent,
  maskEmail,
  MAX_EMAIL_REQUESTS_PER_HOUR,
  MAX_OTP_ATTEMPTS,
  normalizeEmail,
  OTP_EXPIRY_MINUTES,
  OTP_TTL_SECONDS,
  RESEND_COOLDOWN_SECONDS,
  timingSafeEqualHex,
  validateOtpServerConfiguration,
  VERIFIED_TOKEN_TTL_SECONDS,
} from '@/lib/server/email-otp';
import { isMailConfigured, sendEmailOtpCodeEmail } from '@/lib/server/mailer';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type OtpErrorCode =
  | 'INVALID_EMAIL'
  | 'INVALID_OTP'
  | 'EXPIRED_OTP'
  | 'MAX_ATTEMPTS_EXCEEDED'
  | 'RESEND_COOLDOWN'
  | 'RATE_LIMIT_EXCEEDED'
  | 'EMAIL_DELIVERY_FAILED'
  | 'INVALID_VERIFICATION'
  | 'VERIFICATION_EXPIRED'
  | 'VERIFICATION_ALREADY_USED'
  | 'EMAIL_MISMATCH'
  | 'SERVER_CONFIGURATION_ERROR';

export function otpErrorResponse(
  status: number,
  code: OtpErrorCode,
  message: string,
  data?: Record<string, unknown>,
  extraHeaders?: Record<string, string>
) {
  return NextResponse.json(
    {
      success: false,
      message,
      code,
      ...(data ? { data } : {}),
    },
    { status, headers: extraHeaders }
  );
}

export function otpSuccessResponse(
  message: string,
  data: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(
    {
      success: true,
      message,
      data,
    },
    { status }
  );
}

function runInBackground(task: () => Promise<void>) {
  try {
    after(() => task().catch(() => {}));
  } catch {
    void task().catch(() => {});
  }
}

export async function handleIssueOtpRequest(
  request: NextRequest,
  isResend = false
): Promise<NextResponse> {
  try {
    validateOtpServerConfiguration();
  } catch (err) {
    console.error('OTP config error:', err instanceof Error ? err.message : err);
    return otpErrorResponse(
      500,
      'SERVER_CONFIGURATION_ERROR',
      'Email verification service is not properly configured on the server.'
    );
  }

  let supabase;
  try {
    supabase = createServiceRoleSupabaseClient();
  } catch (err) {
    console.error('Supabase service role config error:', err instanceof Error ? err.message : err);
    return otpErrorResponse(
      500,
      'SERVER_CONFIGURATION_ERROR',
      'Verification storage is not properly configured on the server.'
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const rawEmail = String(body.email || '').trim();
    const fullName = String(body.fullName || '').trim().slice(0, 120);

    if (!EMAIL_REGEX.test(rawEmail)) {
      return otpErrorResponse(400, 'INVALID_EMAIL', 'Please enter a valid email address first.');
    }

    if (!isMailConfigured()) {
      return otpErrorResponse(
        503,
        'EMAIL_DELIVERY_FAILED',
        'Email delivery service is currently unavailable. Please try again later.'
      );
    }

    const ipLimited = await checkRateLimit(request, {
      keyPrefix: isResend ? 'otp-resend-ip' : 'otp-send-ip',
      limit: 10,
      windowMs: 60 * 60 * 1000,
    });
    if (ipLimited) return ipLimited;

    const email = normalizeEmail(rawEmail);
    const ip = getClientIp(request);

    const challengeId = crypto.randomUUID();
    const otp = generateSecureOtp();
    const otpHash = computeOtpHmac(challengeId, email, otp);

    const { data: issueData, error: issueErr } = await supabase.rpc('issue_email_otp_challenge', {
      p_challenge_id: challengeId,
      p_email: email,
      p_otp_hash: otpHash,
      p_ttl_seconds: OTP_TTL_SECONDS,
      p_max_attempts: MAX_OTP_ATTEMPTS,
      p_cooldown_seconds: RESEND_COOLDOWN_SECONDS,
      p_hourly_limit: MAX_EMAIL_REQUESTS_PER_HOUR,
    });

    if (issueErr) {
      console.error('issue_email_otp_challenge RPC error:', issueErr.message);
      return otpErrorResponse(
        500,
        'SERVER_CONFIGURATION_ERROR',
        'Unable to initiate email verification right now. Please try again.'
      );
    }

    const row = Array.isArray(issueData) ? issueData[0] : issueData;
    const status = String(row?.status || '');

    if (status === 'COOLDOWN') {
      const waitSec = Math.max(1, Number(row?.retry_after_sec ?? RESEND_COOLDOWN_SECONDS));
      runInBackground(() =>
        logOtpSecurityEvent(supabase, {
          eventType: 'otp_cooldown_blocked',
          email,
          ipAddress: ip,
          metadata: { retryAfterSeconds: waitSec, isResend },
        })
      );
      return otpErrorResponse(
        429,
        'RESEND_COOLDOWN',
        `Please wait ${waitSec} seconds before requesting another OTP.`,
        { retryAfterSeconds: waitSec },
        { 'Retry-After': String(waitSec) }
      );
    }

    if (status === 'HOURLY_LIMIT') {
      const waitSec = Math.max(60, Number(row?.retry_after_sec ?? 3600));
      const waitMins = Math.max(1, Math.ceil(waitSec / 60));
      runInBackground(() =>
        logOtpSecurityEvent(supabase, {
          eventType: 'otp_hourly_limit_exceeded',
          email,
          ipAddress: ip,
          metadata: { retryAfterSeconds: waitSec, isResend },
        })
      );
      return otpErrorResponse(
        429,
        'RATE_LIMIT_EXCEEDED',
        `Maximum OTP requests (3 per hour) reached for this email. Try again in about ${waitMins} minute(s).`,
        { retryAfterSeconds: waitSec },
        { 'Retry-After': String(waitSec) }
      );
    }

    if (status !== 'OK') {
      return otpErrorResponse(
        500,
        'SERVER_CONFIGURATION_ERROR',
        'Unable to create verification challenge. Please try again.'
      );
    }

    try {
      await sendEmailOtpCodeEmail({
        email,
        fullName: fullName || undefined,
        otp,
        expiresMinutes: OTP_EXPIRY_MINUTES,
      });
    } catch (mailErr) {
      await supabase.rpc('delete_failed_otp_challenge', { p_challenge_id: challengeId });
      const errSnippet = mailErr instanceof Error ? mailErr.message.slice(0, 120) : 'mail_error';
      runInBackground(() =>
        logOtpSecurityEvent(supabase, {
          eventType: 'otp_email_delivery_failed',
          email,
          ipAddress: ip,
          metadata: { error: errSnippet },
        })
      );
      return otpErrorResponse(
        502,
        'EMAIL_DELIVERY_FAILED',
        'Failed to deliver verification email. Please verify your email address or try again shortly.'
      );
    }

    runInBackground(() =>
      logOtpSecurityEvent(supabase, {
        eventType: isResend ? 'otp_resent' : 'otp_sent',
        email,
        ipAddress: ip,
        metadata: { challengeId },
      })
    );

    const masked = maskEmail(email);
    return otpSuccessResponse(
      `Verification code sent to ${masked}. Valid for ${OTP_EXPIRY_MINUTES} minutes.`,
      {
        challengeId,
        maskedEmail: masked,
        expiresInSeconds: OTP_TTL_SECONDS,
        cooldownSeconds: RESEND_COOLDOWN_SECONDS,
        maxAttempts: MAX_OTP_ATTEMPTS,
      }
    );
  } catch (err) {
    if (err instanceof ServerConfigError) {
      return otpErrorResponse(500, 'SERVER_CONFIGURATION_ERROR', err.message);
    }
    console.error('Unexpected OTP send error:', err instanceof Error ? err.message : err);
    return otpErrorResponse(
      500,
      'SERVER_CONFIGURATION_ERROR',
      'Unable to process OTP request. Please try again.'
    );
  }
}

export async function handleVerifyOtpRequest(request: NextRequest): Promise<NextResponse> {
  try {
    validateOtpServerConfiguration();
  } catch (err) {
    console.error('OTP config error:', err instanceof Error ? err.message : err);
    return otpErrorResponse(
      500,
      'SERVER_CONFIGURATION_ERROR',
      'Email verification service is not properly configured on the server.'
    );
  }

  let supabase;
  try {
    supabase = createServiceRoleSupabaseClient();
  } catch (err) {
    console.error('Supabase service role config error:', err instanceof Error ? err.message : err);
    return otpErrorResponse(
      500,
      'SERVER_CONFIGURATION_ERROR',
      'Verification storage is not properly configured on the server.'
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const rawEmail = String(body.email || '').trim();
    const otp = String(body.otp || '').trim();
    const challengeId = String(body.challengeId || '').trim();

    if (!EMAIL_REGEX.test(rawEmail)) {
      return otpErrorResponse(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
    }

    if (!isValidUuid(challengeId)) {
      return otpErrorResponse(
        400,
        'INVALID_OTP',
        'Invalid or missing OTP challenge. Please request a new code.'
      );
    }

    if (!/^\d{6}$/.test(otp)) {
      return otpErrorResponse(400, 'INVALID_OTP', 'Please enter the 6-digit verification code.');
    }

    const email = normalizeEmail(rawEmail);
    const ip = getClientIp(request);

    const [ipLimited, emailLimited] = await Promise.all([
      checkRateLimit(request, {
        keyPrefix: 'otp-verify-ip',
        limit: 15,
        windowMs: 15 * 60 * 1000,
      }),
      checkRateLimit(request, {
        keyPrefix: 'otp-verify-email',
        keySuffix: email,
        perSuffixOnly: true,
        limit: 10,
        windowMs: 15 * 60 * 1000,
      }),
    ]);
    if (ipLimited) return ipLimited;
    if (emailLimited) return emailLimited;

    const { data: claimData, error: claimErr } = await supabase.rpc('claim_email_otp_attempt', {
      p_challenge_id: challengeId,
      p_email: email,
    });

    if (claimErr) {
      console.error('claim_email_otp_attempt RPC error:', claimErr.message);
      return otpErrorResponse(
        500,
        'SERVER_CONFIGURATION_ERROR',
        'Unable to verify OTP right now. Please try again.'
      );
    }

    const claim = Array.isArray(claimData) ? claimData[0] : claimData;
    const claimStatus = String(claim?.status || '');

    if (claimStatus === 'EMAIL_MISMATCH') {
      return otpErrorResponse(
        400,
        'EMAIL_MISMATCH',
        'Email address changed. Please request a new OTP for this email.'
      );
    }

    if (claimStatus === 'EXPIRED') {
      return otpErrorResponse(
        400,
        'EXPIRED_OTP',
        'OTP has expired after 5 minutes. Please request a new verification code.'
      );
    }

    if (claimStatus === 'MAX_ATTEMPTS') {
      runInBackground(() =>
        logOtpSecurityEvent(supabase, {
          eventType: 'otp_max_attempts_blocked',
          email,
          ipAddress: ip,
          metadata: { challengeId },
        })
      );
      return otpErrorResponse(
        429,
        'MAX_ATTEMPTS_EXCEEDED',
        'Maximum incorrect attempts reached. Please request a new verification code.'
      );
    }

    if (claimStatus !== 'OK' || !claim?.otp_hash) {
      return otpErrorResponse(
        400,
        'INVALID_OTP',
        'This OTP code is no longer active. Please request a new verification code.'
      );
    }

    const expectedHash = computeOtpHmac(challengeId, email, otp);
    const isMatch = timingSafeEqualHex(String(claim.otp_hash), expectedHash);

    if (!isMatch) {
      const remaining = Math.max(0, Number(claim.attempts_remaining ?? 0));
      runInBackground(() =>
        logOtpSecurityEvent(supabase, {
          eventType: 'otp_incorrect_attempt',
          email,
          ipAddress: ip,
          metadata: { challengeId, attemptsRemaining: remaining },
        })
      );

      if (remaining === 0) {
        return otpErrorResponse(
          429,
          'MAX_ATTEMPTS_EXCEEDED',
          'Incorrect OTP. Maximum verification attempts reached — please request a new code.',
          { attemptsRemaining: 0 }
        );
      }

      return otpErrorResponse(
        400,
        'INVALID_OTP',
        `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
        { attemptsRemaining: remaining }
      );
    }

    const verificationId = crypto.randomUUID();
    const { verificationToken, tokenHash } = createVerificationCredential(verificationId, email);

    const { data: finData, error: finErr } = await supabase.rpc('finalize_email_otp_verification', {
      p_challenge_id: challengeId,
      p_email: email,
      p_verification_id: verificationId,
      p_token_hash: tokenHash,
      p_verified_ttl_seconds: VERIFIED_TOKEN_TTL_SECONDS,
    });

    if (finErr) {
      console.error('finalize_email_otp_verification RPC error:', finErr.message);
      return otpErrorResponse(
        500,
        'SERVER_CONFIGURATION_ERROR',
        'Unable to complete verification. Please try again.'
      );
    }

    const fin = Array.isArray(finData) ? finData[0] : finData;
    const finStatus = String(fin?.status || '');
    if (finStatus === 'EXPIRED') {
      return otpErrorResponse(
        400,
        'EXPIRED_OTP',
        'OTP has expired after 5 minutes. Please request a new verification code.'
      );
    }
    if (finStatus === 'ALREADY_USED') {
      return otpErrorResponse(
        400,
        'INVALID_OTP',
        'This OTP has already been used. Please request a new verification code.'
      );
    }
    if (finStatus !== 'OK') {
      return otpErrorResponse(
        400,
        'INVALID_OTP',
        'Unable to verify this OTP session. Please request a new code.'
      );
    }

    runInBackground(() =>
      logOtpSecurityEvent(supabase, {
        eventType: 'otp_verified',
        email,
        ipAddress: ip,
        metadata: { challengeId, verificationId },
      })
    );

    return otpSuccessResponse('Email verified successfully', {
      verificationToken,
      verifiedEmail: email,
      maskedEmail: maskEmail(email),
      expiresInSeconds: VERIFIED_TOKEN_TTL_SECONDS,
    });
  } catch (err) {
    if (err instanceof ServerConfigError) {
      return otpErrorResponse(500, 'SERVER_CONFIGURATION_ERROR', err.message);
    }
    console.error('Unexpected OTP verify error:', err instanceof Error ? err.message : err);
    return otpErrorResponse(
      500,
      'SERVER_CONFIGURATION_ERROR',
      'Unable to verify OTP. Please try again.'
    );
  }
}
