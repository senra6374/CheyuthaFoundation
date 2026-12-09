'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Search, CheckCircle2, XCircle, AlertTriangle, Clock } from 'lucide-react';
import { formatLongDate } from '@/lib/utils/format';
import styles from './VerifyForm.module.css';

interface VerifiedMember {
  full_name: string;
  member_id: string;
  issue_date: string | null;
  expiry_date: string | null;
  card_status: 'Active' | 'Expired' | 'Revoked';
  renewal_recommended?: boolean;
}

type VerifyState =
  | { kind: 'idle' }
  | { kind: 'app_id_hint'; id: string }
  | { kind: 'error'; message: string }
  | { kind: 'not_found'; id: string }
  | { kind: 'found'; member: VerifiedMember };

const EXAMPLE_IDS = ['CF260000', 'CF269998', 'CF269999'];

export function VerifyForm() {
  const searchParams = useSearchParams();
  const initialId = searchParams?.get('id') || '';
  const [memberIdInput, setMemberIdInput] = useState(initialId);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifyState>({ kind: 'idle' });

  const resolveVerification = useCallback(async (rawId: string): Promise<VerifyState> => {
    if (!rawId) {
      return { kind: 'error', message: 'Please enter a Member ID.' };
    }
    if (rawId.startsWith('APP')) {
      return { kind: 'app_id_hint', id: rawId };
    }
    if (!/^CF\d{6,}$/.test(rawId)) {
      return {
        kind: 'error',
        message: 'Invalid format. Member IDs look like CF260000.',
      };
    }

    const res = await fetch(`/api/public/verify?id=${encodeURIComponent(rawId)}`);
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      member?: VerifiedMember | null;
      error?: string;
    };

    if (!res.ok || !payload.ok) {
      throw new Error(payload.error || 'Verification failed');
    }
    if (!payload.member) {
      return { kind: 'not_found', id: rawId };
    }
    const expMs = payload.member.expiry_date ? Date.parse(payload.member.expiry_date) : NaN;
    const renewalRecommended =
      payload.member.card_status === 'Expired' ||
      payload.member.card_status === 'Revoked' ||
      (Number.isFinite(expMs) && expMs - Date.now() <= 60 * 24 * 60 * 60 * 1000);
    return {
      kind: 'found',
      member: { ...payload.member, renewal_recommended: renewalRecommended },
    };
  }, []);

  const doVerify = useCallback(
    async (overrideId?: string) => {
      const rawId = (overrideId ?? memberIdInput).trim().toUpperCase();
      if (!rawId || rawId.startsWith('APP') || !/^CF\d{6,}$/.test(rawId)) {
        setResult(await resolveVerification(rawId));
        return;
      }

      setLoading(true);
      try {
        setResult(await resolveVerification(rawId));
      } catch (err) {
        console.error('Verify error:', err);
        const msg = err instanceof Error ? err.message : String(err);
        setResult({ kind: 'error', message: `Verification failed: ${msg}` });
      } finally {
        setLoading(false);
      }
    },
    [memberIdInput, resolveVerification]
  );

  useEffect(() => {
    const urlId = searchParams?.get('id')?.trim().toUpperCase();
    if (!urlId) return;
    let cancelled = false;
    resolveVerification(urlId)
      .then((nextState) => {
        if (!cancelled) {
          setMemberIdInput(urlId);
          setResult(nextState);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setResult({ kind: 'error', message: `Verification failed: ${msg}` });
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, resolveVerification]);

  return (
    <div className={styles.splitLayout}>
      <div className={styles.leftCol}>
        <div className={styles.searchExamples}>
          <strong>Example IDs:</strong>
          {EXAMPLE_IDS.map((exId) => (
            <button
              key={exId}
              type="button"
              className={styles.exampleChip}
              onClick={() => {
                setMemberIdInput(exId);
                doVerify(exId);
              }}
            >
              {exId}
            </button>
          ))}
        </div>

        <div className={styles.verifyFormArea}>
          <div className={styles.inputWrap}>
            <Search size={16} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="text"
              id="memberIdInput"
              aria-label="Member ID"
              className={styles.verifyInput}
              placeholder="e.g. CF260000"
              maxLength={14}
              value={memberIdInput}
              onChange={(e) => setMemberIdInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') doVerify();
              }}
            />
          </div>
          <button
            type="button"
            className={styles.verifyBtn}
            disabled={loading}
            onClick={() => doVerify()}
          >
            {loading ? 'Checking…' : 'Verify Card'}
          </button>
        </div>

        <div className={styles.hintText}>
          Member IDs start with CF followed by the year and your member number (e.g., CF260000).
        </div>
      </div>

      <div className={styles.rightCol}>
        <div className={styles.resultArea} aria-live="polite">
          {result.kind === 'idle' && (
            <div className={styles.emptyStateBox}>
              Verification details will appear here once you enter a Member ID.
            </div>
          )}
        {result.kind === 'app_id_hint' && (
          <div className={styles.notFoundBox} role="status">
            <AlertTriangle size={28} aria-hidden="true" />
            <p>
              <strong>{result.id}</strong> is an Application Reference ID.
            </p>
            <p style={{ fontSize: 13, fontWeight: 400 }}>
              Official Member IDs (CF...) are issued after payment verification.{' '}
              <Link
                href={`/status?id=${encodeURIComponent(result.id)}`}
                style={{ fontWeight: 700, textDecoration: 'underline' }}
              >
                Track your application status here
              </Link>
              .
            </p>
          </div>
        )}

        {result.kind === 'error' && (
          <div className={styles.notFoundBox} role="alert">
            <AlertTriangle size={28} aria-hidden="true" />
            <p>{result.message}</p>
          </div>
        )}

        {result.kind === 'not_found' && (
          <div className={styles.notFoundBox} role="status">
            <XCircle size={28} aria-hidden="true" />
            <p>
              No member found with ID <strong>{result.id}</strong>.
            </p>
            <p style={{ fontSize: 13, fontWeight: 400 }}>
              Double-check the ID on your card or contact our helpline at 8328605200.
            </p>
          </div>
        )}

        {result.kind === 'found' && (
          <div className={styles.resultCard}>
            <div className={styles.resultHeader}>
              <div>
                <div className={styles.resultName}>{result.member.full_name}</div>
                <div className={styles.resultIdSub}>Member ID: {result.member.member_id}</div>
              </div>
              <span
                className={`${styles.resultStatusBadge} ${
                  result.member.card_status === 'Active'
                    ? styles.active
                    : result.member.card_status === 'Expired'
                    ? styles.expired
                    : styles.inactive
                }`}
              >
                {result.member.card_status === 'Active' && (
                  <>
                    <CheckCircle2 size={14} aria-hidden="true" /> Active
                  </>
                )}
                {result.member.card_status === 'Expired' && (
                  <>
                    <Clock size={14} aria-hidden="true" /> Expired
                  </>
                )}
                {result.member.card_status === 'Revoked' && (
                  <>
                    <XCircle size={14} aria-hidden="true" /> Revoked
                  </>
                )}
              </span>
            </div>

            <div className={styles.resultBody}>
              <div className={styles.resultRow}>
                <span className={styles.resultLabel}>Member Name</span>
                <span className={styles.resultValue}>{result.member.full_name}</span>
              </div>
              <div className={styles.resultRow}>
                <span className={styles.resultLabel}>Membership ID</span>
                <span
                  className={styles.resultValue}
                  style={{ fontFamily: 'var(--font-code)', letterSpacing: '0.08em' }}
                >
                  {result.member.member_id}
                </span>
              </div>
              <div className={styles.resultRow}>
                <span className={styles.resultLabel}>Issue Date</span>
                <span className={styles.resultValue}>
                  {formatLongDate(result.member.issue_date)}
                </span>
              </div>
              <div className={styles.resultRow}>
                <span className={styles.resultLabel}>Expiry Date</span>
                <span className={styles.resultValue}>
                  {formatLongDate(result.member.expiry_date)}
                </span>
              </div>
              <div className={styles.resultRow}>
                <span className={styles.resultLabel}>Membership Status</span>
                <span
                  className={styles.resultValue}
                  style={{
                    color:
                      result.member.card_status === 'Active'
                        ? 'var(--status-success)'
                        : result.member.card_status === 'Expired'
                        ? 'var(--status-warning)'
                        : 'var(--status-danger)',
                  }}
                >
                  {result.member.card_status}
                </span>
              </div>
            </div>

            {result.member.renewal_recommended && (
              <div className={styles.renewBanner}>
                <div>
                  <strong>
                    {result.member.card_status === 'Expired'
                      ? 'This membership has expired.'
                      : result.member.card_status === 'Revoked'
                      ? 'This membership is currently inactive.'
                      : 'Membership renewal window is open.'}
                  </strong>
                  <span>
                    Renew for 1 Year (₹250) or 10 Years (₹1,000) to keep your benefits active.
                  </span>
                </div>
                <Link
                  href={`/status?id=${encodeURIComponent(result.member.member_id)}#renew`}
                  className={styles.renewBannerBtn}
                >
                  Renew Membership
                </Link>
              </div>
            )}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
