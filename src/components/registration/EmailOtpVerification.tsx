'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Mail, RefreshCw, Pencil } from 'lucide-react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import styles from './RegistrationForm.module.css';

interface EmailOtpVerificationProps {
  emailValue: string;
  fullNameValue: string;
  emailError?: string;
  registerEmail: UseFormRegisterReturn;
  onTriggerEmailValidation: () => Promise<boolean>;
  isEmailVerified: boolean;
  onVerified: (verificationToken: string, verifiedEmail: string) => void;
  onResetVerification: () => void;
  externalError?: string | null;
}

interface OtpApiPayload {
  success?: boolean;
  message?: string;
  code?: string;
  data?: {
    challengeId?: string;
    maskedEmail?: string;
    expiresInSeconds?: number;
    cooldownSeconds?: number;
    retryAfterSeconds?: number;
    attemptsRemaining?: number;
    verificationToken?: string;
    verifiedEmail?: string;
  };
}

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function EmailOtpVerification({
  emailValue,
  fullNameValue,
  emailError,
  registerEmail,
  onTriggerEmailValidation,
  isEmailVerified,
  onVerified,
  onResetVerification,
  externalError,
}: EmailOtpVerificationProps) {
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [expirySec, setExpirySec] = useState(0);
  const [challengeLocked, setChallengeLocked] = useState(false);
  const [status, setStatus] = useState<{
    text: string;
    type: 'info' | 'success' | 'error';
  } | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0 && expirySec <= 0) return;
    const timer = setTimeout(() => {
      if (cooldownSec > 0) setCooldownSec((prev) => Math.max(0, prev - 1));
      if (expirySec > 0) setExpirySec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSec, expirySec]);

  const { ref: rhfRef, onChange: rhfOnChange, ...restRegister } = registerEmail;

  const focusDigit = (index: number) => {
    const target = digitRefs.current[index];
    if (target) {
      target.focus();
      target.select();
    }
  };

  const resetChallengeUi = () => {
    setChallengeId(null);
    setMaskedEmail(null);
    setDigits(['', '', '', '', '', '']);
    setExpirySec(0);
    setChallengeLocked(false);
    setStatus(null);
  };

  const requestOtp = async (isResend: boolean) => {
    if (sending || verifying) return;
    const valid = await onTriggerEmailValidation();
    if (!valid) {
      setStatus({
        text: 'Please enter a valid email address before requesting a verification code.',
        type: 'error',
      });
      return;
    }

    setSending(true);
    setStatus(null);
    try {
      const endpoint = isResend
        ? '/api/v1/applications/otp/resend'
        : '/api/v1/applications/otp/send';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailValue,
          fullName: fullNameValue,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as OtpApiPayload;

      if (!res.ok || !payload.success || !payload.data?.challengeId) {
        if (payload.code === 'RESEND_COOLDOWN' && payload.data?.retryAfterSeconds) {
          setCooldownSec(payload.data.retryAfterSeconds);
        }
        throw new Error(payload.message || 'Could not send verification OTP.');
      }

      onResetVerification();
      setChallengeId(payload.data.challengeId);
      setMaskedEmail(payload.data.maskedEmail || emailValue);
      setDigits(['', '', '', '', '', '']);
      setChallengeLocked(false);
      setCooldownSec(payload.data.cooldownSeconds ?? 60);
      setExpirySec(payload.data.expiresInSeconds ?? 300);
      setStatus({
        text: payload.message || 'Verification code sent to your email.',
        type: 'info',
      });

      requestAnimationFrame(() => focusDigit(0));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus({ text: msg, type: 'error' });
    } finally {
      setSending(false);
    }
  };

  const verifyOtp = async (overrideCode?: string) => {
    if (verifying || sending || !challengeId || challengeLocked) return;
    const code = (overrideCode ?? digits.join('')).replace(/\D/g, '');
    if (code.length !== 6) {
      setStatus({ text: 'Please enter all 6 digits of your OTP.', type: 'error' });
      return;
    }
    if (expirySec <= 0) {
      setStatus({
        text: 'This verification code has expired. Please request a new code.',
        type: 'error',
      });
      return;
    }

    setVerifying(true);
    setStatus(null);
    try {
      const res = await fetch('/api/v1/applications/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailValue,
          otp: code,
          challengeId,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as OtpApiPayload;

      if (!res.ok || !payload.success || !payload.data?.verificationToken) {
        if (payload.code === 'MAX_ATTEMPTS_EXCEEDED') {
          setChallengeLocked(true);
        } else if (payload.code === 'EXPIRED_OTP') {
          setExpirySec(0);
        }
        throw new Error(payload.message || 'OTP verification failed.');
      }

      onVerified(
        payload.data.verificationToken,
        payload.data.verifiedEmail || emailValue.trim().toLowerCase()
      );
      setChallengeId(null);
      setDigits(['', '', '', '', '', '']);
      setExpirySec(0);
      setChallengeLocked(false);
      setStatus({
        text: payload.message || 'Email verified successfully.',
        type: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus({ text: msg, type: 'error' });
    } finally {
      setVerifying(false);
    }
  };

  const handleDigitChange = (idx: number, raw: string) => {
    if (challengeLocked || verifying) return;
    const clean = raw.replace(/\D/g, '');

    if (clean.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6; i++) {
        next[i] = clean[i] || '';
      }
      setDigits(next);
      focusDigit(Math.min(5, clean.length - 1));
      const fullCode = next.join('');
      if (fullCode.length === 6 && expirySec > 0) {
        void verifyOtp(fullCode);
      }
      return;
    }

    const next = [...digits];
    next[idx] = clean;
    setDigits(next);

    if (clean && idx < 5) {
      focusDigit(idx + 1);
    } else if (clean) {
      const fullCode = next.join('');
      if (fullCode.length === 6 && expirySec > 0) {
        void verifyOtp(fullCode);
      }
    }
  };

  const handleDigitKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[idx] && idx > 0) {
        e.preventDefault();
        const next = [...digits];
        next[idx - 1] = '';
        setDigits(next);
        focusDigit(idx - 1);
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      focusDigit(idx - 1);
    } else if (e.key === 'ArrowRight' && idx < 5) {
      e.preventDefault();
      focusDigit(idx + 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void verifyOtp();
    }
  };

  const handleDigitPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (challengeLocked || verifying) return;
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    focusDigit(Math.min(5, pasted.length - 1));
    if (pasted.length === 6 && expirySec > 0) {
      void verifyOtp(pasted);
    }
  };

  const handleChangeEmailClick = () => {
    resetChallengeUi();
    onResetVerification();
    setTimeout(() => {
      emailInputRef.current?.focus();
    }, 0);
  };

  const combinedOtp = digits.join('');
  const activeStatus =
    externalError && !isEmailVerified
      ? { text: externalError, type: 'error' as const }
      : status;

  return (
    <div className={styles.formGroup}>
      <label htmlFor="email">
        Email Address <span className={styles.req}>*</span>
      </label>

      <div className={styles.emailVerifyRow}>
        <input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="your@email.com"
          readOnly={Boolean(challengeId) && !isEmailVerified}
          aria-invalid={Boolean(emailError)}
          className={emailError ? styles.inputError : ''}
          ref={(el) => {
            rhfRef(el);
            emailInputRef.current = el;
          }}
          {...restRegister}
          onChange={(e) => {
            rhfOnChange(e);
            if (isEmailVerified || challengeId) {
              resetChallengeUi();
              onResetVerification();
            }
          }}
        />

        {isEmailVerified ? (
          <div className={styles.verifiedBadgeGroup}>
            <span className={styles.emailVerifiedPill}>
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>Verified</span>
            </span>
            <button
              type="button"
              className={styles.changeEmailBtn}
              onClick={handleChangeEmailClick}
              title="Use a different email address"
            >
              <Pencil size={12} aria-hidden="true" />
              <span>Change</span>
            </button>
          </div>
        ) : challengeId ? (
          <button
            type="button"
            className={styles.changeEmailBtn}
            disabled={sending || verifying}
            onClick={handleChangeEmailClick}
          >
            <Pencil size={12} aria-hidden="true" />
            <span>Change Email</span>
          </button>
        ) : (
          <button
            type="button"
            className={styles.sendOtpBtn}
            disabled={sending || cooldownSec > 0}
            onClick={() => void requestOtp(false)}
          >
            <Mail size={14} aria-hidden="true" />
            <span>
              {sending
                ? 'Sending…'
                : cooldownSec > 0
                ? `Wait ${cooldownSec}s`
                : 'Send OTP'}
            </span>
          </button>
        )}
      </div>

      {challengeId && !isEmailVerified && (
        <div className={styles.otpPanel}>
          <div className={styles.otpPanelMeta}>
            <span>
              Code sent to <strong>{maskedEmail || emailValue}</strong>
            </span>
            <span className={expirySec <= 60 ? styles.otpTimerWarn : styles.otpTimer}>
              {expirySec > 0 ? `Expires in ${formatCountdown(expirySec)}` : 'Code expired'}
            </span>
          </div>

          <div className={styles.otpDigitGrid} role="group" aria-label="6-digit OTP verification code">
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  digitRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={1}
                aria-label={`OTP digit ${idx + 1} of 6`}
                className={styles.otpDigitBox}
                disabled={challengeLocked || verifying}
                value={digit}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                onPaste={handleDigitPaste}
              />
            ))}
          </div>

          <div className={styles.otpActionsRow}>
            <button
              type="button"
              className={styles.verifyOtpBtn}
              disabled={
                verifying || sending || challengeLocked || expirySec <= 0 || combinedOtp.length !== 6
              }
              onClick={() => void verifyOtp()}
            >
              {verifying ? 'Verifying…' : 'Verify OTP'}
            </button>

            <button
              type="button"
              className={styles.resendOtpBtn}
              disabled={sending || verifying || cooldownSec > 0}
              onClick={() => void requestOtp(true)}
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>
                {sending
                  ? 'Sending…'
                  : cooldownSec > 0
                  ? `Resend in ${cooldownSec}s`
                  : 'Resend OTP'}
              </span>
            </button>
          </div>
        </div>
      )}

      {activeStatus && (
        <div
          className={`${styles.otpStatusMsg} ${
            activeStatus.type === 'success'
              ? styles.otpStatusSuccess
              : activeStatus.type === 'error'
              ? styles.otpStatusError
              : styles.otpStatusInfo
          }`}
          role={activeStatus.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {activeStatus.text}
        </div>
      )}

      <span className={styles.errorMsg} role="alert">
        {emailError || ''}
      </span>
    </div>
  );
}
