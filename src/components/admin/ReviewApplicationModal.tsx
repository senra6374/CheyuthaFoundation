'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, ExternalLink, FileText, Mail, RefreshCw } from 'lucide-react';
import {
  CONFIG,
  MEMBERSHIP_PLANS,
  resolveMembershipPlan,
  type MembershipPlanId,
} from '@/lib/config';
import { calculateRenewalDates, getMembershipStateSummary } from '@/lib/renewal';
import { formatDate, formatLongDate } from '@/lib/utils/format';
import type { Member } from '@/types/member';
import styles from './AdminDashboard.module.css';

interface ReviewApplicationModalProps {
  member: Member | null;
  getToken: () => Promise<string>;
  onClose: () => void;
  onApprove: (member: Member, cachedPhotoUrl?: string | null) => Promise<void>;
  onReject: (member: Member, reason: string) => Promise<void>;
  onRetryEmail: (member: Member) => Promise<void>;
  onRenewApprove: (
    member: Member,
    planId: MembershipPlanId,
    cachedPhotoUrl?: string | null
  ) => Promise<void>;
  onRenewReject: (member: Member, reason: string) => Promise<void>;
  onSendRenewalReminder?: (member: Member) => Promise<void>;
}

export function ReviewApplicationModal({
  member,
  getToken,
  onClose,
  onApprove,
  onReject,
  onRetryEmail,
  onRenewApprove,
  onRenewReject,
  onSendRenewalReminder,
}: ReviewApplicationModalProps) {
  const [aadharUrl, setAadharUrl] = useState<string | null>(null);
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [renewalPaymentUrl, setRenewalPaymentUrl] = useState<string | null>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [renewalPlanId, setRenewalPlanId] = useState<MembershipPlanId>(
    Number(member?.renewal_plan_years ?? member?.membership_duration_years) === 10
      ? '10_year'
      : '1_year'
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!member) return;

    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        const fetchSigned = async (bucket: string, path: string) => {
          const res = await fetch('/api/admin/files/signed-url', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ bucket, path, expiresIn: 300 }),
          });
          const json = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            signedUrl?: string;
          };
          return json.ok && json.signedUrl ? json.signedUrl : null;
        };

        const [aUrl, sUrl, pUrl, rpUrl] = await Promise.all([
          member.aadhar_path ? fetchSigned(CONFIG.BUCKET_AADHAR, member.aadhar_path) : null,
          member.selfie_path ? fetchSigned(CONFIG.BUCKET_SELFIE, member.selfie_path) : null,
          member.payment_screenshot_path
            ? fetchSigned(CONFIG.BUCKET_PAYMENTS, member.payment_screenshot_path)
            : null,
          member.renewal_payment_path
            ? fetchSigned(CONFIG.BUCKET_PAYMENTS, member.renewal_payment_path)
            : null,
        ]);

        if (!cancelled) {
          setAadharUrl(aUrl);
          setSelfieUrl(sUrl);
          setPaymentUrl(pUrl);
          setRenewalPaymentUrl(rpUrl);
        }
      } catch {
        // Ignore preview fetch errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [member, getToken]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, submitting, onClose]);

  if (!member) return null;

  const isPaymentPdf = Boolean(
    member.payment_screenshot_path?.toLowerCase().endsWith('.pdf')
  );
  const isRenewalPdf = Boolean(
    member.renewal_payment_path?.toLowerCase().endsWith('.pdf')
  );
  const isApprovedMember = member.membership_status === 'approved' && Boolean(member.member_id);
  const hasPendingRenewal = member.renewal_status === 'pending_review';
  const stateSummary = isApprovedMember ? getMembershipStateSummary(member) : null;
  const selectedRenewalPlan = resolveMembershipPlan(renewalPlanId);
  const renewalPreview = isApprovedMember
    ? calculateRenewalDates(member, selectedRenewalPlan.durationYears)
    : null;

  const handleApprove = async () => {
    setSubmitting(true);
    try {
      await onApprove(member, selfieUrl);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!rejectionReason.trim()) return;
    setSubmitting(true);
    try {
      await onReject(member, rejectionReason.trim());
    } finally {
      setSubmitting(false);
    }
  };

  const handleRenewApprove = async () => {
    setSubmitting(true);
    try {
      await onRenewApprove(member, renewalPlanId, selfieUrl);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRenewReject = async () => {
    if (!rejectionReason.trim()) return;
    setSubmitting(true);
    try {
      await onRenewReject(member, rejectionReason.trim());
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReminder = async () => {
    if (!onSendRenewalReminder) return;
    setSubmitting(true);
    try {
      await onSendRenewalReminder(member);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryEmail = async () => {
    setSubmitting(true);
    try {
      await onRetryEmail(member);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={styles.modalOverlay}
      role="dialog"
      aria-modal="true"
      aria-label="Review Membership Application"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className={styles.modal}
        style={{ maxWidth: 740 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3>
          Review Application — {member.application_id || member.member_id || member.full_name}
        </h3>

        <div className={styles.formGrid} style={{ marginBottom: 18 }}>
          <div>
            <label>Full Name</label>
            <div style={{ fontWeight: 600 }}>{member.full_name}</div>
          </div>
          <div>
            <label>Mobile / Email</label>
            <div style={{ fontSize: '0.85rem' }}>
              {member.mobile_number} • {member.email}
            </div>
          </div>
          <div>
            <label>Gender / Age / Relation</label>
            <div style={{ fontSize: '0.85rem' }}>
              {member.gender} / {member.age} yrs / {member.relation}
            </div>
          </div>
          <div>
            <label>Fee &amp; Duration</label>
            <div style={{ fontSize: '0.85rem' }}>
              ₹{(member.payment_amount || 250).toLocaleString('en-IN')} /{' '}
              {member.membership_duration_years || 1}{' '}
              {(member.membership_duration_years || 1) === 1 ? 'Year' : 'Years'}
            </div>
          </div>
          {(member.hospital_name || member.doctor_name) && (
            <>
              <div>
                <label>Hospital Name</label>
                <div style={{ fontSize: '0.85rem' }}>{member.hospital_name || '—'}</div>
              </div>
              <div>
                <label>Doctor Name</label>
                <div style={{ fontSize: '0.85rem' }}>{member.doctor_name || '—'}</div>
              </div>
            </>
          )}
          <div className={styles.full}>
            <label>Address</label>
            <div style={{ fontSize: '0.85rem' }}>{member.address}</div>
          </div>
          {member.any_query && (
            <div className={styles.full}>
              <label>Query / Support Request</label>
              <div style={{ fontSize: '0.85rem' }}>{member.any_query}</div>
            </div>
          )}
          <div>
            <label>Payment Status</label>
            <div style={{ fontWeight: 700, textTransform: 'capitalize' }}>
              {(member.payment_status || 'under_review').replace('_', ' ')}
            </div>
          </div>
          <div>
            <label>Email Status</label>
            <div style={{ fontSize: '0.85rem' }}>
              {member.email_status || 'pending'}
              {member.email_error ? ` (${member.email_error})` : ''}
            </div>
          </div>
          <div>
            <label>Submitted On</label>
            <div style={{ fontSize: '0.85rem' }}>{formatDate(member.created_at)}</div>
          </div>
          <div>
            <label>Official Member ID</label>
            <div style={{ fontFamily: 'var(--font-code)', fontWeight: 700 }}>
              {member.member_id || 'Pending approval'}
            </div>
          </div>
        </div>

        {/* Documents & Payment Screenshot */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div
            style={{
              border: '1px solid var(--border-subtle)',
              borderRadius: 8,
              padding: 10,
              background: 'var(--bg-subtle)',
            }}
          >
            <label>Payment Screenshot *</label>
            {paymentUrl ? (
              isPaymentPdf ? (
                <div style={{ padding: '20px 0', textAlign: 'center' }}>
                  <FileText size={28} />
                  <div style={{ fontSize: 12, marginTop: 6 }}>PDF Payment Proof</div>
                </div>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={paymentUrl}
                  alt="Payment screenshot"
                  style={{ width: '100%', height: 140, objectFit: 'cover', borderRadius: 6 }}
                />
              )
            ) : (
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '20px 0' }}>
                Not uploaded
              </div>
            )}
            {paymentUrl && (
              <a
                href={paymentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${styles.fileBtn} ${styles.fileCard}`}
                style={{ marginTop: 8, width: '100%', justifyContent: 'center' }}
              >
                <ExternalLink size={12} /> Open / Download
              </a>
            )}
          </div>

          <div
            style={{
              border: '1px solid var(--border-subtle)',
              borderRadius: 8,
              padding: 10,
              background: 'var(--bg-subtle)',
            }}
          >
            <label>Passport Photo</label>
            {selfieUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={selfieUrl}
                alt="Passport photo"
                crossOrigin="anonymous"
                style={{ width: '100%', height: 140, objectFit: 'cover', borderRadius: 6 }}
              />
            ) : (
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '20px 0' }}>
                Not available
              </div>
            )}
            {selfieUrl && (
              <a
                href={selfieUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${styles.fileBtn} ${styles.fileSelfie}`}
                style={{ marginTop: 8, width: '100%', justifyContent: 'center' }}
              >
                <ExternalLink size={12} /> Download Photo
              </a>
            )}
          </div>

          <div
            style={{
              border: '1px solid var(--border-subtle)',
              borderRadius: 8,
              padding: 10,
              background: 'var(--bg-subtle)',
            }}
          >
            <label>Aadhaar Photo (Optional)</label>
            {aadharUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={aadharUrl}
                alt="Aadhaar photo"
                style={{ width: '100%', height: 140, objectFit: 'cover', borderRadius: 6 }}
              />
            ) : (
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '20px 0' }}>
                Not provided
              </div>
            )}
            {aadharUrl && (
              <a
                href={aadharUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${styles.fileBtn} ${styles.fileAadhar}`}
                style={{ marginTop: 8, width: '100%', justifyContent: 'center' }}
              >
                <ExternalLink size={12} /> Download Aadhaar
              </a>
            )}
          </div>
        </div>

        {isApprovedMember && stateSummary && renewalPreview && (
          <div
            style={{
              border: '1px solid var(--border-subtle)',
              borderRadius: 10,
              padding: 14,
              marginBottom: 16,
              background: hasPendingRenewal ? 'var(--status-warning-bg)' : 'var(--bg-subtle)',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <RefreshCw size={15} />
                {hasPendingRenewal
                  ? 'Pending Renewal Payment Request'
                  : 'Membership Validity & Renewal'}
              </strong>
              <span
                className={`${styles.statusBadge} ${
                  stateSummary.state === 'active'
                    ? styles.statusActive
                    : stateSummary.state === 'inactive'
                    ? styles.statusInactive
                    : styles.statusPending
                }`}
              >
                {stateSummary.label}
              </span>
            </div>

            <div className={styles.formGrid} style={{ marginBottom: 12 }}>
              <div>
                <label>Current Valid Until</label>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  {formatLongDate(member.expires_at)}
                </div>
              </div>
              <div>
                <label>Renewal History</label>
                <div style={{ fontSize: '0.85rem' }}>
                  {member.renewal_count || 0} renewal(s)
                  {member.last_renewed_at ? ` • Last: ${formatDate(member.last_renewed_at)}` : ''}
                </div>
              </div>
            </div>

            {member.renewal_payment_path && (
              <div
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 8,
                  padding: 10,
                  background: 'var(--bg-surface)',
                  marginBottom: 12,
                }}
              >
                <label>
                  Renewal Payment Proof (
                  {Number(member.renewal_plan_years) === 10 ? '10 Years / ₹1,000' : '1 Year / ₹250'})
                </label>
                {renewalPaymentUrl ? (
                  isRenewalPdf ? (
                    <div style={{ padding: '12px 0' }}>
                      <FileText size={22} /> PDF Renewal Proof
                    </div>
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={renewalPaymentUrl}
                      alt="Renewal payment screenshot"
                      style={{ width: '100%', maxHeight: 180, objectFit: 'contain', borderRadius: 6 }}
                    />
                  )
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Loading renewal proof…</div>
                )}
                {renewalPaymentUrl && (
                  <a
                    href={renewalPaymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${styles.fileBtn} ${styles.fileCard}`}
                    style={{ marginTop: 8, justifyContent: 'center' }}
                  >
                    <ExternalLink size={12} /> Open Renewal Screenshot
                  </a>
                )}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              {MEMBERSHIP_PLANS.map((plan) => (
                <label
                  key={plan.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 6,
                    padding: '6px 10px',
                    margin: 0,
                  }}
                >
                  <input
                    type="radio"
                    name="adminRenewalPlan"
                    checked={renewalPlanId === plan.id}
                    onChange={() => setRenewalPlanId(plan.id)}
                  />
                  <span>
                    {plan.title} (₹{plan.amount.toLocaleString('en-IN')})
                  </span>
                </label>
              ))}
              <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                New expiry: <strong>{formatLongDate(renewalPreview.expiresAt)}</strong>
              </span>
            </div>

            {(member.renewal_reminder_30d_sent_at || member.renewal_reminder_expired_sent_at) && (
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: 8 }}>
                {member.renewal_reminder_expired_sent_at
                  ? `Expired reminder sent: ${formatDate(member.renewal_reminder_expired_sent_at)}`
                  : `Expiring-soon reminder sent: ${formatDate(member.renewal_reminder_30d_sent_at)}`}
              </div>
            )}
          </div>
        )}

        {rejectMode && (
          <div style={{ marginBottom: 16 }}>
            <label htmlFor="rejectionReasonInput">
              {hasPendingRenewal
                ? 'Renewal Rejection Reason (sent to member)'
                : 'Rejection Reason (sent to applicant)'}
            </label>
            <textarea
              id="rejectionReasonInput"
              placeholder="e.g. UTR number not visible, amount mismatch, or blurry screenshot"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
            />
          </div>
        )}

        <div className={styles.modalActions} style={{ flexWrap: 'wrap' }}>
          <button type="button" className={styles.btnCancel} onClick={onClose} disabled={submitting}>
            Close
          </button>

          <button
            type="button"
            className={styles.btnCancel}
            disabled={submitting}
            onClick={handleRetryEmail}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Mail size={14} /> Retry Email
          </button>

          {isApprovedMember &&
            onSendRenewalReminder &&
            !hasPendingRenewal &&
            !rejectMode &&
            Boolean(member.email) &&
            (stateSummary?.isExpired ||
              stateSummary?.isExpiringSoon ||
              stateSummary?.isInactive) && (
              <button
                type="button"
                className={styles.btnCancel}
                disabled={submitting}
                onClick={handleSendReminder}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Mail size={14} /> Send Renewal Reminder
              </button>
            )}

          {!isApprovedMember && !rejectMode && (
            <button
              type="button"
              className={styles.btnConfirmDelete}
              disabled={submitting}
              onClick={() => setRejectMode(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <XCircle size={15} /> Reject Payment
            </button>
          )}

          {hasPendingRenewal && !rejectMode && (
            <button
              type="button"
              className={styles.btnConfirmDelete}
              disabled={submitting}
              onClick={() => setRejectMode(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <XCircle size={15} /> Reject Renewal
            </button>
          )}

          {rejectMode && (
            <button
              type="button"
              className={styles.btnConfirmDelete}
              disabled={submitting || rejectionReason.trim().length < 3}
              onClick={hasPendingRenewal ? handleRenewReject : handleReject}
            >
              {submitting ? 'Rejecting…' : 'Confirm Reject & Notify'}
            </button>
          )}

          {!isApprovedMember && !rejectMode && (
            <button
              type="button"
              className={styles.btnSave}
              disabled={submitting}
              onClick={handleApprove}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <CheckCircle2 size={15} />
              {submitting ? 'Approving & Generating Card…' : 'Approve Payment & Issue Card'}
            </button>
          )}

          {isApprovedMember && !rejectMode && (
            <button
              type="button"
              className={styles.btnSave}
              disabled={submitting}
              onClick={handleRenewApprove}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <RefreshCw size={15} />
              {submitting
                ? 'Renewing & Generating Card…'
                : hasPendingRenewal
                ? 'Verify & Renew Card'
                : stateSummary?.state === 'inactive'
                ? 'Reactivate & Renew Card'
                : 'Renew & Re-issue Card'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
