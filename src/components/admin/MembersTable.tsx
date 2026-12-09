import { memo } from 'react';
import { Mail, Pencil, Trash2, Inbox, Eye, IdCard } from 'lucide-react';
import type { Member } from '@/types/member';
import { CONFIG } from '@/lib/config';
import { formatDate } from '@/lib/utils/format';
import styles from './AdminDashboard.module.css';

interface MembersTableProps {
  members: Member[];
  loading: boolean;
  currentPage: number;
  perPage: number;
  resendingId: string | null;
  onPageChange: (page: number) => void;
  onPreviewFile: (bucket: string, path: string, label: string) => void;
  onOpenCard: (path: string) => void;
  onReview: (member: Member) => void;
  onPreviewCard: (member: Member) => void;
  onResendEmail: (member: Member) => void;
  onEdit: (member: Member) => void;
  onDelete: (member: Member) => void;
}

function getPaymentBadgeClass(status: string | undefined) {
  if (status === 'verified') return styles.statusActive;
  if (status === 'rejected') return styles.statusInactive;
  return styles.fileCard;
}

function getMembershipBadgeClass(status: string | undefined) {
  if (status === 'approved') return styles.statusActive;
  if (status === 'rejected') return styles.statusInactive;
  return styles.fileCard;
}

export const MembersTable = memo(function MembersTable({
  members,
  loading,
  currentPage,
  perPage,
  resendingId,
  onPageChange,
  onPreviewFile,
  onOpenCard,
  onReview,
  onPreviewCard,
  onResendEmail,
  onEdit,
  onDelete,
}: MembersTableProps) {
  const total = members.length;
  const pages = Math.ceil(total / perPage);
  const start = (currentPage - 1) * perPage;
  const pageRows = members.slice(start, start + perPage);

  const pageNumbers: Array<number | 'ellipsis'> = [];
  for (let p = 1; p <= pages; p++) {
    if (pages > 7 && Math.abs(p - currentPage) > 2 && p !== 1 && p !== pages) {
      if (p === 2 || p === pages - 1) pageNumbers.push('ellipsis');
      continue;
    }
    pageNumbers.push(p);
  }

  return (
    <div className={styles.tableWrap}>
      <div className={styles.tableScroll}>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>App / Member ID</th>
              <th>Full Name</th>
              <th>Mobile</th>
              <th>Payment Status</th>
              <th>Membership</th>
              <th>Documents</th>
              <th>Submitted</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr className={styles.spinnerRow}>
                <td colSpan={9}>
                  <div className={styles.spinner} />
                  <div style={{ color: 'var(--ink-muted)', fontSize: '0.85rem' }}>
                    Loading applications…
                  </div>
                </td>
              </tr>
            ) : total === 0 ? (
              <tr className={styles.emptyRow}>
                <td colSpan={9}>
                  <Inbox size={32} style={{ margin: '0 auto 10px', display: 'block' }} />
                  No applications found
                </td>
              </tr>
            ) : (
              pageRows.map((m, i) => (
                <tr key={m.id}>
                  <td style={{ color: 'var(--ink-muted)', fontSize: '0.78rem' }}>
                    {start + i + 1}
                  </td>
                  <td>
                    <div className={styles.memberId}>{m.application_id || '—'}</div>
                    {m.member_id && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        ID: {m.member_id}
                      </div>
                    )}
                  </td>
                  <td>
                    <strong>{m.full_name || '—'}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      {m.gender || '—'} / {m.age ?? '—'} yrs
                    </div>
                  </td>
                  <td className={styles.mono}>{m.mobile_number || '—'}</td>
                  <td>
                    <span
                      className={`${styles.statusBadge} ${getPaymentBadgeClass(m.payment_status)}`}
                    >
                      {(m.payment_status || 'under_review').replace('_', ' ').toUpperCase()}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`${styles.statusBadge} ${getMembershipBadgeClass(
                        m.membership_status
                      )}`}
                    >
                      {(m.membership_status || 'pending_approval').replace('_', ' ').toUpperCase()}
                    </span>
                  </td>
                  <td>
                    <div className={styles.fileLinks}>
                      {m.payment_screenshot_path ? (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.fileCard}`}
                          onClick={() => onReview(m)}
                        >
                          ₹{(m.payment_amount || 250).toLocaleString('en-IN')} Proof
                        </button>
                      ) : (
                        <span className={`${styles.fileBtn} ${styles.fileNone}`}>No Proof</span>
                      )}

                      {m.selfie_path && (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.fileSelfie}`}
                          onClick={() =>
                            onPreviewFile(CONFIG.BUCKET_SELFIE, m.selfie_path!, 'Passport Photo')
                          }
                        >
                          Photo
                        </button>
                      )}

                      {m.aadhar_path && (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.fileAadhar}`}
                          onClick={() =>
                            onPreviewFile(CONFIG.BUCKET_AADHAR, m.aadhar_path!, 'Aadhaar Photo')
                          }
                        >
                          Aadhaar
                        </button>
                      )}

                      {m.card_pdf_path && (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.fileAadhar}`}
                          onClick={() => onOpenCard(m.card_pdf_path!)}
                        >
                          Card PDF
                        </button>
                      )}
                    </div>
                  </td>
                  <td style={{ color: 'var(--ink-muted)', fontSize: '0.78rem' }}>
                    {formatDate(m.created_at)}
                  </td>
                  <td>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={`${styles.btnAction} ${styles.btnEdit}`}
                        title="Review Payment & Application"
                        onClick={() => onReview(m)}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.btnAction} ${styles.btnEdit}`}
                        title="Preview Health Card (Front & Back)"
                        onClick={() => onPreviewCard(m)}
                      >
                        <IdCard size={14} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.btnAction} ${styles.btnEmail}`}
                        title="Retry / Resend Email"
                        disabled={!m.email || resendingId === m.id}
                        onClick={() => onResendEmail(m)}
                      >
                        <Mail size={14} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.btnAction} ${styles.btnEdit}`}
                        title="Edit"
                        onClick={() => onEdit(m)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.btnAction} ${styles.btnDelete}`}
                        title="Delete"
                        onClick={() => onDelete(m)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List View */}
      <div className={styles.mobileCards}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <div className={styles.spinner} />
            <div style={{ color: 'var(--ink-muted)', fontSize: '0.85rem' }}>
              Loading applications…
            </div>
          </div>
        ) : total === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-muted)' }}>
            <Inbox size={28} style={{ margin: '0 auto 8px', display: 'block' }} />
            No applications found
          </div>
        ) : (
          pageRows.map((m) => (
            <div key={`mobile-${m.id}`} className={styles.mobileCard}>
              <div className={styles.mobileCardTop}>
                <div>
                  <strong style={{ fontSize: '0.95rem' }}>{m.full_name || '—'}</strong>
                  <div className={styles.memberId}>{m.application_id || '—'}</div>
                  {m.member_id && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      ID: {m.member_id}
                    </div>
                  )}
                </div>
                <div className={styles.mobileCardBadges}>
                  <span
                    className={`${styles.statusBadge} ${getPaymentBadgeClass(m.payment_status)}`}
                  >
                    {(m.payment_status || 'under_review').replace('_', ' ').toUpperCase()}
                  </span>
                  <span
                    className={`${styles.statusBadge} ${getMembershipBadgeClass(
                      m.membership_status
                    )}`}
                  >
                    {(m.membership_status || 'pending_approval').replace('_', ' ').toUpperCase()}
                  </span>
                </div>
              </div>

              <div className={styles.mobileCardMeta}>
                <div>
                  <strong>Mobile:</strong> <span className={styles.mono}>{m.mobile_number || '—'}</span>
                </div>
                <div>
                  <strong>Age/Gender:</strong> {m.gender || '—'} / {m.age ?? '—'} yrs
                </div>
                <div>
                  <strong>Submitted:</strong> {formatDate(m.created_at)}
                </div>
              </div>

              <div className={styles.fileLinks}>
                {m.payment_screenshot_path ? (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.fileCard}`}
                    onClick={() => onReview(m)}
                  >
                    ₹{(m.payment_amount || 250).toLocaleString('en-IN')} Proof
                  </button>
                ) : (
                  <span className={`${styles.fileBtn} ${styles.fileNone}`}>No Proof</span>
                )}
                {m.selfie_path && (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.fileSelfie}`}
                    onClick={() =>
                      onPreviewFile(CONFIG.BUCKET_SELFIE, m.selfie_path!, 'Passport Photo')
                    }
                  >
                    Photo
                  </button>
                )}
                {m.aadhar_path && (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.fileAadhar}`}
                    onClick={() =>
                      onPreviewFile(CONFIG.BUCKET_AADHAR, m.aadhar_path!, 'Aadhaar Photo')
                    }
                  >
                    Aadhaar
                  </button>
                )}
                {m.card_pdf_path && (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.fileAadhar}`}
                    onClick={() => onOpenCard(m.card_pdf_path!)}
                  >
                    Card PDF
                  </button>
                )}
              </div>

              <div className={styles.mobileCardActions}>
                <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>Actions</span>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={`${styles.btnAction} ${styles.btnEdit}`}
                    title="Review Payment & Application"
                    onClick={() => onReview(m)}
                  >
                    <Eye size={14} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnAction} ${styles.btnEdit}`}
                    title="Preview Health Card (Front & Back)"
                    onClick={() => onPreviewCard(m)}
                  >
                    <IdCard size={14} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnAction} ${styles.btnEmail}`}
                    title="Retry / Resend Email"
                    disabled={!m.email || resendingId === m.id}
                    onClick={() => onResendEmail(m)}
                  >
                    <Mail size={14} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnAction} ${styles.btnEdit}`}
                    title="Edit"
                    onClick={() => onEdit(m)}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnAction} ${styles.btnDelete}`}
                    title="Delete"
                    onClick={() => onDelete(m)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {!loading && total > 0 && (
        <div className={styles.pagination}>
          <div className={styles.pageInfo}>
            Showing {start + 1}–{Math.min(currentPage * perPage, total)} of {total} applications
          </div>
          <div className={styles.pageBtns}>
            <button
              type="button"
              className={styles.pageBtn}
              disabled={currentPage === 1}
              onClick={() => onPageChange(currentPage - 1)}
            >
              ‹
            </button>
            {pageNumbers.map((item, idx) =>
              item === 'ellipsis' ? (
                <span key={`e-${idx}`} style={{ color: 'var(--ink-muted)', padding: '0 4px' }}>
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`${styles.pageBtn} ${
                    item === currentPage ? styles.pageBtnActive : ''
                  }`}
                  onClick={() => onPageChange(item)}
                >
                  {item}
                </button>
              )
            )}
            <button
              type="button"
              className={styles.pageBtn}
              disabled={currentPage === pages}
              onClick={() => onPageChange(currentPage + 1)}
            >
              ›
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
