'use client';

import { forwardRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import styles from './CardBuilder.module.css';

export interface CardBuilderProps {
  fullName: string;
  memberId: string;
  selfieDataUrl?: string;
  qrTarget?: string;
}

export const CardBuilder = forwardRef<HTMLDivElement, CardBuilderProps>(
  function CardBuilder({ fullName, memberId, selfieDataUrl, qrTarget }, ref) {
    return (
      <div ref={ref} className={styles.wrapper}>
        {/* FRONT CARD */}
        <div className={styles.card} data-card-side="front">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/img/front.png"
            alt="Front Template"
            className={styles.templateImg}
          />
          <div className={styles.customOverlay}>
            <div className={styles.customPhoto}>
              {selfieDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={selfieDataUrl} alt={fullName} />
              ) : (
                <div className={styles.photoPlaceholder}>PHOTO</div>
              )}
            </div>
            <div className={styles.customInfo}>
              <div className={styles.customName}>{fullName || 'Member Name'}</div>
              <div className={styles.customId}>CFOT ID: {memberId || 'CF260001'}</div>
            </div>
          </div>
        </div>

        {/* BACK CARD */}
        <div className={styles.card} data-card-side="back">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/img/back.png"
            alt="Back Template"
            className={styles.templateImg}
          />
          {qrTarget && (
            <div className={styles.customQr}>
              <QRCodeCanvas
                value={qrTarget}
                size={120}
                fgColor="#1a3561"
                bgColor="#ffffff"
                level="M"
              />
            </div>
          )}
        </div>
      </div>
    );
  }
);
