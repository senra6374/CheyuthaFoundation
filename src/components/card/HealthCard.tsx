'use client';

import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Calendar,
  History,
  Phone,
  Globe,
  MessageCircle,
  MapPin,
  HeartPulse,
  Users,
  Stethoscope,
  Building2,
  Microscope,
  Pill,
  ShieldCheck,
  Smartphone,
  IdCard,
  User,
} from 'lucide-react';
import styles from './HealthCard.module.css';

export interface HealthCardProps {
  fullName: string;
  memberId: string;
  age: number | string;
  gender: string;
  issueDate: string;
  expiryDate: string;
  verifyUrl: string;
  durationYears?: number;
  photoUrl?: string | null;
  side?: 'front' | 'back' | 'both';
}

const BENEFITS = [
  {
    icon: Stethoscope,
    title: 'Single Point of Contact',
    sub: 'for kidney patients at every stage',
  },
  {
    icon: Building2,
    title: 'Doctor & Hospital Assistance',
    sub: 'across major hospitals in Hyderabad',
  },
  {
    icon: Microscope,
    title: 'Diagnostic & Lab Support',
    sub: '(Vijaya Diagnostics, NexusCare Lab)',
  },
  {
    icon: Pill,
    title: 'Access to Affordable Medicines',
    sub: '(Graft Care Pharma)',
  },
  {
    icon: ShieldCheck,
    title: 'Insurance & Financial Guidance',
    sub: '(New India, Niva Bupa, Care, HDFC Ergo)',
  },
  {
    icon: Users,
    title: 'Diet & Lifestyle Counseling',
    sub: '+ Patient Support Community',
  },
];

function ScaledCardFrame({ children }: { children: React.ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const updateScale = () => {
      if (!boxRef.current) return;
      const w = boxRef.current.clientWidth;
      setScale(Math.min(1, w / 900));
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    if (boxRef.current) ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={boxRef} className={styles.cardScaleBox}>
      <div className={styles.cardScaleInner} style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

export function HealthCard({
  fullName,
  memberId,
  age,
  gender,
  issueDate,
  expiryDate,
  verifyUrl,
  durationYears = 1,
  photoUrl,
  side = 'both',
}: HealthCardProps) {
  const showFront = side === 'front' || side === 'both';
  const showBack = side === 'back' || side === 'both';
  const years = durationYears === 10 ? 10 : 1;
  const validityUpper = years === 1 ? 'YEAR' : 'YEARS';
  const validityTitle = years === 1 ? 'Year' : 'Years';

  return (
    <div className={styles.cardOuter}>
      {showFront && (
        <ScaledCardFrame>
          <div className={styles.card} data-card-side="front">
            {/* Header Band */}
            <div className={styles.frontHeader}>
              <div className={styles.logoCircleWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/img/cheyutha_logo_sm.webp"
                  alt="Cheyutha Foundation Logo"
                  width={68}
                  height={72}
                  decoding="async"
                />
              </div>
              <div className={styles.headerDivider} />
              <div className={styles.headerText}>
                <div className={styles.orgName}>
                  CHEYUTHA FOUNDATION FOR ORGAN TRANSPLANTS
                </div>
                <div className={styles.orgSub}>
                  OFFICIAL MEMBERSHIP HEALTH CARD &nbsp;•&nbsp; {years} {validityUpper} VALIDITY
                </div>
              </div>
            </div>

            {/* Subtle Aqua Wave Curve below Header */}
            <svg
              className={styles.frontHeaderWave}
              viewBox="0 0 900 44"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M0,12 C220,38 560,-6 900,22 L900,0 L0,0 Z"
                fill="#0b5c68"
                opacity="0.22"
              />
              <path
                d="M0,18 C280,44 620,4 900,28 L900,0 L0,0 Z"
                fill="#7ac4ce"
                opacity="0.2"
              />
            </svg>

            {/* Body */}
            <div className={styles.frontBody}>
              {/* Subtle Medical Watermark */}
              <svg
                className={styles.heartWatermark}
                viewBox="0 0 100 100"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M50 86C50 86 14 62 14 34C14 21 24 12 36 12C43 12 48 16 50 20C52 16 57 12 64 12C76 12 86 21 86 34C86 62 50 86 50 86Z"
                  fill="#0b5c68"
                />
              </svg>

              {/* Left: Member Photo */}
              <div className={styles.photoFrame}>
                {photoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={photoUrl} alt={fullName} crossOrigin="anonymous" />
                ) : (
                  <div className={styles.photoPlaceholder}>
                    <User size={44} strokeWidth={1.6} />
                    <span>PHOTO</span>
                  </div>
                )}
              </div>

              {/* Right: Member Details */}
              <div className={styles.memberDetails}>
                <div className={styles.fieldLabel}>MEMBER NAME</div>
                <div className={styles.memberName}>{fullName || 'MEMBER NAME'}</div>

                <div className={styles.fieldLabel}>MEMBERSHIP ID</div>
                <div className={styles.memberIdPill}>{memberId || 'CF260001'}</div>

                <div className={styles.metaRow}>
                  <div className={styles.metaBlock}>
                    <div className={styles.metaIcon}>
                      <Calendar size={15} />
                    </div>
                    <div>
                      <div className={styles.metaLabel}>AGE / GENDER</div>
                      <div className={styles.metaValue}>
                        {age} Years / {gender}
                      </div>
                    </div>
                  </div>

                  <div className={styles.metaDivider} />

                  <div className={styles.metaBlock}>
                    <div className={styles.metaIcon}>
                      <Calendar size={15} />
                    </div>
                    <div>
                      <div className={styles.metaLabel}>ISSUE DATE</div>
                      <div className={styles.metaValue}>{issueDate}</div>
                    </div>
                  </div>

                  <div className={styles.metaDivider} />

                  <div className={`${styles.metaBlock} ${styles.expiryPill}`}>
                    <div className={styles.metaIcon}>
                      <History size={15} />
                    </div>
                    <div>
                      <div className={styles.metaLabel}>EXPIRY DATE ({years} {validityUpper})</div>
                      <div className={styles.metaValue}>{expiryDate}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className={styles.frontFooter}>
              <div className={styles.footerHeartWrap}>
                <HeartPulse size={32} strokeWidth={1.8} />
              </div>
              <div className={styles.footerDivider} />
              <div className={styles.footerTextCol}>
                <div className={styles.footerTagline}>
                  Complete Care from Diagnosis to Lifelong Transplant Support
                </div>
                <div className={styles.footerContactRow}>
                  <span className={styles.contactChip}>
                    <Phone size={12} /> Helpline: 8328605200
                  </span>
                  <span className={styles.contactSep}>|</span>
                  <span className={styles.contactChip}>
                    <Globe size={12} /> www.cfotindia.org
                  </span>
                  <span className={styles.contactSep}>|</span>
                  <span className={styles.contactChip}>
                    <MessageCircle size={12} /> WhatsApp Support Available
                  </span>
                  <span className={styles.contactSep}>|</span>
                  <span className={styles.contactChip}>
                    <MapPin size={12} /> Hyderabad
                  </span>
                </div>
              </div>
            </div>
          </div>
        </ScaledCardFrame>
      )}

      {showBack && (
        <ScaledCardFrame>
          <div className={styles.card} data-card-side="back">
            {/* Back Header */}
            <div className={styles.backHeader}>
              <div className={styles.backIconCircle}>
                <Users size={24} />
              </div>
              <div className={styles.backHeaderDivider} />
              <div>
                <div className={styles.backTitle}>Membership Benefits &amp; Verification</div>
                <div className={styles.backSub}>
                  Be a part of our growing community and enjoy exclusive benefits
                </div>
              </div>
            </div>

            {/* Subtle Aqua Wave Curve below Back Header */}
            <svg
              className={styles.backHeaderWave}
              viewBox="0 0 900 40"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M0,10 C240,34 580,-4 900,18 L900,0 L0,0 Z"
                fill="#0b5c68"
                opacity="0.2"
              />
              <path
                d="M0,16 C300,40 640,4 900,24 L900,0 L0,0 Z"
                fill="#7ac4ce"
                opacity="0.18"
              />
            </svg>

            <svg className={styles.backWaveBottomRight} viewBox="0 0 240 140" aria-hidden="true">
              <path d="M0,140 C90,120 170,70 240,10 L240,140 Z" fill="#7ac4ce" opacity="0.24" />
            </svg>

            {/* Back Body */}
            <div className={styles.backBody}>
              <div className={styles.benefitsCol}>
                {BENEFITS.map(({ icon: Icon, title, sub }) => (
                  <div key={title} className={styles.benefitCard}>
                    <div className={styles.benefitIconBadge}>
                      <Icon size={17} />
                    </div>
                    <div className={styles.benefitDivider} />
                    <div>
                      <div className={styles.benefitTitle}>{title}</div>
                      <div className={styles.benefitSub}>{sub}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className={styles.qrCard}>
                <div className={styles.qrCardHeader}>Verify Your Membership</div>
                <div className={styles.qrCodeFrame}>
                  <QRCodeSVG
                    value={verifyUrl}
                    size={168}
                    fgColor="#07454F"
                    bgColor="#FFFFFF"
                    level="M"
                    includeMargin
                  />
                </div>
                <div className={styles.qrScanLabel}>
                  <Smartphone size={14} />
                  <span>Scan to Verify Card</span>
                </div>
              </div>
            </div>

            {/* Back Footer */}
            <div className={styles.backFooter}>
              <div className={styles.footerHeartWrap}>
                <IdCard size={30} strokeWidth={1.8} />
              </div>
              <div className={styles.footerDivider} />
              <div className={styles.footerTextCol}>
                <div className={styles.footerTagline} style={{ fontSize: 13.5 }}>
                  Membership ID: {memberId} &nbsp;|&nbsp; Valid {years} {validityTitle} ({issueDate} to {expiryDate})
                </div>
                <div className={styles.footerContactRow}>
                  <span className={styles.contactChip}>
                    <Phone size={12} /> Helpline: 8328605200
                  </span>
                  <span className={styles.contactSep}>|</span>
                  <span className={styles.contactChip}>
                    <Globe size={12} /> www.cfotindia.org
                  </span>
                  <span className={styles.contactSep}>|</span>
                  <span className={styles.contactChip}>
                    <MapPin size={12} /> Hyderabad, India
                  </span>
                </div>
              </div>
            </div>
          </div>
        </ScaledCardFrame>
      )}
    </div>
  );
}
