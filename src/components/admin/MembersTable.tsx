import { memo } from 'react';
import {
  Mail,
  Pencil,
  Trash2,
  Inbox,
  Eye,
  IdCard,
  CheckCircle2,
  Clock,
  XCircle,
  ReceiptText,
  Image as ImageIcon,
  FileText,
  RefreshCw,
} from 'lucide-react';
import type { Member } from '@/types/member';
import { CONFIG } from '@/lib/config';
import { getMembershipStateSummary, resolveEffectiveExpiryIso } from '@/lib/renewal';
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

function getPaymentBadge(status: string | undefined) {
  if (status === 'verified') {
    return { cls: styles.statusActive, label: 'Verified', Icon: CheckCircle2 };
  }
  if (status === 'rejected') {
    return { cls: styles.statusInactive, label: 'Rejected', Icon: XCircle };
  }
  return { cls: styles.statusPending, label: 'Under Review', Icon: Clock };
}

function getMembershipBadge(status: string | undefined) {
  if (status === 'approved') {
    return { cls: styles.statusActive, label: 'Approved', Icon: CheckCircle2 };
  }
  if (status === 'rejected') {
    return { cls: styles.statusInactive, label: 'Rejected', Icon: XCircle };
  }
  return { cls: styles.statusNeutral, label: 'Pending', Icon: Clock };
}

function getCardStateMeta(member: Member): { label: string; color: string } | null {
  if (member.membership_status !== 'approved') return null;
  const summary = getMembershipStateSummary(member);
  const expIso = resolveEffectiveExpiryIso(member);
  const expShort = expIso ? formatDate(expIso) : '';
  if (summary.state === 'inactive') {
    return { label: 'Inactive', color: 'var(--status-danger)' };
  }
  if (summary.state === 'expired') {
    return { label: `Expired${expShort ? ` (${expShort})` : ''}`, color: 'var(--status-warning)' };
  }
  if (summary.state === 'expiring_soon') {
    return { label: `Expiring (${expShort})`, color: 'var(--status-warning)' };
  }
  return { label: `Active${expShort ? ` • Exp ${expShort}` : ''}`, color: 'var(--status-success)' };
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
              pageRows.map((m, i) => {
                const payBadge = getPaymentBadge(m.payment_status);
                const memBadge = getMembershipBadge(m.membership_status);
                const PayIcon = payBadge.Icon;
                const MemIcon = memBadge.Icon;
                const amount = (m.payment_amount || 250).toLocaleString('en-IN');
                const years = Number(m.membership_duration_years) === 10 ? 10 : 1;
                const planLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;
                const cardMeta = getCardStateMeta(m);
                const isRenewalPending = m.renewal_status === 'pending_review';
                const isRenewalRejected = m.renewal_status === 'rejected';

                return (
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
                    <div className={styles.statusCell}>
                      <span className={`${styles.statusBadge} ${payBadge.cls}`}>
                        <PayIcon size={12} aria-hidden="true" />
                        <span>{payBadge.label}</span>
                      </span>
                      <span className={styles.statusSub}>₹{amount} UPI</span>
                    </div>
                  </td>
                  <td>
                    <div className={styles.statusCell}>
                      <span className={`${styles.statusBadge} ${memBadge.cls}`}>
                        <MemIcon size={12} aria-hidden="true" />
                        <span>{memBadge.label}</span>
                      </span>
                      <span className={styles.statusSub}>
                        {planLabel}
                        {cardMeta ? (
                          <>
                            {' • '}
                            <span style={{ color: cardMeta.color, fontWeight: 700 }}>
                              {cardMeta.label}
                            </span>
                          </>
                        ) : null}
                      </span>
                      {isRenewalPending && (
                        <span className={`${styles.statusBadge} ${styles.statusPending}`}>
                          <RefreshCw size={11} aria-hidden="true" />
                          <span>Renewal Req</span>
                        </span>
                      )}
                      {isRenewalRejected && (
                        <span className={`${styles.statusBadge} ${styles.statusInactive}`}>
                          <XCircle size={11} aria-hidden="true" />
                          <span>Renewal Rejected</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className={styles.fileLinks}>
                      {m.payment_screenshot_path ? (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.fileProof}`}
                          title="Review payment screenshot"
                          onClick={() => onReview(m)}
                        >
                          <ReceiptText size={12} aria-hidden="true" />
                          <span>Proof</span>
                        </button>
                      ) : (
                        <span className={`${styles.fileBtn} ${styles.fileNone}`}>No Proof</span>
                      )}

                      {m.renewal_payment_path && (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.fileProof}`}
                    onClick={() => onReview(m)}
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                    <span>Renewal Proof</span>
                  </button>
                )}
                {m.selfie_path && (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.filePhoto}`}
                          title="Preview passport photo"
                          onClick={() =>
                            onPreviewFile(CONFIG.BUCKET_SELFIE, m.selfie_path!, 'Passport Photo')
                          }
                        >
                          <ImageIcon size={12} aria-hidden="true" />
                          <span>Photo</span>
                        </button>
                      )}

                      {m.aadhar_path && (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.fileAadhar}`}
                          title="Preview Aadhaar photo"
                          onClick={() =>
                            onPreviewFile(CONFIG.BUCKET_AADHAR, m.aadhar_path!, 'Aadhaar Photo')
                          }
                        >
                          <FileText size={12} aria-hidden="true" />
                          <span>Aadhaar</span>
                        </button>
                      )}

                      {m.renewal_payment_path && (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.fileProof}`}
                          title="Review renewal payment screenshot"
                          onClick={() => onReview(m)}
                        >
                          <RefreshCw size={12} aria-hidden="true" />
                          <span>Renewal Proof</span>
                        </button>
                      )}

                      {m.card_pdf_path && (
                        <button
                          type="button"
                          className={`${styles.fileBtn} ${styles.fileCardPdf}`}
                          title="Open issued Health Card PDF"
                          onClick={() => onOpenCard(m.card_pdf_path!)}
                        >
                          <IdCard size={12} aria-hidden="true" />
                          <span>Card PDF</span>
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
                        title={
                          m.membership_status === 'approved'
                            ? 'Review / Renew Membership'
                            : 'Review Payment & Application'
                        }
                        onClick={() => onReview(m)}
                      >
                        {isRenewalPending ? <RefreshCw size={14} /> : <Eye size={14} />}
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
                );
              })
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
          pageRows.map((m) => {
            const payBadge = getPaymentBadge(m.payment_status);
            const memBadge = getMembershipBadge(m.membership_status);
            const PayIcon = payBadge.Icon;
            const MemIcon = memBadge.Icon;
            const amount = (m.payment_amount || 250).toLocaleString('en-IN');
            const years = Number(m.membership_duration_years) === 10 ? 10 : 1;
            const planLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;
            const cardMeta = getCardStateMeta(m);
            const isRenewalPending = m.renewal_status === 'pending_review';

            return (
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
                  <span className={`${styles.statusBadge} ${payBadge.cls}`}>
                    <PayIcon size={12} aria-hidden="true" />
                    <span>{payBadge.label}</span>
                  </span>
                  <span className={`${styles.statusBadge} ${memBadge.cls}`}>
                    <MemIcon size={12} aria-hidden="true" />
                    <span>{memBadge.label}</span>
                  </span>
                  {isRenewalPending && (
                    <span className={`${styles.statusBadge} ${styles.statusPending}`}>
                      <RefreshCw size={11} aria-hidden="true" />
                      <span>Renewal</span>
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.mobileCardMeta}>
                <div>
                  <strong>Mobile:</strong> <span className={styles.mono}>{m.mobile_number || '—'}</span>
                </div>
                <div>
                  <strong>Plan:</strong> ₹{amount} / {planLabel}
                </div>
                <div>
                  <strong>Age/Gender:</strong> {m.gender || '—'} / {m.age ?? '—'} yrs
                </div>
                <div>
                  <strong>Submitted:</strong> {formatDate(m.created_at)}
                </div>
                {cardMeta && (
                  <div>
                    <strong>Card:</strong>{' '}
                    <span style={{ color: cardMeta.color, fontWeight: 700 }}>{cardMeta.label}</span>
                  </div>
                )}
              </div>

              <div className={styles.fileLinks}>
                {m.payment_screenshot_path ? (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.fileProof}`}
                    onClick={() => onReview(m)}
                  >
                    <ReceiptText size={12} aria-hidden="true" />
                    <span>Proof</span>
                  </button>
                ) : (
                  <span className={`${styles.fileBtn} ${styles.fileNone}`}>No Proof</span>
                )}
                {m.renewal_payment_path && (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.fileProof}`}
                    onClick={() => onReview(m)}
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                    <span>Renewal Proof</span>
                  </button>
                )}
                {m.selfie_path && (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.filePhoto}`}
                    onClick={() =>
                      onPreviewFile(CONFIG.BUCKET_SELFIE, m.selfie_path!, 'Passport Photo')
                    }
                  >
                    <ImageIcon size={12} aria-hidden="true" />
                    <span>Photo</span>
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
                    <FileText size={12} aria-hidden="true" />
                    <span>Aadhaar</span>
                  </button>
                )}
                {m.card_pdf_path && (
                  <button
                    type="button"
                    className={`${styles.fileBtn} ${styles.fileCardPdf}`}
                    onClick={() => onOpenCard(m.card_pdf_path!)}
                  >
                    <IdCard size={12} aria-hidden="true" />
                    <span>Card PDF</span>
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
            );
          })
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
