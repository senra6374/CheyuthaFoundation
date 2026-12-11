'use client';

import { useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormSetValue,
} from 'react-hook-form';
import { ArrowLeft, ArrowRight, Check, Copy, FileText, Upload, X } from 'lucide-react';
import { CONFIG, MEMBERSHIP_PLANS, resolveMembershipPlan } from '@/lib/config';
import type { RegistrationFormValues } from '@/lib/validators/registration';
import styles from './RegistrationForm.module.css';

const SUPPORTED_UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM'];

export interface PaymentFileInfo {
  name: string;
  sizeKb: number;
  isPdf: boolean;
}

interface RegistrationStepPaymentProps {
  control: Control<RegistrationFormValues>;
  register: UseFormRegister<RegistrationFormValues>;
  setValue: UseFormSetValue<RegistrationFormValues>;
  errors: FieldErrors<RegistrationFormValues>;
  paymentPreview: string | null;
  paymentFileInfo: PaymentFileInfo | null;
  paymentInputRef: React.RefObject<HTMLInputElement | null>;
  onPaymentFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClearPayment: () => void;
  onBack: () => void;
  onNext: () => void;
}

export function RegistrationStepPayment({
  control,
  register,
  setValue,
  errors,
  paymentPreview,
  paymentFileInfo,
  paymentInputRef,
  onPaymentFileChange,
  onClearPayment,
  onBack,
  onNext,
}: RegistrationStepPaymentProps) {
  const [copiedUpi, setCopiedUpi] = useState(false);
  const membershipPlan = useWatch({ control, name: 'membershipPlan' });
  const selectedPlan = resolveMembershipPlan(membershipPlan);
  const formattedFee = selectedPlan.amount.toLocaleString('en-IN');

  const upiUri = `upi://pay?pa=${encodeURIComponent(CONFIG.UPI_ID)}&pn=${encodeURIComponent(
    CONFIG.UPI_PAYEE_NAME
  )}&am=${selectedPlan.amount}&cu=INR&tn=${encodeURIComponent(
    `Cheyutha ${selectedPlan.shortLabel} Membership`
  )}`;

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(CONFIG.UPI_ID);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className={styles.stepPanel}>
      <div className={styles.formHeader}>
        <h2>
          Step 2 — Choose Plan &amp; UPI Payment (₹{formattedFee} / {selectedPlan.shortLabel})
        </h2>
        <p>Select your membership validity, pay via QR or UPI ID, and upload payment proof</p>
      </div>

      <div className={styles.paymentGrid}>
        <div className={`${styles.paymentCol} ${styles.paymentColLeft}`}>
          <div className={styles.planSelectorWrap}>
            <span className={styles.upiLabel}>Select Membership Plan</span>
            <div className={styles.planGrid} role="radiogroup" aria-label="Membership plan">
              {MEMBERSHIP_PLANS.map((plan) => {
                const isSelected = selectedPlan.id === plan.id;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`${styles.planCard} ${isSelected ? styles.planCardActive : ''}`}
                    onClick={() => setValue('membershipPlan', plan.id, { shouldValidate: true })}
                  >
                    <div className={styles.planTopRow}>
                      <span className={styles.planTitle}>{plan.title}</span>
                      <span className={styles.planPrice}>₹{plan.amount.toLocaleString('en-IN')}</span>
                    </div>
                    <span className={styles.planSub}>{plan.subtitle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={styles.feeBanner}>
            <div>
              <div className={styles.feeLabel}>Membership Fee ({selectedPlan.shortLabel} Validity)</div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                ₹{formattedFee} per person • Manual admin verification
              </div>
            </div>
            <div className={styles.feeAmount}>₹{formattedFee}</div>
          </div>

          <div className={styles.qrCard}>
            <div className={styles.qrFrame}>
              {CONFIG.UPI_QR_IMAGE_URL ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={CONFIG.UPI_QR_IMAGE_URL}
                  alt="Official Cheyutha Foundation UPI QR Code"
                  className={styles.qrStaticImg}
                />
              ) : (
                <QRCodeCanvas
                  value={upiUri}
                  size={146}
                  fgColor="#0B4F5C"
                  bgColor="#FFFFFF"
                  level="M"
                />
              )}
            </div>

            <div className={styles.upiDetails}>
              <span className={styles.upiLabel}>Official UPI ID</span>
              <div className={styles.upiIdBox}>
                <code className={styles.upiIdCode}>{CONFIG.UPI_ID}</code>
                <button type="button" className={styles.copyBtn} onClick={handleCopyUpi}>
                  {copiedUpi ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <span className={styles.upiLabel} style={{ marginTop: 6 }}>
                Supported UPI Apps
              </span>
              <div className={styles.upiAppsRow}>
                {SUPPORTED_UPI_APPS.map((app) => (
                  <span key={app} className={styles.upiAppBadge}>
                    {app}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <ol className={styles.instructionsList}>
            <li>Open Google Pay, PhonePe, Paytm, or BHIM on your phone.</li>
            <li>
              Scan the QR code above or send <strong>₹{formattedFee}</strong> to{' '}
              <strong>{CONFIG.UPI_ID}</strong>.
            </li>
            <li>
              Take a screenshot showing the <strong>successful status &amp; UTR / Transaction ID</strong>.
            </li>
            <li>Upload the screenshot on the right and confirm below.</li>
          </ol>
        </div>

        <div className={styles.paymentCol}>
          <div className={styles.sectionTitle}>
            <span className={styles.sectionNum}>4</span> Upload Payment Screenshot{' '}
            <span className={styles.req}>*</span>
          </div>

          <div
            className={`${styles.uploadBox} ${paymentFileInfo ? styles.hasFile : ''}`}
            style={{ minHeight: 210 }}
          >
            <input
              ref={paymentInputRef}
              type="file"
              id="paymentScreenshot"
              accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
              className={styles.fileInput}
              onChange={onPaymentFileChange}
            />
            {!paymentFileInfo ? (
              <div className={styles.uploadPlaceholder}>
                <div className={styles.uploadIconWrap}>
                  <Upload size={20} aria-hidden="true" />
                </div>
                <div className={styles.uploadText}>Click or tap to upload Payment Screenshot</div>
                <div className={styles.uploadHint}>
                  Compulsory • JPG, JPEG, PNG, WebP or PDF (max 10MB)
                </div>
              </div>
            ) : paymentFileInfo.isPdf ? (
              <>
                <div className={styles.pdfPreviewBadge}>
                  <FileText size={36} aria-hidden="true" />
                  <div className={styles.pdfFileName}>{paymentFileInfo.name}</div>
                  <div className={styles.fileMeta}>PDF Document • {paymentFileInfo.sizeKb} KB</div>
                </div>
                <button type="button" className={styles.clearFileBtn} onClick={onClearPayment}>
                  <X size={13} /> Replace
                </button>
              </>
            ) : (
              <>
                {paymentPreview && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={paymentPreview}
                    alt="Payment screenshot preview"
                    className={styles.uploadPreview}
                    style={{ height: 210 }}
                  />
                )}
                <button type="button" className={styles.clearFileBtn} onClick={onClearPayment}>
                  <X size={13} /> Replace
                </button>
              </>
            )}
          </div>

          {paymentFileInfo && (
            <div className={styles.fileMeta}>
              Uploaded: <strong>{paymentFileInfo.name}</strong> ({paymentFileInfo.sizeKb} KB)
            </div>
          )}

          <span className={styles.errorMsg} role="alert">
            {(errors.paymentScreenshot?.message as string) || ''}
          </span>

          <div style={{ marginTop: 4 }}>
            <label className={styles.checkboxLabel}>
              <input type="checkbox" {...register('paymentConfirmed')} />
              <span>
                I have completed the payment of ₹{formattedFee} ({selectedPlan.shortLabel}) and
                uploaded the payment screenshot. <span className={styles.req}>*</span>
              </span>
            </label>
            <span className={styles.errorMsg} role="alert">
              {errors.paymentConfirmed?.message || ''}
            </span>
          </div>
        </div>
      </div>

      <div className={styles.actionBar}>
        <button type="button" className={styles.backBtn} onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to Personal Info</span>
        </button>

        <div className={styles.navBtns}>
          <button type="button" className={styles.submitBtn} onClick={onNext}>
            <span>Continue to Review</span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
