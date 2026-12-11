'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type UseFormRegisterReturn,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Upload, X, ArrowRight, Check } from 'lucide-react';
import { CONFIG, resolveMembershipPlan } from '@/lib/config';
import { CustomSelect, type SelectOption } from '@/components/ui/CustomSelect';
import { EmailOtpVerification } from './EmailOtpVerification';
import {
  registrationSchema,
  type RegistrationFormValues,
} from '@/lib/validators/registration';
import {
  compressAadhar,
  compressPaymentProof,
  compressSelfie,
} from '@/lib/utils/compress-image';
import type { PaymentFileInfo } from './RegistrationStepPayment';
import styles from './RegistrationForm.module.css';

const RegistrationStepPayment = dynamic(
  () => import('./RegistrationStepPayment').then((m) => m.RegistrationStepPayment),
  { ssr: false }
);

const RegistrationStepReview = dynamic(
  () => import('./RegistrationStepReview').then((m) => m.RegistrationStepReview),
  { ssr: false }
);

const GENDER_OPTIONS: SelectOption[] = [
  { value: 'Male', label: 'Male' },
  { value: 'Female', label: 'Female' },
  { value: 'Other', label: 'Other' },
];

const RELATION_OPTIONS: SelectOption[] = [
  { value: 'Self', label: 'Self' },
  { value: 'Wife', label: 'Wife' },
  { value: 'Daughter', label: 'Daughter' },
  { value: 'Mother', label: 'Mother' },
  { value: 'Father', label: 'Father' },
  { value: 'Sister', label: 'Sister' },
  { value: 'Brother', label: 'Brother' },
  { value: 'Son', label: 'Son' },
];

function EmailOtpField({
  control,
  emailError,
  registerEmail,
  onTriggerEmailValidation,
  emailVerifiedToken,
  verifiedEmail,
  onVerified,
  onResetVerification,
  externalError,
}: {
  control: Control<RegistrationFormValues>;
  emailError?: string;
  registerEmail: UseFormRegisterReturn;
  onTriggerEmailValidation: () => Promise<boolean>;
  emailVerifiedToken: string | null;
  verifiedEmail: string | null;
  onVerified: (token: string, vEmail: string) => void;
  onResetVerification: () => void;
  externalError?: string | null;
}) {
  const [email, fullName] = useWatch({ control, name: ['email', 'fullName'] });
  const normalized = String(email || '').trim().toLowerCase();
  const isEmailVerified = Boolean(
    emailVerifiedToken && verifiedEmail && verifiedEmail === normalized
  );

  return (
    <EmailOtpVerification
      emailValue={String(email || '')}
      fullNameValue={String(fullName || '')}
      emailError={emailError}
      registerEmail={registerEmail}
      onTriggerEmailValidation={onTriggerEmailValidation}
      isEmailVerified={isEmailVerified}
      onVerified={onVerified}
      onResetVerification={onResetVerification}
      externalError={externalError}
    />
  );
}

function generateApplicationId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 6; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `APP${CONFIG.YEAR_PREFIX}-${rand}`;
}

export function RegistrationForm() {
  const cardTopRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const aadharInputRef = useRef<HTMLInputElement>(null);
  const selfieInputRef = useRef<HTMLInputElement>(null);
  const paymentInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progressMsg, setProgressMsg] = useState('Processing…');
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [emailVerifiedToken, setEmailVerifiedToken] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [otpGateError, setOtpGateError] = useState<string | null>(null);

  const [aadharPreview, setAadharPreview] = useState<string | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [paymentPreview, setPaymentPreview] = useState<string | null>(null);
  const [paymentFileInfo, setPaymentFileInfo] = useState<PaymentFileInfo | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    trigger,
    formState: { errors },
  } = useForm<RegistrationFormValues>({
    resolver: zodResolver(registrationSchema),
    mode: 'onBlur',
    defaultValues: {
      fullName: '',
      gender: '',
      relation: '',
      mobile: '',
      email: '',
      address: '',
      anyQuery: '',
      hospitalName: '',
      doctorName: '',
      membershipPlan: '1_year',
      paymentConfirmed: false,
      consent: false,
    },
  });

  const checkEmailVerified = () => {
    const normalized = String(getValues('email') || '').trim().toLowerCase();
    return Boolean(emailVerifiedToken && verifiedEmail && verifiedEmail === normalized);
  };

  const scrollToTop = () => {
    cardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleImageChange =
    (field: 'aadharPhoto' | 'selfiePhoto', setPreview: (url: string | null) => void) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0] || null;
      setValue(field, file, { shouldValidate: true });
      if (!file) {
        setPreview(null);
        return;
      }
      // Pre-compress immediately in background so Submit takes 0ms for compression
      if (field === 'selfiePhoto') {
        void compressSelfie(file).catch(() => {});
      } else {
        void compressAadhar(file).catch(() => {});
      }
      setPreview(URL.createObjectURL(file));
    };

  useEffect(() => {
    return () => {
      if (aadharPreview?.startsWith('blob:')) URL.revokeObjectURL(aadharPreview);
    };
  }, [aadharPreview]);

  useEffect(() => {
    return () => {
      if (selfiePreview?.startsWith('blob:')) URL.revokeObjectURL(selfiePreview);
    };
  }, [selfiePreview]);

  useEffect(() => {
    return () => {
      if (paymentPreview?.startsWith('blob:')) URL.revokeObjectURL(paymentPreview);
    };
  }, [paymentPreview]);

  const handlePaymentFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setValue('paymentScreenshot', file, { shouldValidate: true });
    if (!file) {
      setPaymentPreview(null);
      setPaymentFileInfo(null);
      return;
    }

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    setPaymentFileInfo({
      name: file.name,
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
      isPdf,
    });

    if (isPdf) {
      setPaymentPreview(null);
    } else {
      void compressPaymentProof(file).catch(() => {});
      setPaymentPreview(URL.createObjectURL(file));
    }
  };

  const clearFile = (
    field: 'aadharPhoto' | 'selfiePhoto' | 'paymentScreenshot',
    setPreview: (url: string | null) => void,
    inputRef: React.RefObject<HTMLInputElement | null>
  ) => {
    setValue(field, null, { shouldValidate: true });
    setPreview(null);
    if (field === 'paymentScreenshot') setPaymentFileInfo(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const goToStep2 = async () => {
    setGlobalError(null);
    const valid = await trigger([
      'fullName',
      'gender',
      'age',
      'relation',
      'mobile',
      'email',
      'address',
      'hospitalName',
      'doctorName',
      'aadharPhoto',
      'selfiePhoto',
    ]);
    if (!valid) {
      setGlobalError('Please complete all required personal & document fields before continuing.');
      return;
    }
    if (!checkEmailVerified()) {
      setOtpGateError('Please verify your email address with the 6-digit OTP first.');
      setGlobalError('Please verify your email address via OTP before continuing to payment.');
      return;
    }
    setOtpGateError(null);
    setStep(2);
    scrollToTop();
  };

  const goToStep3 = async () => {
    setGlobalError(null);
    const valid = await trigger(['membershipPlan', 'paymentScreenshot', 'paymentConfirmed']);
    if (!valid) {
      const feeStr = resolveMembershipPlan(getValues('membershipPlan')).amount.toLocaleString('en-IN');
      setGlobalError(
        `Please upload your ₹${feeStr} payment screenshot and confirm the payment checkbox.`
      );
      return;
    }
    setStep(3);
    scrollToTop();
  };

  useEffect(() => {
    if (globalError) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [globalError]);

  const onInvalid = () => {
    setGlobalError('Please confirm the final declaration checkbox before submitting.');
  };

  const onSubmit = async (data: RegistrationFormValues) => {
    if (isSubmitting) return;
    if (!emailVerifiedToken || !checkEmailVerified()) {
      setGlobalError('Your email verification is missing or expired. Please verify via OTP on Step 1.');
      setStep(1);
      return;
    }
    setIsSubmitting(true);
    setGlobalError(null);

    try {
      const applicationId = generateApplicationId();

      setProgressMsg('Submitting your application…');

      const paymentFile = data.paymentScreenshot as File;
      const isPaymentPdf =
        paymentFile.type === 'application/pdf' || /\.pdf$/i.test(paymentFile.name);

      const [selfieBlob, aadharBlob, paymentBlob] = await Promise.all([
        compressSelfie(data.selfiePhoto as File),
        data.aadharPhoto instanceof File
          ? compressAadhar(data.aadharPhoto as File)
          : Promise.resolve<Blob | null>(null),
        isPaymentPdf ? Promise.resolve<Blob>(paymentFile) : compressPaymentProof(paymentFile),
      ]);

      const paymentContentType = isPaymentPdf ? 'application/pdf' : 'image/jpeg';
      const paymentExt = isPaymentPdf ? 'pdf' : 'jpg';
      const totalBytes = selfieBlob.size + (aadharBlob?.size || 0) + paymentBlob.size;

      let res: Response;
      // Fast single-request multipart submit when total payload fits comfortably under Vercel's 4.5MB limit
      if (totalBytes <= 3.5 * 1024 * 1024) {
        const fd = new FormData();
        fd.append('applicationId', applicationId);
        fd.append('fullName', data.fullName);
        fd.append('gender', data.gender);
        fd.append('age', String(data.age));
        fd.append('relation', data.relation);
        fd.append('mobile', data.mobile);
        fd.append('email', data.email);
        fd.append('emailVerifiedToken', emailVerifiedToken);
        fd.append('address', data.address);
        fd.append('anyQuery', data.anyQuery || '');
        fd.append('hospitalName', data.hospitalName || '');
        fd.append('doctorName', data.doctorName || '');
        fd.append('membershipPlan', data.membershipPlan);
        fd.append('paymentConfirmed', String(data.paymentConfirmed));
        fd.append('consent', String(data.consent));
        fd.append('paymentExt', paymentExt);
        fd.append('selfieFile', new File([selfieBlob], 'selfie.jpg', { type: 'image/jpeg' }));
        if (aadharBlob) {
          fd.append('aadharFile', new File([aadharBlob], 'aadhar.jpg', { type: 'image/jpeg' }));
        }
        fd.append(
          'paymentFile',
          new File([paymentBlob], `payment.${paymentExt}`, { type: paymentContentType })
        );

        res = await fetch('/api/v1/applications/submit', {
          method: 'POST',
          body: fd,
        });
      } else {
        // Fallback for large (>3.5MB) payment PDFs: parallel uploads then JSON submit
        const { uploadAadhar, uploadPaymentScreenshot, uploadSelfie } = await import(
          '@/lib/utils/upload-files'
        );
        const [selfiePath, aadharPath, paymentScreenshotPath] = await Promise.all([
          uploadSelfie(applicationId, selfieBlob),
          aadharBlob ? uploadAadhar(applicationId, aadharBlob) : Promise.resolve<string | null>(null),
          uploadPaymentScreenshot(applicationId, paymentBlob, paymentContentType, paymentExt),
        ]);

        res = await fetch('/api/v1/applications/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            applicationId,
            fullName: data.fullName,
            gender: data.gender,
            age: data.age,
            relation: data.relation,
            mobile: data.mobile,
            email: data.email,
            emailVerifiedToken,
            address: data.address,
            anyQuery: data.anyQuery || '',
            hospitalName: data.hospitalName || '',
            doctorName: data.doctorName || '',
            membershipPlan: data.membershipPlan,
            aadharPath,
            selfiePath,
            paymentScreenshotPath,
            paymentConfirmed: data.paymentConfirmed,
            consent: data.consent,
          }),
        });
      }

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        success?: boolean;
        code?: string;
        message?: string;
        error?: string;
        emailSent?: boolean;
      };

      if (!res.ok || (!payload.ok && !payload.success)) {
        if (
          payload.code === 'VERIFICATION_EXPIRED' ||
          payload.code === 'VERIFICATION_ALREADY_USED' ||
          payload.code === 'INVALID_VERIFICATION' ||
          payload.code === 'EMAIL_MISMATCH'
        ) {
          setEmailVerifiedToken(null);
          setVerifiedEmail(null);
          setOtpGateError(payload.message || payload.error || 'Please verify your email again.');
          setStep(1);
        }
        throw new Error(payload.message || payload.error || 'Application submission failed');
      }

      const submittedPlan = resolveMembershipPlan(data.membershipPlan);
      const params = new URLSearchParams({
        appId: applicationId,
        name: data.fullName,
        email: data.email,
        emailStatus: payload.emailSent ? 'sent' : 'failed',
        amount: String(submittedPlan.amount),
        years: String(submittedPlan.durationYears),
      });
      const successUrl = new URL(`/success?${params.toString()}`, window.location.origin);
      window.location.assign(successUrl.toString());
    } catch (err) {
      console.error('Submission error:', err);
      const message = err instanceof Error ? err.message : String(err);
      setGlobalError(
        `We couldn't submit your application (${message}). Please try again or call our helpline at 8328605200.`
      );
      setIsSubmitting(false);
    }
  };

  return (
    <section
      id="register"
      ref={cardTopRef}
      className={styles.formContainer}
      aria-label="Membership registration form"
    >
      <div className={styles.formCard}>
        {/* Timeline Progress Indicator */}
        <div className={styles.stepperBar} aria-label="Registration progress">
          <div className={styles.stepperTrack}>
            <div
              className={`${styles.stepNode} ${
                step === 1 ? styles.stepNodeActive : styles.stepNodeDone
              }`}
            >
              <div className={styles.stepCircle}>
                {step > 1 ? <Check size={16} aria-hidden="true" /> : '1'}
              </div>
              <div className={styles.stepLabelWrap}>
                <span className={styles.stepSubLabel}>Step 1</span>
                <span className={styles.stepTitle}>Personal Info</span>
              </div>
            </div>

            <div
              className={`${styles.stepConnector} ${step > 1 ? styles.stepConnectorDone : ''}`}
            />

            <div
              className={`${styles.stepNode} ${
                step === 2 ? styles.stepNodeActive : step > 2 ? styles.stepNodeDone : ''
              }`}
            >
              <div className={styles.stepCircle}>
                {step > 2 ? <Check size={16} aria-hidden="true" /> : '2'}
              </div>
              <div className={styles.stepLabelWrap}>
                <span className={styles.stepSubLabel}>Step 2</span>
                <span className={styles.stepTitle}>UPI Payment</span>
              </div>
            </div>

            <div
              className={`${styles.stepConnector} ${step > 2 ? styles.stepConnectorDone : ''}`}
            />

            <div className={`${styles.stepNode} ${step === 3 ? styles.stepNodeActive : ''}`}>
              <div className={styles.stepCircle}>3</div>
              <div className={styles.stepLabelWrap}>
                <span className={styles.stepSubLabel}>Step 3</span>
                <span className={styles.stepTitle}>Review &amp; Submit</span>
              </div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate>
          {/* ================================================================
              STEP 1: PERSONAL INFORMATION
              ================================================================ */}
          {step === 1 && (
            <div className={styles.stepPanel}>
              <div className={styles.formHeader}>
                <h2>Step 1 — Tell Us About the Member</h2>
                <p>
                  Fields marked with <span className={styles.req}>*</span> are required
                </p>
              </div>

              <div className={styles.formSection}>
                <div className={styles.sectionTitle}>
                  <span className={styles.sectionNum}>1</span> Personal Information
                </div>
                <div className={styles.formRow4}>
                  <div className={styles.formGroup}>
                    <label htmlFor="fullName">
                      Full Name <span className={styles.req}>*</span>
                    </label>
                    <input
                      id="fullName"
                      type="text"
                      autoComplete="name"
                      placeholder="Enter full name"
                      aria-invalid={Boolean(errors.fullName)}
                      className={errors.fullName ? styles.inputError : ''}
                      {...register('fullName')}
                    />
                    <span className={styles.errorMsg} role="alert">
                      {errors.fullName?.message || ''}
                    </span>
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="gender">
                      Gender <span className={styles.req}>*</span>
                    </label>
                    <Controller
                      name="gender"
                      control={control}
                      render={({ field }) => (
                        <CustomSelect
                          id="gender"
                          value={field.value}
                          options={GENDER_OPTIONS}
                          placeholder="Select gender"
                          hasError={Boolean(errors.gender)}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                        />
                      )}
                    />
                    <span className={styles.errorMsg} role="alert">
                      {errors.gender?.message || ''}
                    </span>
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="age">
                      Age <span className={styles.req}>*</span>
                    </label>
                    <input
                      id="age"
                      type="number"
                      placeholder="Years"
                      min={1}
                      max={120}
                      aria-invalid={Boolean(errors.age)}
                      className={errors.age ? styles.inputError : ''}
                      {...register('age', { valueAsNumber: true })}
                    />
                    <span className={styles.errorMsg} role="alert">
                      {errors.age?.message || ''}
                    </span>
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="relation">
                      Relation to Patient <span className={styles.req}>*</span>
                    </label>
                    <Controller
                      name="relation"
                      control={control}
                      render={({ field }) => (
                        <CustomSelect
                          id="relation"
                          value={field.value}
                          options={RELATION_OPTIONS}
                          placeholder="Select relation"
                          hasError={Boolean(errors.relation)}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                        />
                      )}
                    />
                    <span className={styles.errorMsg} role="alert">
                      {errors.relation?.message || ''}
                    </span>
                  </div>
                </div>
              </div>

              <div className={styles.splitGrid}>
                <div className={styles.splitLeft}>
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionNum}>2</span> Contact Details
                  </div>
                  <div className={styles.formRow}>
                    <div className={styles.formGroup}>
                      <label htmlFor="mobile">
                        Mobile Number <span className={styles.req}>*</span>
                      </label>
                      <input
                        id="mobile"
                        type="tel"
                        autoComplete="tel"
                        placeholder="10-digit mobile number"
                        maxLength={10}
                        aria-invalid={Boolean(errors.mobile)}
                        className={errors.mobile ? styles.inputError : ''}
                        {...register('mobile')}
                      />
                      <span className={styles.errorMsg} role="alert">
                        {errors.mobile?.message || ''}
                      </span>
                    </div>
                    <EmailOtpField
                      control={control}
                      emailError={errors.email?.message}
                      registerEmail={register('email')}
                      onTriggerEmailValidation={() => trigger('email')}
                      emailVerifiedToken={emailVerifiedToken}
                      verifiedEmail={verifiedEmail}
                      onVerified={(token, vEmail) => {
                        setEmailVerifiedToken(token);
                        setVerifiedEmail(vEmail);
                        setOtpGateError(null);
                        setGlobalError(null);
                      }}
                      onResetVerification={() => {
                        setEmailVerifiedToken(null);
                        setVerifiedEmail(null);
                      }}
                      externalError={otpGateError}
                    />
                  </div>

                  <div className={styles.formRow}>
                    <div className={styles.formGroup}>
                      <label htmlFor="address">
                        Full Address <span className={styles.req}>*</span>
                      </label>
                      <textarea
                        id="address"
                        rows={2}
                        autoComplete="street-address"
                        placeholder="House/Flat No., Street, Area, City, Pincode"
                        aria-invalid={Boolean(errors.address)}
                        className={errors.address ? styles.inputError : ''}
                        {...register('address')}
                      />
                      <span className={styles.errorMsg} role="alert">
                        {errors.address?.message || ''}
                      </span>
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="anyQuery">Questions or Support Needed (optional)</label>
                      <textarea
                        id="anyQuery"
                        rows={2}
                        maxLength={500}
                        placeholder="Let us know if you have any questions or need help with something specific"
                        {...register('anyQuery')}
                      />
                      <span className={styles.errorMsg} />
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <div className={styles.formGroup}>
                      <label htmlFor="hospitalName">Hospital Name (optional)</label>
                      <input
                        id="hospitalName"
                        type="text"
                        maxLength={150}
                        placeholder="Current or preferred hospital"
                        {...register('hospitalName')}
                      />
                      <span className={styles.errorMsg} role="alert">
                        {errors.hospitalName?.message || ''}
                      </span>
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="doctorName">Doctor Name (optional)</label>
                      <input
                        id="doctorName"
                        type="text"
                        maxLength={150}
                        placeholder="Consulting doctor name"
                        {...register('doctorName')}
                      />
                      <span className={styles.errorMsg} role="alert">
                        {errors.doctorName?.message || ''}
                      </span>
                    </div>
                  </div>
                </div>

                <div className={styles.splitRight}>
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionNum}>3</span> Photo Documents
                  </div>
                  <div className={`${styles.formRow} ${styles.uploadRow}`}>
                    <div className={`${styles.formGroup} ${styles.uploadGroup}`}>
                      <label htmlFor="aadharPhoto">Aadhaar Photo (optional)</label>
                      <div className={`${styles.uploadBox} ${aadharPreview ? styles.hasFile : ''}`}>
                        <input
                          ref={aadharInputRef}
                          type="file"
                          id="aadharPhoto"
                          accept="image/*"
                          className={styles.fileInput}
                          onChange={handleImageChange('aadharPhoto', setAadharPreview)}
                        />
                        {!aadharPreview ? (
                          <div className={styles.uploadPlaceholder}>
                            <div className={styles.uploadIconWrap}>
                              <Upload size={18} aria-hidden="true" />
                            </div>
                            <div className={styles.uploadText}>Upload Aadhaar</div>
                            <div className={styles.uploadHint}>JPG, PNG, WebP • 10MB</div>
                          </div>
                        ) : (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={aadharPreview}
                              alt="Aadhaar preview"
                              className={styles.uploadPreview}
                            />
                            <button
                              type="button"
                              className={styles.clearFileBtn}
                              onClick={() =>
                                clearFile('aadharPhoto', setAadharPreview, aadharInputRef)
                              }
                            >
                              <X size={13} /> Remove
                            </button>
                          </>
                        )}
                      </div>
                      <span className={styles.errorMsg} role="alert">
                        {(errors.aadharPhoto?.message as string) || ''}
                      </span>
                    </div>

                    <div className={`${styles.formGroup} ${styles.uploadGroup}`}>
                      <label htmlFor="selfiePhoto">
                        Passport Photo <span className={styles.req}>*</span>
                      </label>
                      <div className={`${styles.uploadBox} ${selfiePreview ? styles.hasFile : ''}`}>
                        <input
                          ref={selfieInputRef}
                          type="file"
                          id="selfiePhoto"
                          accept="image/*"
                          className={styles.fileInput}
                          onChange={handleImageChange('selfiePhoto', setSelfiePreview)}
                        />
                        {!selfiePreview ? (
                          <div className={styles.uploadPlaceholder}>
                            <div className={styles.uploadIconWrap}>
                              <Upload size={18} aria-hidden="true" />
                            </div>
                            <div className={styles.uploadText}>Upload Passport</div>
                            <div className={styles.uploadHint}>For card • Max 10MB</div>
                          </div>
                        ) : (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={selfiePreview}
                              alt="Passport preview"
                              className={styles.uploadPreview}
                            />
                            <button
                              type="button"
                              className={styles.clearFileBtn}
                              onClick={() =>
                                clearFile('selfiePhoto', setSelfiePreview, selfieInputRef)
                              }
                            >
                              <X size={13} /> Remove
                            </button>
                          </>
                        )}
                      </div>
                      <span className={styles.errorMsg} role="alert">
                        {(errors.selfiePhoto?.message as string) || ''}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.actionBar}>
                <span style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>
                  Next step: Choose 1-Year (₹250) or 10-Year (₹1,000) plan, pay via UPI, and upload screenshot.
                </span>
                <div className={styles.navBtns}>
                  <button type="button" className={styles.submitBtn} onClick={goToStep2}>
                    <span>Continue to Payment</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              STEP 2: UPI PAYMENT (Lazy-loaded on step transition)
              ================================================================ */}
          {step === 2 && (
            <RegistrationStepPayment
              control={control}
              register={register}
              setValue={setValue}
              errors={errors}
              paymentPreview={paymentPreview}
              paymentFileInfo={paymentFileInfo}
              paymentInputRef={paymentInputRef}
              onPaymentFileChange={handlePaymentFileChange}
              onClearPayment={() => clearFile('paymentScreenshot', setPaymentPreview, paymentInputRef)}
              onBack={() => {
                setGlobalError(null);
                setStep(1);
                scrollToTop();
              }}
              onNext={goToStep3}
            />
          )}

          {/* ================================================================
              STEP 3: REVIEW & SUBMIT (Lazy-loaded on step transition)
              ================================================================ */}
          {step === 3 && (
            <RegistrationStepReview
              values={getValues()}
              isEmailVerified={checkEmailVerified()}
              selfiePreview={selfiePreview}
              aadharPreview={aadharPreview}
              paymentPreview={paymentPreview}
              paymentFileInfo={paymentFileInfo}
              isSubmitting={isSubmitting}
              progressMsg={progressMsg}
              register={register}
              errors={errors}
              onEditStep={(target) => setStep(target)}
              onBack={() => {
                setGlobalError(null);
                setStep(2);
                scrollToTop();
              }}
            />
          )}
        </form>

        {globalError && (
          <div ref={errorRef} className={styles.globalError} role="alert">
            {globalError}
          </div>
        )}
      </div>
    </section>
  );
}
