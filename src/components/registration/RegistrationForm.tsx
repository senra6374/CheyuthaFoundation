'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Upload,
  X,
  ArrowRight,
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Pencil,
  ShieldCheck,
} from 'lucide-react';
import { CONFIG, MEMBERSHIP_PLANS, resolveMembershipPlan } from '@/lib/config';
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
import {
  uploadAadhar,
  uploadPaymentScreenshot,
  uploadSelfie,
} from '@/lib/utils/upload-files';

const QRCodeCanvas = dynamic(
  () => import('qrcode.react').then((m) => m.QRCodeCanvas),
  { ssr: false }
);
import styles from './RegistrationForm.module.css';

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

const SUPPORTED_UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM'];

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
  const [copiedUpi, setCopiedUpi] = useState(false);

  const [emailVerifiedToken, setEmailVerifiedToken] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [otpGateError, setOtpGateError] = useState<string | null>(null);

  const [aadharPreview, setAadharPreview] = useState<string | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [paymentPreview, setPaymentPreview] = useState<string | null>(null);
  const [paymentFileInfo, setPaymentFileInfo] = useState<{
    name: string;
    sizeKb: number;
    isPdf: boolean;
  } | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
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

  const formValues = useWatch({ control });
  const selectedPlan = resolveMembershipPlan(formValues.membershipPlan);
  const formattedFee = selectedPlan.amount.toLocaleString('en-IN');
  const normalizedEmailInput = String(formValues.email || '').trim().toLowerCase();
  const isEmailVerified = Boolean(
    emailVerifiedToken && verifiedEmail && verifiedEmail === normalizedEmailInput
  );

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
    if (!isEmailVerified) {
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
      setGlobalError(
        `Please upload your ₹${formattedFee} payment screenshot and confirm the payment checkbox.`
      );
      return;
    }
    setStep(3);
    scrollToTop();
  };

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(CONFIG.UPI_ID);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Fallback ignored
    }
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
    if (!emailVerifiedToken || !isEmailVerified) {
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

  const upiUri = `upi://pay?pa=${encodeURIComponent(CONFIG.UPI_ID)}&pn=${encodeURIComponent(
    CONFIG.UPI_PAYEE_NAME
  )}&am=${selectedPlan.amount}&cu=INR&tn=${encodeURIComponent(
    `Cheyutha ${selectedPlan.shortLabel} Membership`
  )}`;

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
                    <EmailOtpVerification
                      emailValue={String(formValues.email || '')}
                      fullNameValue={String(formValues.fullName || '')}
                      emailError={errors.email?.message}
                      registerEmail={register('email')}
                      onTriggerEmailValidation={() => trigger('email')}
                      isEmailVerified={isEmailVerified}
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
              STEP 2: UPI PAYMENT
              ================================================================ */}
          {step === 2 && (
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
                            className={`${styles.planCard} ${
                              isSelected ? styles.planCardActive : ''
                            }`}
                            onClick={() =>
                              setValue('membershipPlan', plan.id, { shouldValidate: true })
                            }
                          >
                            <div className={styles.planTopRow}>
                              <span className={styles.planTitle}>{plan.title}</span>
                              <span className={styles.planPrice}>
                                ₹{plan.amount.toLocaleString('en-IN')}
                              </span>
                            </div>
                            <span className={styles.planSub}>{plan.subtitle}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={styles.feeBanner}>
                    <div>
                      <div className={styles.feeLabel}>
                        Membership Fee ({selectedPlan.shortLabel} Validity)
                      </div>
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
                      Take a screenshot showing the <strong>successful status &amp; UTR /
                      Transaction ID</strong>.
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
                    className={`${styles.uploadBox} ${
                      paymentFileInfo ? styles.hasFile : ''
                    }`}
                    style={{ minHeight: 210 }}
                  >
                    <input
                      ref={paymentInputRef}
                      type="file"
                      id="paymentScreenshot"
                      accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                      className={styles.fileInput}
                      onChange={handlePaymentFileChange}
                    />
                    {!paymentFileInfo ? (
                      <div className={styles.uploadPlaceholder}>
                        <div className={styles.uploadIconWrap}>
                          <Upload size={20} aria-hidden="true" />
                        </div>
                        <div className={styles.uploadText}>
                          Click or tap to upload Payment Screenshot
                        </div>
                        <div className={styles.uploadHint}>
                          Compulsory • JPG, JPEG, PNG, WebP or PDF (max 10MB)
                        </div>
                      </div>
                    ) : paymentFileInfo.isPdf ? (
                      <>
                        <div className={styles.pdfPreviewBadge}>
                          <FileText size={36} aria-hidden="true" />
                          <div className={styles.pdfFileName}>{paymentFileInfo.name}</div>
                          <div className={styles.fileMeta}>
                            PDF Document • {paymentFileInfo.sizeKb} KB
                          </div>
                        </div>
                        <button
                          type="button"
                          className={styles.clearFileBtn}
                          onClick={() =>
                            clearFile('paymentScreenshot', setPaymentPreview, paymentInputRef)
                          }
                        >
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
                        <button
                          type="button"
                          className={styles.clearFileBtn}
                          onClick={() =>
                            clearFile('paymentScreenshot', setPaymentPreview, paymentInputRef)
                          }
                        >
                          <X size={13} /> Replace
                        </button>
                      </>
                    )}
                  </div>

                  {paymentFileInfo && (
                    <div className={styles.fileMeta}>
                      Uploaded: <strong>{paymentFileInfo.name}</strong> ({paymentFileInfo.sizeKb}{' '}
                      KB)
                    </div>
                  )}

                  <span className={styles.errorMsg} role="alert">
                    {(errors.paymentScreenshot?.message as string) || ''}
                  </span>

                  <div style={{ marginTop: 4 }}>
                    <label className={styles.checkboxLabel}>
                      <input type="checkbox" {...register('paymentConfirmed')} />
                      <span>
                        I have completed the payment of ₹{formattedFee} ({selectedPlan.shortLabel})
                        and uploaded the payment screenshot. <span className={styles.req}>*</span>
                      </span>
                    </label>
                    <span className={styles.errorMsg} role="alert">
                      {errors.paymentConfirmed?.message || ''}
                    </span>
                  </div>
                </div>
              </div>

              <div className={styles.actionBar}>
                <button
                  type="button"
                  className={styles.backBtn}
                  onClick={() => {
                    setGlobalError(null);
                    setStep(1);
                    scrollToTop();
                  }}
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                  <span>Back to Personal Info</span>
                </button>

                <div className={styles.navBtns}>
                  <button type="button" className={styles.submitBtn} onClick={goToStep3}>
                    <span>Continue to Review</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              STEP 3: REVIEW & SUBMIT
              ================================================================ */}
          {step === 3 && (
            <div className={styles.stepPanel}>
              <div className={styles.formHeader}>
                <h2>Step 3 — Review &amp; Submit Application</h2>
                <p>Verify your details before submitting for admin payment verification</p>
              </div>

              <div className={styles.reviewGrid}>
                <div className={styles.reviewCard}>
                  <div className={styles.reviewHeader}>
                    <h3>Personal &amp; Contact</h3>
                    <button
                      type="button"
                      className={styles.editStepBtn}
                      onClick={() => setStep(1)}
                    >
                      <Pencil size={12} /> Edit
                    </button>
                  </div>
                  <div className={styles.reviewList}>
                    <div className={styles.reviewRow}>
                      <span className={styles.reviewKey}>Full Name</span>
                      <span className={styles.reviewVal}>{formValues.fullName}</span>
                    </div>
                    <div className={styles.reviewRow}>
                      <span className={styles.reviewKey}>Gender / Age</span>
                      <span className={styles.reviewVal}>
                        {formValues.gender} / {formValues.age} yrs
                      </span>
                    </div>
                    <div className={styles.reviewRow}>
                      <span className={styles.reviewKey}>Relation</span>
                      <span className={styles.reviewVal}>{formValues.relation}</span>
                    </div>
                    <div className={styles.reviewRow}>
                      <span className={styles.reviewKey}>Mobile</span>
                      <span className={styles.reviewVal}>{formValues.mobile}</span>
                    </div>
                    <div className={styles.reviewRow}>
                      <span className={styles.reviewKey}>Email</span>
                      <span className={styles.reviewVal}>
                        {formValues.email}{' '}
                        {isEmailVerified && (
                          <span className={styles.reviewVerifiedTag}>Verified</span>
                        )}
                      </span>
                    </div>
                    <div className={styles.reviewRow}>
                      <span className={styles.reviewKey}>Address</span>
                      <span className={styles.reviewVal}>{formValues.address}</span>
                    </div>
                    {formValues.hospitalName && (
                      <div className={styles.reviewRow}>
                        <span className={styles.reviewKey}>Hospital Name</span>
                        <span className={styles.reviewVal}>{formValues.hospitalName}</span>
                      </div>
                    )}
                    {formValues.doctorName && (
                      <div className={styles.reviewRow}>
                        <span className={styles.reviewKey}>Doctor Name</span>
                        <span className={styles.reviewVal}>{formValues.doctorName}</span>
                      </div>
                    )}
                    {formValues.anyQuery && (
                      <div className={styles.reviewRow}>
                        <span className={styles.reviewKey}>Query</span>
                        <span className={styles.reviewVal}>{formValues.anyQuery}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.reviewCard}>
                  <div className={styles.reviewHeader}>
                    <h3>Uploaded Documents</h3>
                    <button
                      type="button"
                      className={styles.editStepBtn}
                      onClick={() => setStep(1)}
                    >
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
                    <button
                      type="button"
                      className={styles.editStepBtn}
                      onClick={() => setStep(2)}
                    >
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
                      <span className={styles.reviewVal}>
                        {paymentFileInfo?.name || 'Uploaded'}
                      </span>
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
                      I confirm that the information provided is accurate and agree to the
                      membership terms. <span className={styles.req}>*</span>
                    </span>
                  </label>
                  <span className={styles.errorMsg} role="alert">
                    {errors.consent?.message || ''}
                  </span>
                </div>

                <div className={styles.navBtns}>
                  <button
                    type="button"
                    className={styles.backBtn}
                    disabled={isSubmitting}
                    onClick={() => {
                      setGlobalError(null);
                      setStep(2);
                      scrollToTop();
                    }}
                  >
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
