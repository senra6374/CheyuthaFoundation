'use client';

import { useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { RefreshCw, Upload, Copy, Check, Clock, XCircle, ShieldCheck } from 'lucide-react';
import {
  CONFIG,
  MEMBERSHIP_PLANS,
  resolveMembershipPlan,
  type MembershipPlanId,
} from '@/lib/config';
import { calculateRenewalDates, getMembershipStateSummary } from '@/lib/renewal';
import { compressImage } from '@/lib/utils/compress-image';
import { uploadPaymentScreenshot } from '@/lib/utils/upload-files';
import { formatDate, formatLongDate } from '@/lib/utils/format';
import type { Member } from '@/types/member';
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

function buildRenewalUploadFolder(memberId: string): string {
  return `${memberId}-renew-${Date.now()}`;
}

interface MembershipRenewalBoxProps {
  member: Member;
  onRenewalSubmitted: (identifier: string) => Promise<void>;
}

export function MembershipRenewalBox({
  member,
  onRenewalSubmitted,
}: MembershipRenewalBoxProps) {
  const stateInfo = getMembershipStateSummary(member);
  const initialPlan: MembershipPlanId =
    Number(member.renewal_plan_years ?? member.membership_duration_years) === 10
      ? '10_year'
      : '1_year';

  const shouldAutoOpen =
    stateInfo.recommendRenewal ||
    member.renewal_status === 'rejected' ||
    (typeof window !== 'undefined' && window.location.hash === '#renew');

  const [expanded, setExpanded] = useState(shouldAutoOpen);
  const [selectedPlanId, setSelectedPlanId] = useState<MembershipPlanId>(initialPlan);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!stateInfo.canRenew || !member.member_id) return null;

  const selectedPlan = resolveMembershipPlan(selectedPlanId);
  const previewDates = calculateRenewalDates(member, selectedPlan.durationYears);
  const formattedAmount = selectedPlan.amount.toLocaleString('en-IN');
  const upiUri = `upi://pay?pa=${encodeURIComponent(CONFIG.UPI_ID)}&pn=${encodeURIComponent(
    CONFIG.UPI_PAYEE_NAME
  )}&am=${selectedPlan.amount}&cu=INR&tn=${encodeURIComponent(
    `Cheyutha Renewal ${member.member_id}`
  )}`;

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(CONFIG.UPI_ID);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSubmitRenewal = async () => {
    if (!proofFile || !member.member_id) return;

    if (!isAllowedPaymentFile(proofFile)) {
      setErrorMsg('Only JPG, JPEG, PNG, WebP, or PDF files are allowed.');
      return;
    }
    if (proofFile.size > MAX_FILE_SIZE) {
      setErrorMsg('Payment proof must be under 10MB.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      let blob: Blob = proofFile;
      let contentType = proofFile.type || 'application/octet-stream';
      let ext = 'pdf';

      const isPdf = proofFile.type === 'application/pdf' || /\.pdf$/i.test(proofFile.name);
      if (!isPdf) {
        blob = await compressImage(proofFile, 1400, 1400, 0.8, 'image/jpeg');
        contentType = 'image/jpeg';
        ext = 'jpg';
      }

      const path = await uploadPaymentScreenshot(
        buildRenewalUploadFolder(member.member_id),
        blob,
        contentType,
        ext
      );

      const res = await fetch('/api/applications/renew', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: member.member_id,
          plan: selectedPlan.id,
          paymentScreenshotPath: path,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Renewal submission failed.');
      }

      setProofFile(null);
      setSuccessMsg(
        `Renewal request (${selectedPlan.shortLabel} / ₹${formattedAmount}) submitted for admin verification.`
      );
      await onRenewalSubmitted(member.member_id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (member.renewal_status === 'pending_review') {
    const reqAmount = Number(member.renewal_amount) === 1000 ? '1,000' : '250';
    const reqYears = Number(member.renewal_plan_years) === 10 ? '10 Years' : '1 Year';
    return (
      <div id="renew" className={styles.renewalCard}>
        <div className={styles.renewalHeader}>
          <div className={styles.renewalTitleRow}>
            <Clock size={18} aria-hidden="true" />
            <h3>Membership Renewal Under Review</h3>
          </div>
          <span className={`${styles.renewPill} ${styles.renewPillPending}`}>Pending Review</span>
        </div>
        <p className={styles.renewalDesc}>
          Your <strong>{reqYears}</strong> renewal payment (<strong>₹{reqAmount}</strong>) submitted
          on {formatDate(member.renewal_requested_at)} is being verified by our admin team. Your
          updated Health Card PDF will be emailed once approved.
        </p>
      </div>
    );
  }

  return (
    <div id="renew" className={styles.renewalCard}>
      <div className={styles.renewalHeader}>
        <div className={styles.renewalTitleRow}>
          <RefreshCw size={18} aria-hidden="true" />
          <h3>Renew or Extend Membership</h3>
        </div>
        <span
          className={`${styles.renewPill} ${
            stateInfo.state === 'active'
              ? styles.renewPillActive
              : stateInfo.state === 'inactive'
              ? styles.renewPillDanger
              : styles.renewPillPending
          }`}
        >
          {stateInfo.label}
        </span>
      </div>

      <p className={styles.renewalDesc}>
        {stateInfo.state === 'inactive'
          ? 'Your membership is currently inactive. Submit a renewal payment below to reactivate your card.'
          : stateInfo.state === 'expired'
          ? 'Your membership has expired. Renew below for 1 Year (₹250) or 10 Years (₹1,000) to reactivate your benefits.'
          : stateInfo.state === 'expiring_soon'
          ? `Your membership expires in ${Math.max(0, stateInfo.daysRemaining ?? 0)} day(s). Renew now and your new validity will extend from your current expiry date.`
          : `Your membership is active through ${formatLongDate(
              member.expires_at
            )}. You can extend early without losing remaining days.`}
      </p>

      {member.renewal_status === 'rejected' && (
        <div className={styles.renewalRejectedBanner} role="alert">
          <div className={styles.renewalRejectedHead}>
            <XCircle size={16} aria-hidden="true" />
            <strong>Previous Renewal Screenshot Rejected</strong>
          </div>
          <p>
            <strong>Reason:</strong>{' '}
            {member.renewal_rejection_reason || 'Please upload a clearer UPI payment screenshot.'}
          </p>
        </div>
      )}

      {successMsg && <div className={styles.successAlert}>{successMsg}</div>}
      {errorMsg && (
        <div className={styles.errorAlert} style={{ marginBottom: 12 }}>
          {errorMsg}
        </div>
      )}

      {!expanded ? (
        <button
          type="button"
          className={styles.renewToggleBtn}
          onClick={() => setExpanded(true)}
        >
          <ShieldCheck size={15} aria-hidden="true" />
          <span>Renew / Extend Membership Early</span>
        </button>
      ) : (
        <div className={styles.renewalBody}>
          <div className={styles.renewPlanGrid} role="radiogroup" aria-label="Renewal plan">
            {MEMBERSHIP_PLANS.map((plan) => {
              const active = selectedPlan.id === plan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`${styles.renewPlanOption} ${active ? styles.renewPlanActive : ''}`}
                  onClick={() => setSelectedPlanId(plan.id)}
                >
                  <div className={styles.renewPlanTop}>
                    <span>{plan.title}</span>
                    <strong>₹{plan.amount.toLocaleString('en-IN')}</strong>
                  </div>
                  <small>{plan.subtitle}</small>
                </button>
              );
            })}
          </div>

          <div className={styles.renewValidityNote}>
            New Validity After Verification: <strong>{formatLongDate(previewDates.expiresAt)}</strong>{' '}
            {previewDates.extendedFromExisting
              ? '(extends from current expiry)'
              : '(starts from renewal approval date)'}
          </div>

          <div className={styles.renewPayRow}>
            <div className={styles.renewQrWrap}>
              {CONFIG.UPI_QR_IMAGE_URL ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={CONFIG.UPI_QR_IMAGE_URL}
                  alt="Official Cheyutha Foundation UPI QR Code"
                  width={116}
                  height={116}
                />
              ) : (
                <QRCodeCanvas
                  value={upiUri}
                  size={116}
                  fgColor="#0B4F5C"
                  bgColor="#FFFFFF"
                  level="M"
                />
              )}
            </div>

            <div className={styles.renewPayInfo}>
              <div className={styles.renewUpiRow}>
                <code className={styles.renewUpiCode}>{CONFIG.UPI_ID}</code>
                <button type="button" className={styles.renewCopyBtn} onClick={handleCopyUpi}>
                  {copiedUpi ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <p className={styles.renewPayHint}>
                Pay <strong>₹{formattedAmount}</strong> via UPI (GPay, PhonePe, Paytm, BHIM) and
                upload the screenshot showing UTR / Transaction ID.
              </p>

              <div className={styles.renewUploadGroup}>
                <label htmlFor="renewalProofInput" className={styles.renewUploadLabel}>
                  Upload ₹{formattedAmount} UPI Renewal Screenshot (JPG, PNG, WebP, or PDF)
                </label>
                <input
                  id="renewalProofInput"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                />
              </div>

              <button
                type="button"
                className={styles.resubmitBtn}
                disabled={!proofFile || submitting}
                onClick={handleSubmitRenewal}
              >
                <Upload size={15} aria-hidden="true" />
                <span>{submitting ? 'Submitting Renewal…' : 'Submit Renewal Payment'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
