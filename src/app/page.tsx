import {
  Stethoscope,
  FlaskConical,
  Pill,
  ShieldCheck,
  HeartHandshake,
  Users,
  ArrowDown,
} from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { RegistrationForm } from '@/components/registration/RegistrationForm';
import styles from '@/components/registration/RegistrationForm.module.css';

const BENEFITS = [
  { icon: Stethoscope, label: 'Doctor & Hospital Assistance' },
  { icon: FlaskConical, label: 'Diagnostic & Lab Support' },
  { icon: Pill, label: 'Affordable Medicines Access' },
  { icon: ShieldCheck, label: 'Insurance & Financial Guidance' },
  { icon: HeartHandshake, label: 'Diet & Lifestyle Counseling' },
  { icon: Users, label: 'Patient Support Community' },
];

const PARTNERS_ROW_1 = [
  'Vijaya Diagnostics',
  'NexusCare Lab',
  '5Senses',
  'Graft Care Pharma',
  'Kidney Warriors Foundation',
];

const PARTNERS_ROW_2 = [
  'New India Insurance',
  'Niva Bupa Insurance',
  'Care Insurance',
  'HDFC Ergo',
  'Major Hospitals in Hyderabad',
];

const PARTNERS = [...PARTNERS_ROW_1, ...PARTNERS_ROW_2];

export default function HomePage() {
  return (
    <>
      <Header navHref="/verify" navLabel="Verify Card" />

      <main>
        <section className={styles.hero}>
        <div className={styles.heroInner}>
          <div>
            <div className={styles.heroBadge}>Membership Health Card</div>
            <h1 className={styles.heroTitle}>
              Complete Care from Diagnosis to{' '}
              <span className={styles.heroAccent}>Lifelong Transplant Support</span>
            </h1>
            <p className={styles.heroDesc}>
              Managing kidney care shouldn&apos;t feel overwhelming. Your Cheyutha Membership Card
              gives you a dedicated point of contact who guides you and your family at every
              step with priority hospital support, healthcare discounts, and a caring community.
            </p>
            <div className={styles.benefitsMarqueeViewport}>
              <div className={styles.benefitsGrid}>
                {BENEFITS.map(({ icon: Icon, label }) => (
                  <div key={label} className={styles.benefitItem}>
                    <Icon size={17} className={styles.benefitIcon} aria-hidden="true" />
                    <span>{label}</span>
                  </div>
                ))}
                {BENEFITS.map(({ icon: Icon, label }) => (
                  <div
                    key={`${label}-clone`}
                    className={styles.benefitItemClone}
                    aria-hidden="true"
                  >
                    <Icon size={17} className={styles.benefitIcon} aria-hidden="true" />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <aside className={styles.heroCard} aria-label="How registration works">
            <h2 className={styles.heroCardTitle}>Get Your Membership Card</h2>
            <p className={styles.heroCardSub}>
              ₹250 / 1 Year or ₹1,000 / 10 Years • Official PDF card &amp; QR verification
            </p>
            <ol className={styles.stepList}>
              <li>
                <span className={styles.stepNum}>1</span>
                <span>Share your details and upload a passport-size photo.</span>
              </li>
              <li>
                <span className={styles.stepNum}>2</span>
                <span>Choose 1-Year (₹250) or 10-Year (₹1,000) plan, pay via UPI, and upload screenshot.</span>
              </li>
              <li>
                <span className={styles.stepNum}>3</span>
                <span>Once verified by our team, receive your official PDF card by email.</span>
              </li>
            </ol>
            <a href="#register" className={styles.heroCta}>
              <span>Apply for Membership</span>
              <ArrowDown size={16} aria-hidden="true" />
            </a>
            <div className={styles.heroHelpline}>
              Questions? Call us at <strong>8328605200</strong> (WhatsApp available)
            </div>
          </aside>
        </div>
      </section>

      <section className={styles.partnersSection} aria-label="Our partners">
        <div className={styles.partnersInner}>
          <h2 className={styles.partnersHeading}>Hospitals, Labs &amp; Insurance Partners</h2>
          <ul className={styles.partnerList}>
            {PARTNERS.map((partner) => (
              <li key={partner}>{partner}</li>
            ))}
          </ul>

          <div className={styles.partnerMarqueeMobile}>
            <div className={styles.partnerMarqueeViewport}>
              <ul className={`${styles.partnerMarqueeTrack} ${styles.partnerTrackLeft}`}>
                {PARTNERS_ROW_1.map((partner) => (
                  <li key={partner}>{partner}</li>
                ))}
                {PARTNERS_ROW_1.map((partner) => (
                  <li key={`${partner}-clone`} className={styles.partnerTrackClone} aria-hidden="true">
                    {partner}
                  </li>
                ))}
              </ul>
            </div>

            <div className={styles.partnerMarqueeViewport}>
              <ul className={`${styles.partnerMarqueeTrack} ${styles.partnerTrackRight}`}>
                {PARTNERS_ROW_2.map((partner) => (
                  <li key={partner}>{partner}</li>
                ))}
                {PARTNERS_ROW_2.map((partner) => (
                  <li key={`${partner}-clone`} className={styles.partnerTrackClone} aria-hidden="true">
                    {partner}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <RegistrationForm />
      </main>

      <Footer showTagline />
    </>
  );
}
