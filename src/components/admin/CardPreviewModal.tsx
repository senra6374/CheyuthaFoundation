'use client';

import { useEffect, useState } from 'react';
import { Download, RefreshCw, IdCard } from 'lucide-react';
import { CONFIG } from '@/lib/config';
import { formatLongDate } from '@/lib/utils/format';
import { HealthCard } from '@/components/card/HealthCard';
import type { Member } from '@/types/member';
import styles from './AdminDashboard.module.css';

interface CardPreviewModalProps {
  member: Member | null;
  getToken: () => Promise<string>;
  onClose: () => void;
  onCardRegenerated: () => Promise<void>;
}

export function CardPreviewModal({
  member,
  getToken,
  onClose,
  onCardRegenerated,
}: CardPreviewModalProps) {
  const [side, setSide] = useState<'front' | 'back' | 'both'>('front');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!member) return;

    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        const fetchSigned = async (bucket: string, path: string) => {
          const res = await fetch('/api/v1/admin/files/signed-url', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ bucket, path, expiresIn: 300 }),
          });
          const json = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            signedUrl?: string;
          };
          return json.ok && json.signedUrl ? json.signedUrl : null;
        };

        const [sUrl, cUrl] = await Promise.all([
          member.selfie_path ? fetchSigned(CONFIG.BUCKET_SELFIE, member.selfie_path) : null,
          member.card_pdf_path ? fetchSigned(CONFIG.BUCKET_CARDS, member.card_pdf_path) : null,
        ]);

        if (!cancelled) {
          setPhotoUrl(sUrl);
          setPdfUrl(cUrl);
        }
      } catch {
        // Ignore signed URL fetch errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [member, getToken]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !regenerating) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, regenerating, onClose]);

  if (!member) return null;

  const durationYears = Number(member.membership_duration_years) === 10 ? 10 : 1;
  const issueIso = member.issued_at || member.created_at;
  const expiryIso =
    member.expires_at ||
    (() => {
      const d = new Date(issueIso);
      d.setFullYear(d.getFullYear() + durationYears);
      return d.toISOString();
    })();

  const displayMemberId = member.member_id || member.application_id || 'PREVIEW';
  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/verify?id=${encodeURIComponent(displayMemberId)}`
      : `/verify?id=${encodeURIComponent(displayMemberId)}`;

  const handleRegenerate = async () => {
    setRegenerating(true);
    setStatusMsg(null);
    try {
      const { renderHealthCardPdfBlob } = await import('@/lib/utils/render-card-pdf');
      const pdfBlob = await renderHealthCardPdfBlob({
        fullName: member.full_name,
        memberId: displayMemberId,
        age: member.age ?? '—',
        gender: member.gender || '—',
        issueDate: formatLongDate(issueIso),
        expiryDate: formatLongDate(expiryIso),
        verifyUrl,
        durationYears,
        photoUrl,
      });

      const fd = new FormData();
      fd.append('pdfFile', new File([pdfBlob], 'card.pdf', { type: 'application/pdf' }));

      const token = await getToken();
      const res = await fetch(`/api/v1/admin/applications/${member.id}/regenerate-card`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        signedUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to regenerate PDF');
      }
      if (json.signedUrl) setPdfUrl(json.signedUrl);
      setStatusMsg('Membership Card PDF regenerated with latest details.');
      await onCardRegenerated();
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Regeneration failed');
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <div
      className={styles.modalOverlay}
      role="dialog"
      aria-modal="true"
      aria-label="Membership Card Preview"
      onClick={() => {
        if (!regenerating) onClose();
      }}
    >
      <div
        className={styles.modal}
        style={{ maxWidth: 960 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <IdCard size={20} /> Membership Card Preview — {displayMemberId}
          </h3>

          <div style={{ display: 'flex', gap: 6 }}>
            {(['front', 'back', 'both'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={side === tab ? styles.btnSave : styles.btnCancel}
                style={{ padding: '6px 14px', fontSize: '0.8rem', textTransform: 'capitalize' }}
                onClick={() => setSide(tab)}
              >
                {tab === 'both' ? 'Both Sides' : `${tab} Side`}
              </button>
            ))}
          </div>
        </div>

        <HealthCard
          fullName={member.full_name}
          memberId={displayMemberId}
          age={member.age ?? '—'}
          gender={member.gender || '—'}
          issueDate={formatLongDate(issueIso)}
          expiryDate={formatLongDate(expiryIso)}
          verifyUrl={verifyUrl}
          durationYears={durationYears}
          photoUrl={photoUrl}
          side={side}
        />

        {statusMsg && (
          <div
            style={{
              marginTop: 14,
              padding: '10px 14px',
              borderRadius: 8,
              background: 'var(--brand-tint)',
              color: 'var(--brand-primary)',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
          >
            {statusMsg}
          </div>
        )}

        <div className={styles.modalActions} style={{ flexWrap: 'wrap' }}>
          <button type="button" className={styles.btnCancel} onClick={onClose}>
            Close
          </button>

          {member.membership_status === 'approved' && member.member_id && (
            <button
              type="button"
              className={styles.btnCancel}
              disabled={regenerating}
              onClick={handleRegenerate}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <RefreshCw size={14} />
              <span>{regenerating ? 'Regenerating…' : 'Regenerate Card PDF'}</span>
            </button>
          )}

          {pdfUrl && (
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.btnSave}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
              }}
            >
              <Download size={15} />
              <span>Download Card PDF</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
