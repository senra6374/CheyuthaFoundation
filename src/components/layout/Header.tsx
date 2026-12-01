import Link from 'next/link';
import { Phone, ShieldCheck, ArrowRight } from 'lucide-react';
import styles from './Header.module.css';

interface HeaderProps {
  navHref?: string;
  navLabel?: string;
}

export function Header({ navHref = '/verify', navLabel = 'Verify Card' }: HeaderProps) {
  const isVerify = navHref === '/verify';

  return (
    <header className={styles.siteHeader}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.brandLink}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/img/cheyutha_logo_sm.webp"
            alt="Cheyutha Foundation Logo"
            width={46}
            height={49}
            fetchPriority="high"
            decoding="async"
            className={styles.logoImg}
          />
          <div className={styles.brandText}>
            <span className={styles.brandName}>Cheyutha Foundation</span>
            <span className={styles.brandSub}>For Organ Transplants • Hyderabad</span>
          </div>
        </Link>

        <nav className={styles.navActions} aria-label="Primary navigation">
          <a href="tel:8328605200" className={styles.helplinePill}>
            <Phone size={14} aria-hidden="true" />
            <span>8328605200</span>
          </a>
          <Link href="/status" className={styles.helplinePill}>
            <span>Track Status</span>
          </Link>
          <Link href={navHref} className={styles.navCta}>
            {isVerify ? (
              <ShieldCheck size={15} aria-hidden="true" />
            ) : (
              <ArrowRight size={15} aria-hidden="true" />
            )}
            <span>{navLabel}</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
