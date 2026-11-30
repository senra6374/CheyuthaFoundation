'use client';

import { useState } from 'react';
import type { Member } from '@/types/member';
import styles from './AdminDashboard.module.css';

interface DeleteConfirmModalProps {
  member: Member | null;
  onClose: () => void;
  onConfirm: (member: Member) => Promise<void>;
}

export function DeleteConfirmModal({ member, onClose, onConfirm }: DeleteConfirmModalProps) {
  const [deleting, setDeleting] = useState(false);

  if (!member) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm(member);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={`${styles.modal} ${styles.deleteModal}`} onClick={(e) => e.stopPropagation()}>
        <h3>Delete Application?</h3>
        <p>
          This permanently removes <strong>{member.full_name}</strong> (
          {member.application_id || member.member_id}) along with their uploaded documents. This
          cannot be undone.
        </p>
        <div className={styles.modalActions} style={{ justifyContent: 'center' }}>
          <button type="button" className={styles.btnCancel} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.btnConfirmDelete}
            disabled={deleting}
            onClick={handleConfirm}
          >
            {deleting ? 'Deleting…' : 'Yes, Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}
