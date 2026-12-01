import Link from 'next/link';
import { Phone, MessageCircle, Globe, MapPin } from 'lucide-react';
import styles from './Footer.module.css';

interface FooterProps {
  showTagline?: boolean;
}

export function Footer({ showTagline = true }: FooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className={styles.siteFooter}>
      <div className={styles.footerInner}>
        <div className={styles.footerBrand}>
          <div className={styles.brandRow}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/img/cheyutha_logo_sm.webp"
              alt="Cheyutha Foundation Logo"
              width={42}
              height={45}
              loading="lazy"
              decoding="async"
              className={styles.footerLogo}
            />
            <div>
              <div className={styles.footerTitle}>
                Cheyutha Foundation for Organ Transplants
              </div>
              <div className={styles.footerLocation}>Hyderabad, Telangana</div>
            </div>
          </div>
          {showTagline && (
            <p className={styles.tagline}>
              &ldquo;Complete Care from Diagnosis to Lifelong Transplant Support&rdquo; Walking
              beside kidney patients and their families at every step.
            </p>
          )}
        </div>

        <div>
          <h3 className={styles.footerColTitle}>Quick Links</h3>
          <ul className={styles.footerList}>
            <li>
              <Link href="/">Membership Registration</Link>
            </li>
            <li>
              <Link href="/status">Track Application Status</Link>
            </li>
            <li>
              <Link href="/verify">Verify Health Card</Link>
            </li>
            <li>
              <a href="http://www.cfotindia.org" target="_blank" rel="noopener noreferrer">
                <Globe size={14} aria-hidden="true" />
                <span>www.cfotindia.org</span>
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h3 className={styles.footerColTitle}>Patient Support</h3>
          <ul className={styles.footerList}>
            <li>
              <a href="tel:8328605200" className={styles.supportItem}>
                <Phone size={14} aria-hidden="true" />
                <span>
                  Helpline: <strong>8328605200</strong>
                </span>
              </a>
            </li>
            <li className={styles.supportItem}>
              <MessageCircle size={14} aria-hidden="true" />
              <span>WhatsApp Support Available</span>
            </li>
            <li className={styles.supportItem}>
              <MapPin size={14} aria-hidden="true" />
              <span>Hyderabad, India</span>
            </li>
          </ul>
        </div>
      </div>

      <div className={styles.footerBottom}>
        <span>© {year} Cheyutha Foundation for Organ Transplants. All rights reserved.</span>
        <span>Kidney Care &amp; Transplant Support Network</span>
      </div>
    </footer>
  );
}
