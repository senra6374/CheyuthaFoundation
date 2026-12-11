'use client';

import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { ArrowLeft, Pencil, ShieldCheck } from 'lucide-react';
import { resolveMembershipPlan } from '@/lib/config';
import type { RegistrationFormValues } from '@/lib/validators/registration';
import type { PaymentFileInfo } from './RegistrationStepPayment';
import styles from './RegistrationForm.module.css';

interface RegistrationStepReviewProps {
  values: RegistrationFormValues;
  isEmailVerified: boolean;
  selfiePreview: string | null;
  aadharPreview: string | null;
  paymentPreview: string | null;
  paymentFileInfo: PaymentFileInfo | null;
  isSubmitting: boolean;
  progressMsg: string;
  register: UseFormRegister<RegistrationFormValues>;
  errors: FieldErrors<RegistrationFormValues>;
  onEditStep: (step: 1 | 2) => void;
  onBack: () => void;
}

export function RegistrationStepReview({
  values,
  isEmailVerified,
  selfiePreview,
  aadharPreview,
  paymentPreview,
  paymentFileInfo,
  isSubmitting,
  progressMsg,
  register,
  errors,
  onEditStep,
  onBack,
}: RegistrationStepReviewProps) {
  const selectedPlan = resolveMembershipPlan(values.membershipPlan);
  const formattedFee = selectedPlan.amount.toLocaleString('en-IN');

  return (
    <div className={styles.stepPanel}>
      <div className={styles.formHeader}>
        <h2>Step 3 — Review &amp; Submit Application</h2>
        <p>Verify your details before submitting for admin payment verification</p>
      </div>

      <div className={styles.reviewGrid}>
        <div className={styles.reviewCard}>
          <div className={styles.reviewHeader}>
            <h3>Personal &amp; Contact</h3>
            <button type="button" className={styles.editStepBtn} onClick={() => onEditStep(1)}>
              <Pencil size={12} /> Edit
            </button>
          </div>
          <div className={styles.reviewList}>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Full Name</span>
              <span className={styles.reviewVal}>{values.fullName}</span>
            </div>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Gender / Age</span>
              <span className={styles.reviewVal}>
                {values.gender} / {values.age} yrs
              </span>
            </div>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Relation</span>
              <span className={styles.reviewVal}>{values.relation}</span>
            </div>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Mobile</span>
              <span className={styles.reviewVal}>{values.mobile}</span>
            </div>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Email</span>
              <span className={styles.reviewVal}>
                {values.email}{' '}
                {isEmailVerified && <span className={styles.reviewVerifiedTag}>Verified</span>}
              </span>
            </div>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Address</span>
              <span className={styles.reviewVal}>{values.address}</span>
            </div>
            {values.hospitalName && (
              <div className={styles.reviewRow}>
                <span className={styles.reviewKey}>Hospital Name</span>
                <span className={styles.reviewVal}>{values.hospitalName}</span>
              </div>
            )}
            {values.doctorName && (
              <div className={styles.reviewRow}>
                <span className={styles.reviewKey}>Doctor Name</span>
                <span className={styles.reviewVal}>{values.doctorName}</span>
              </div>
            )}
            {values.anyQuery && (
              <div className={styles.reviewRow}>
                <span className={styles.reviewKey}>Query</span>
                <span className={styles.reviewVal}>{values.anyQuery}</span>
              </div>
            )}
          </div>
        </div>

        <div className={styles.reviewCard}>
          <div className={styles.reviewHeader}>
            <h3>Uploaded Documents</h3>
            <button type="button" className={styles.editStepBtn} onClick={() => onEditStep(1)}>
              <Pencil size={12} /> Edit
            </button>
          </div>
          <div className={styles.reviewThumbRow}>
            <div className={styles.reviewThumbBox}>
              <span>Passport Photo *</span>
              {selfiePreview && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={selfiePreview} alt="Passport preview" />
              )}
            </div>
            <div className={styles.reviewThumbBox}>
              <span>Aadhaar (Optional)</span>
              {aadharPreview ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={aadharPreview} alt="Aadhaar preview" />
              ) : (
                <div className={styles.fileMeta} style={{ padding: '28px 0', textAlign: 'center' }}>
                  Not provided
                </div>
              )}
            </div>
          </div>
        </div>

        <div className={styles.reviewCard}>
          <div className={styles.reviewHeader}>
            <h3>Membership &amp; Payment</h3>
            <button type="button" className={styles.editStepBtn} onClick={() => onEditStep(2)}>
              <Pencil size={12} /> Edit
            </button>
          </div>
          <div className={styles.reviewList}>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Membership Duration</span>
              <span className={styles.reviewVal}>{selectedPlan.shortLabel}</span>
            </div>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Membership Fee</span>
              <span className={styles.reviewVal}>₹{formattedFee}</span>
            </div>
            <div className={styles.reviewRow}>
              <span className={styles.reviewKey}>Payment Proof</span>
              <span className={styles.reviewVal}>{paymentFileInfo?.name || 'Uploaded'}</span>
            </div>
          </div>
          {paymentPreview ? (
            <div className={styles.reviewThumbBox}>
              <span>Payment Screenshot</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={paymentPreview} alt="Payment screenshot preview" />
            </div>
          ) : (
            <div className={styles.reviewThumbBox}>
              <span>Payment PDF</span>
              <div className={styles.fileMeta}>{paymentFileInfo?.name}</div>
            </div>
          )}
        </div>
      </div>

      <div className={styles.actionBar}>
        <div className={styles.consentWrap}>
          <label className={styles.checkboxLabel}>
            <input type="checkbox" id="consent" {...register('consent')} />
            <span>
              I confirm that the information provided is accurate and agree to the membership
              terms. <span className={styles.req}>*</span>
            </span>
          </label>
          <span className={styles.errorMsg} role="alert">
            {errors.consent?.message || ''}
          </span>
        </div>

        <div className={styles.navBtns}>
          <button type="button" className={styles.backBtn} disabled={isSubmitting} onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back</span>
          </button>
          <button type="submit" disabled={isSubmitting} className={styles.submitBtn}>
            {!isSubmitting ? (
              <>
                <ShieldCheck size={17} aria-hidden="true" />
                <span>Submit Membership Application</span>
              </>
            ) : (
              <span className={styles.btnLoader}>
                <span className={styles.spinner} /> <span>{progressMsg}</span>
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
