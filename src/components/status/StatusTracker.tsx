'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, Check, Clock, XCircle, Download, Upload } from 'lucide-react';
import { compressImage } from '@/lib/utils/compress-image';
import { uploadPaymentScreenshot } from '@/lib/utils/upload-files';
import { formatDate, formatLongDate } from '@/lib/utils/format';
import { getMembershipStateSummary } from '@/lib/renewal';
import type { Member } from '@/types/member';
import { MembershipRenewalBox } from './MembershipRenewalBox';
import styles from './StatusTracker.module.css';

const ALLOWED_PAYMENT_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
];
const ALLOWED_PAYMENT_EXTS = /\.(jpe?g|png|webp|pdf)$/i;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

function isAllowedPaymentFile(file: File): boolean {
  if (file.type) return ALLOWED_PAYMENT_TYPES.includes(file.type.toLowerCase());
  return ALLOWED_PAYMENT_EXTS.test(file.name);
}

export function StatusTracker() {
  const searchParams = useSearchParams();
  const initialId = searchParams?.get('id') || '';
  const [query, setQuery] = useState(initialId);
  const [loading, setLoading] = useState(Boolean(initialId));
  const [member, setMember] = useState<Member | null>(null);
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [resubmitFile, setResubmitFile] = useState<File | null>(null);
  const [resubmitting, setResubmitting] = useState(false);
  const [resubmitSuccess, setResubmitSuccess] = useState<string | null>(null);

  const fetchStatus = useCallback(async (rawInput: string) => {
    const res = await fetch(`/api/public/status?q=${encodeURIComponent(rawInput)}`);
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      member?: Member | null;
      cardUrl?: string | null;
      error?: string;
    };

    if (!res.ok || !payload.ok) {
      throw new Error(payload.error || 'Lookup failed');
    }
    return payload;
  }, []);

  const lookupApplication = useCallback(
    async (override?: string) => {
      const raw = (override ?? query).trim();
      if (!raw) {
        setErrorMsg(
          'Please enter your Application ID (e.g. APP26-XXXXXX), Member ID, or 10-digit Mobile Number.'
        );
        setMember(null);
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      setResubmitSuccess(null);
      setCardUrl(null);

      try {
        const payload = await fetchStatus(raw);
        if (!payload.member) {
          setMember(null);
          setErrorMsg(`No membership application found for "${raw}".`);
          return;
        }

        setMember(payload.member);
        setCardUrl(payload.cardUrl || null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(`Lookup failed: ${msg}`);
        setMember(null);
      } finally {
        setLoading(false);
      }
    },
    [query, fetchStatus]
  );

  useEffect(() => {
    const id = searchParams?.get('id')?.trim();
    if (!id) return;
    let cancelled = false;
    fetchStatus(id)
      .then((payload) => {
        if (cancelled) return;
        setQuery(id);
        setErrorMsg(null);
        setResubmitSuccess(null);
        if (!payload.member) {
          setMember(null);
          setCardUrl(null);
          setErrorMsg(`No membership application found for "${id}".`);
        } else {
          setMember(payload.member);
          setCardUrl(payload.cardUrl || null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(`Lookup failed: ${msg}`);
        setMember(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, fetchStatus]);

  const handleResubmit = async () => {
    if (!member || !member.application_id || !resubmitFile) return;

    if (!isAllowedPaymentFile(resubmitFile)) {
      setErrorMsg('Only JPG, JPEG, PNG, WebP, or PDF files are allowed.');
      return;
    }
    if (resubmitFile.size > MAX_FILE_SIZE) {
      setErrorMsg('Payment proof must be under 10MB.');
      return;
    }

    setResubmitting(true);
    setErrorMsg(null);
    setResubmitSuccess(null);

    try {
      let blob: Blob = resubmitFile;
      let contentType = resubmitFile.type || 'application/octet-stream';
      let ext = 'pdf';

      const isPdf =
        resubmitFile.type === 'application/pdf' || /\.pdf$/i.test(resubmitFile.name);
      if (!isPdf) {
        blob = await compressImage(resubmitFile, 1400, 1400, 0.8, 'image/jpeg');
        contentType = 'image/jpeg';
        ext = 'jpg';
      }

      const path = await uploadPaymentScreenshot(
        `${member.application_id}-retry-${Date.now()}`,
        blob,
        contentType,
        ext
      );

      const res = await fetch('/api/applications/resubmit-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId: member.application_id,
          paymentScreenshotPath: path,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Resubmission failed');
      }

      setResubmitFile(null);
      setResubmitSuccess('New payment screenshot uploaded. Your payment is back Under Review.');
      await lookupApplication(member.application_id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
    } finally {
      setResubmitting(false);
    }
  };

  const isVerified = member?.payment_status === 'verified';
  const isRejected = member?.payment_status === 'rejected';
  const isApproved = member?.membership_status === 'approved';
  const isIssued = Boolean(isApproved && member?.card_pdf_path);
  const paymentAmount = Number(member?.payment_amount) === 1000 ? 1000 : 250;
  const formattedAmount = paymentAmount.toLocaleString('en-IN');
  const durationYears = Number(member?.membership_duration_years) === 10 ? 10 : 1;
  const durationLower = `${durationYears} ${durationYears === 1 ? 'year' : 'years'}`;
  const stateInfo = member ? getMembershipStateSummary(member) : null;

  return (
    <div className={styles.splitLayout}>
      <div className={styles.leftCol}>
        <div className={styles.searchForm}>
          <div className={styles.inputWrap}>
            <Search size={16} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Application ID (APP26-...), Member ID, or Mobile"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') lookupApplication();
              }}
            />
          </div>
          <button
            type="button"
            className={styles.searchBtn}
            disabled={loading}
            onClick={() => lookupApplication()}
          >
            {loading ? 'Searching…' : 'Track Status'}
          </button>
        </div>

        <p className={styles.hintText}>
          Enter the Application ID from your confirmation email, your Member ID, or the 10-digit
          mobile number you registered with.
        </p>

        {resubmitSuccess && <div className={styles.successAlert}>{resubmitSuccess}</div>}
        {errorMsg && <div className={styles.errorAlert}>{errorMsg}</div>}
      </div>

      <div className={styles.rightCol}>
        {!member && !errorMsg && (
          <div className={styles.emptyStateBox}>
            Your application progress timeline will appear here after you search.
          </div>
        )}

        {member && (
        <>
          <div className={styles.summaryCard}>
            <div className={styles.summaryItem}>
              <span className={styles.summaryLabel}>Applicant Name</span>
              <span className={styles.summaryValue}>{member.full_name}</span>
            </div>
            <div className={styles.summaryItem}>
              <span className={styles.summaryLabel}>Application ID</span>
              <span className={styles.summaryValue} style={{ fontFamily: 'var(--font-code)' }}>
                {member.application_id || '—'}
              </span>
            </div>
            <div className={styles.summaryItem}>
              <span className={styles.summaryLabel}>Payment Status</span>
              <span className={styles.summaryValue} style={{ textTransform: 'capitalize' }}>
                {(member.payment_status || 'under_review').replace('_', ' ')}
              </span>
            </div>
            <div className={styles.summaryItem}>
              <span className={styles.summaryLabel}>Official Member ID</span>
              <span className={styles.summaryValue} style={{ fontFamily: 'var(--font-code)' }}>
                {member.member_id || 'Assigned upon approval'}
              </span>
            </div>
            {isApproved && stateInfo && (
              <>
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Card Status</span>
                  <span
                    className={styles.summaryValue}
                    style={{
                      color:
                        stateInfo.state === 'active'
                          ? 'var(--status-success)'
                          : stateInfo.state === 'inactive'
                          ? 'var(--status-danger)'
                          : 'var(--status-warning)',
                    }}
                  >
                    {stateInfo.label}
                  </span>
                </div>
                <div className={styles.summaryItem}>
                  <span className={styles.summaryLabel}>Valid Until</span>
                  <span className={styles.summaryValue}>
                    {formatLongDate(member.expires_at)} ({durationLower})
                    {member.renewal_count ? ` • Renewed ${member.renewal_count}×` : ''}
                  </span>
                </div>
              </>
            )}
          </div>

          {isApproved && member.member_id && (
            <MembershipRenewalBox
              key={`${member.id}-${member.renewal_status || 'none'}-${member.renewal_count || 0}`}
              member={member}
              onRenewalSubmitted={lookupApplication}
            />
          )}

          {isRejected && (
            <div className={styles.rejectionBox}>
              <h3>Payment Verification Rejected</h3>
              <p>
                <strong>Reason:</strong> {member.rejection_reason || 'Invalid payment proof.'}
              </p>
              <div className={styles.resubmitArea}>
                <label htmlFor="resubmitPayment" style={{ fontSize: 13, fontWeight: 600 }}>
                  Upload a clear ₹{formattedAmount} UPI payment screenshot (JPG, PNG, or PDF):
                </label>
                <input
                  id="resubmitPayment"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => setResubmitFile(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  className={styles.resubmitBtn}
                  disabled={!resubmitFile || resubmitting}
                  onClick={handleResubmit}
                >
                  <Upload size={15} />
                  <span>{resubmitting ? 'Uploading…' : 'Resubmit Payment Screenshot'}</span>
                </button>
              </div>
            </div>
          )}

          <ol className={styles.timeline}>
            <li className={styles.timelineStep}>
              <div className={styles.timelineMarkerCol}>
                <div className={`${styles.markerCircle} ${styles.markerDone}`}>
                  <Check size={15} />
                </div>
                <div className={`${styles.markerLine} ${styles.markerLineDone}`} />
              </div>
              <div className={styles.timelineContent}>
                <div className={styles.timelineTitle}>1. Registration Submitted</div>
                <div className={styles.timelineDesc}>
                  Application details, documents, and ₹{formattedAmount} payment screenshot received.
                </div>
                <div className={styles.timelineTime}>{formatDate(member.created_at)}</div>
              </div>
            </li>

            <li className={styles.timelineStep}>
              <div className={styles.timelineMarkerCol}>
                <div
                  className={`${styles.markerCircle} ${
                    isVerified
                      ? styles.markerDone
                      : isRejected
                      ? styles.markerRejected
                      : styles.markerActive
                  }`}
                >
                  {isVerified ? (
                    <Check size={15} />
                  ) : isRejected ? (
                    <XCircle size={15} />
                  ) : (
                    <Clock size={15} />
                  )}
                </div>
                <div
                  className={`${styles.markerLine} ${isVerified ? styles.markerLineDone : ''}`}
                />
              </div>
              <div className={styles.timelineContent}>
                <div className={styles.timelineTitle}>2. Payment Under Review</div>
                <div className={styles.timelineDesc}>
                  {isRejected
                    ? 'Payment was rejected. Please resubmit your payment screenshot above.'
                    : isVerified
                    ? 'Admin review completed.'
                    : `Our admin team is verifying your ₹${formattedAmount} UPI payment screenshot.`}
                </div>
              </div>
            </li>

            <li className={styles.timelineStep}>
              <div className={styles.timelineMarkerCol}>
                <div
                  className={`${styles.markerCircle} ${isVerified ? styles.markerDone : ''}`}
                >
                  {isVerified ? <Check size={15} /> : '3'}
                </div>
                <div
                  className={`${styles.markerLine} ${isApproved ? styles.markerLineDone : ''}`}
                />
              </div>
              <div className={styles.timelineContent}>
                <div className={styles.timelineTitle}>3. Payment Verified</div>
                <div className={styles.timelineDesc}>
                  {isVerified
                    ? `₹${formattedAmount} membership payment verified by administrator.`
                    : 'Pending manual payment verification.'}
                </div>
                {member.verified_at && (
                  <div className={styles.timelineTime}>{formatDate(member.verified_at)}</div>
                )}
              </div>
            </li>

            <li className={styles.timelineStep}>
              <div className={styles.timelineMarkerCol}>
                <div
                  className={`${styles.markerCircle} ${isApproved ? styles.markerDone : ''}`}
                >
                  {isApproved ? <Check size={15} /> : '4'}
                </div>
                <div
                  className={`${styles.markerLine} ${isIssued ? styles.markerLineDone : ''}`}
                />
              </div>
              <div className={styles.timelineContent}>
                <div className={styles.timelineTitle}>4. Membership Approved</div>
                <div className={styles.timelineDesc}>
                  {isApproved
                    ? `Approved for ${durationLower} (Valid until ${formatDate(member.expires_at)}).`
                    : 'Awaiting payment verification.'}
                </div>
                {member.approved_at && (
                  <div className={styles.timelineTime}>{formatDate(member.approved_at)}</div>
                )}
              </div>
            </li>

            <li className={styles.timelineStep}>
              <div className={styles.timelineMarkerCol}>
                <div className={`${styles.markerCircle} ${isIssued ? styles.markerDone : ''}`}>
                  {isIssued ? <Check size={15} /> : '5'}
                </div>
              </div>
              <div className={styles.timelineContent}>
                <div className={styles.timelineTitle}>5. Membership Card Issued</div>
                <div className={styles.timelineDesc}>
                  {isIssued
                    ? 'Your official Membership Card PDF has been generated and emailed.'
                    : 'Card will be issued automatically after approval.'}
                </div>
                {member.issued_at && (
                  <div className={styles.timelineTime}>{formatDate(member.issued_at)}</div>
                )}
              </div>
            </li>
          </ol>

          {cardUrl && (
            <div style={{ textAlign: 'center' }}>
              <a
                href={cardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.downloadCardBtn}
              >
                <Download size={16} aria-hidden="true" />
                <span>Download Membership Card (PDF)</span>
              </a>
            </div>
          )}
        </>
      )}
      </div>
    </div>
  );
}
