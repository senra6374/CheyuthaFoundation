import type { Metadata } from 'next';
import Link from 'next/link';
import { Clock, Mail, AlertTriangle, Home, Activity } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import styles from './SuccessPage.module.css';

export const metadata: Metadata = {
  title: 'Application Submitted – Cheyutha Foundation',
};

interface SuccessPageProps {
  searchParams: Promise<{
    appId?: string;
    name?: string;
    email?: string;
    emailStatus?: string;
    amount?: string;
    years?: string;
  }>;
}

export default async function SuccessPage({ searchParams }: SuccessPageProps) {
  const params = await searchParams;
  const appId = params.appId || '—';
  const name = params.name || 'Applicant';
  const email = params.email || '—';
  const emailStatus = params.emailStatus || 'sent';
  const amount = Number(params.amount) === 1000 ? 1000 : 250;
  const years = Number(params.years) === 10 || amount === 1000 ? 10 : 1;
  const formattedAmount = amount.toLocaleString('en-IN');
  const durationLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;

  return (
    <>
      <Header navHref="/status" navLabel="Track Status" />

      <main className="page-wrap">
        <div className="page-card">
          <div className="page-card-header">
            <h1>We&apos;ve Received Your Application</h1>
            <p>Our team is reviewing your ₹{formattedAmount} payment</p>
          </div>

          <div className="page-card-body">
            <div
              className={styles.statusIconWrap}
              style={{
                background: 'var(--status-warning-bg)',
                borderColor: 'var(--status-warning-bdr)',
                color: 'var(--status-warning)',
              }}
            >
              <Clock size={28} aria-hidden="true" />
            </div>
            <h2 className={styles.successTitle}>Thank you, {name}</h2>
            <p className={styles.successSub}>
              Your membership details and payment screenshot are with our team for verification.
            </p>

            <div className={styles.memberIdBox}>
              <span className={styles.memberIdLabel}>Application Reference ID</span>
              <div className={styles.memberIdBig}>{appId}</div>
            </div>

            <div className={styles.infoBox}>
              <div className={styles.infoRow}>
                <span className={styles.infoLabel}>Applicant Name</span>
                <span className={styles.infoValue}>{name}</span>
              </div>
              <div className={styles.infoRow}>
                <span className={styles.infoLabel}>Membership Fee / Duration</span>
                <span className={styles.infoValue}>
                  ₹{formattedAmount} / {durationLabel}
                </span>
              </div>
              <div className={styles.infoRow}>
                <span className={styles.infoLabel}>Payment Status</span>
                <span className={styles.infoValue} style={{ color: 'var(--status-warning)' }}>
                  Under Review
                </span>
              </div>
              <div className={styles.infoRow}>
                <span className={styles.infoLabel}>Membership Status</span>
                <span className={styles.infoValue} style={{ color: 'var(--status-warning)' }}>
                  Pending Approval
                </span>
              </div>
            </div>

            {emailStatus === 'failed' ? (
              <div className={`${styles.emailNotice} ${styles.emailNoticeFailed}`} role="status">
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Your application is saved, but we could not send the confirmation email to{' '}
                  <strong>{email}</strong> right now. Please save your Application ID ({appId}).
                </span>
              </div>
            ) : (
              <div className={styles.emailNotice} role="status">
                <Mail size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  A confirmation email has been sent to <strong>{email}</strong>. Your official
                  Membership Card PDF will be emailed once our admin team verifies your payment.
                </span>
              </div>
            )}

            <div className={styles.actionButtons}>
              <Link
                href={`/status?id=${encodeURIComponent(appId)}`}
                className={styles.btnPrimary}
              >
                <Activity size={16} aria-hidden="true" />
                <span>Track Application Status</span>
              </Link>
              <Link href="/" className={styles.btnSecondary}>
                <Home size={16} aria-hidden="true" />
                <span>Back to Home</span>
              </Link>
            </div>

            <div className={styles.helplineBox}>
              <p>
                Need assistance? Call us at <strong>8328605200</strong> (WhatsApp Available)
              </p>
              <p>
                Visit{' '}
                <a href="http://www.cfotindia.org" target="_blank" rel="noopener noreferrer">
                  www.cfotindia.org
                </a>
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer showTagline />
    </>
  );
}
