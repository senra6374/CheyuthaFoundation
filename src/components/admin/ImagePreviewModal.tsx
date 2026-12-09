'use client';

import { ExternalLink } from 'lucide-react';
import styles from './AdminDashboard.module.css';

interface ImagePreviewModalProps {
  preview: { title: string; url: string } | null;
  onClose: () => void;
}

export function ImagePreviewModal({ preview, onClose }: ImagePreviewModalProps) {
  if (!preview) return null;

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={`${styles.modal} ${styles.imgModal}`} onClick={(e) => e.stopPropagation()}>
        <h3>{preview.title}</h3>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview.url} alt={preview.title} crossOrigin="anonymous" />
        <div style={{ marginTop: 14, textAlign: 'center' }}>
          <a
            href={preview.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.fileBtn} ${styles.fileAadhar}`}
            style={{ display: 'inline-flex' }}
          >
            <ExternalLink size={12} /> Open Full Size
          </a>
        </div>
      </div>
    </div>
  );
}
