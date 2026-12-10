import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ServerConfigError } from '@/lib/server/supabase-admin';

export const OTP_LENGTH = 6;
export const OTP_EXPIRY_MINUTES = 5;
export const OTP_TTL_SECONDS = OTP_EXPIRY_MINUTES * 60;
export const MAX_OTP_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = 60;
export const MAX_EMAIL_REQUESTS_PER_HOUR = 3;
export const VERIFIED_TOKEN_EXPIRY_MINUTES = 15;
export const VERIFIED_TOKEN_TTL_SECONDS = VERIFIED_TOKEN_EXPIRY_MINUTES * 60;

const MIN_SECRET_LENGTH = 16;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function maskEmail(email: string): string {
  const norm = normalizeEmail(email);
  const [local, domain] = norm.split('@');
  if (!local || !domain) return norm;
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(5, Math.max(2, local.length - 2)))}@${domain}`;
}

/**
 * Strictly reads dedicated OTP_SECRET from server environment.
 * Never falls back to SUPABASE_ANON_KEY, NEXT_PUBLIC_*, or SUPABASE_SERVICE_ROLE_KEY.
 */
export function getOtpSecret(): string {
  const secret = (process.env.OTP_SECRET || '').trim();
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new ServerConfigError(
      'Server OTP_SECRET environment variable is missing or too short (minimum 16 characters required).'
    );
  }
  return secret;
}

export function validateOtpServerConfiguration(): void {
  void getOtpSecret();
}

export function generateSecureOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function computeOtpHmac(
  challengeId: string,
  normalizedEmail: string,
  otp: string
): string {
  const secret = getOtpSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`${challengeId}:${normalizeEmail(normalizedEmail)}:${otp.trim()}`)
    .digest('hex');
}

export function timingSafeEqualHex(aHex: string, bHex: string): boolean {
  if (!/^[0-9a-f]+$/i.test(aHex) || !/^[0-9a-f]+$/i.test(bHex)) {
    return false;
  }
  const a = Buffer.from(aHex.toLowerCase(), 'hex');
  const b = Buffer.from(bHex.toLowerCase(), 'hex');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function hashEmailForAudit(email: string): string {
  try {
    const secret = getOtpSecret();
    return crypto
      .createHmac('sha256', secret)
      .update(`audit:${normalizeEmail(email)}`)
      .digest('hex');
  } catch {
    return crypto
      .createHash('sha256')
      .update(`audit:${normalizeEmail(email)}`)
      .digest('hex');
  }
}

/**
 * Creates a server-persisted + HMAC-signed verification credential:
 * - verificationToken returned to client = "<verificationId>.<rawSecret>.<hmacSig>"
 * - tokenHash stored in email_verifications = SHA-256 of raw HMAC verification material
 */
export function createVerificationCredential(
  verificationId: string,
  normalizedEmail: string
): {
  verificationToken: string;
  tokenHash: string;
} {
  const secret = getOtpSecret();
  const normEmail = normalizeEmail(normalizedEmail);
  const rawSecret = crypto.randomBytes(24).toString('base64url');
  const hmacSig = crypto
    .createHmac('sha256', secret)
    .update(`verify:${verificationId}:${normEmail}:${rawSecret}`)
    .digest('hex');

  const tokenHash = crypto
    .createHmac('sha256', secret)
    .update(`token-store:${verificationId}:${normEmail}:${hmacSig}`)
    .digest('hex');

  return {
    verificationToken: `${verificationId}.${rawSecret}.${hmacSig}`,
    tokenHash,
  };
}

export function parseAndVerifyVerificationToken(
  token: string,
  expectedEmail: string
):
  | {
      ok: true;
      verificationId: string;
      tokenHash: string;
    }
  | {
      ok: false;
      code: 'INVALID_VERIFICATION' | 'EMAIL_MISMATCH' | 'SERVER_CONFIGURATION_ERROR';
      message: string;
    } {
  const trimmed = (token || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      code: 'INVALID_VERIFICATION',
      message: 'Please verify your email address with the OTP before submitting.',
    };
  }

  let secret: string;
  try {
    secret = getOtpSecret();
  } catch (err) {
    return {
      ok: false,
      code: 'SERVER_CONFIGURATION_ERROR',
      message: err instanceof Error ? err.message : 'Server OTP configuration missing.',
    };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return {
      ok: false,
      code: 'INVALID_VERIFICATION',
      message: 'Invalid email verification token. Please verify your email again.',
    };
  }

  const [verificationId, rawSecret, providedSig] = parts;
  if (!UUID_REGEX.test(verificationId) || !rawSecret || !providedSig) {
    return {
      ok: false,
      code: 'INVALID_VERIFICATION',
      message: 'Invalid email verification token. Please verify your email again.',
    };
  }

  const normEmail = normalizeEmail(expectedEmail);
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`verify:${verificationId}:${normEmail}:${rawSecret}`)
    .digest('hex');

  if (!timingSafeEqualHex(providedSig, expectedSig)) {
    return {
      ok: false,
      code: 'INVALID_VERIFICATION',
      message: 'Email verification failed or does not match the submitted email address.',
    };
  }

  const tokenHash = crypto
    .createHmac('sha256', secret)
    .update(`token-store:${verificationId}:${normEmail}:${expectedSig}`)
    .digest('hex');

  return {
    ok: true,
    verificationId,
    tokenHash,
  };
}

export function isValidUuid(id: string): boolean {
  return UUID_REGEX.test((id || '').trim());
}

export async function logOtpSecurityEvent(
  supabase: SupabaseClient,
  params: {
    eventType: string;
    email: string;
    ipAddress?: string;
    metadata?: Record<string, string | number | boolean>;
  }
): Promise<void> {
  try {
    await supabase.from('otp_security_events').insert([
      {
        event_type: params.eventType,
        email_hash: hashEmailForAudit(params.email),
        ip_address: params.ipAddress || null,
        metadata: params.metadata || {},
      },
    ]);
  } catch {
    // Non-blocking audit logging; never leaks OTPs or halts auth flows
  }
}
