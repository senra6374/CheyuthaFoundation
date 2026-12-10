'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, RefreshCw, FileSpreadsheet, BellRing } from 'lucide-react';
import { CONFIG, type MembershipPlanId } from '@/lib/config';
import {
  classifyExpiryReminderCandidate,
  getMembershipStateSummary,
} from '@/lib/renewal';
import { formatLongDate } from '@/lib/utils/format';
import { clearStoredAdminSession, getValidAdminToken, logoutAdmin } from '@/lib/admin-auth';
import type { Member, MemberUpdate } from '@/types/member';
import { StatsGrid } from './StatsGrid';
import { MembersTable } from './MembersTable';
import { CustomSelect, type SelectOption } from '@/components/ui/CustomSelect';
import styles from './AdminDashboard.module.css';

const ReviewApplicationModal = dynamic(
  () => import('./ReviewApplicationModal').then((m) => m.ReviewApplicationModal),
  { ssr: false }
);
const CardPreviewModal = dynamic(
  () => import('./CardPreviewModal').then((m) => m.CardPreviewModal),
  { ssr: false }
);
const EditMemberModal = dynamic(
  () => import('./EditMemberModal').then((m) => m.EditMemberModal),
  { ssr: false }
);
const DeleteConfirmModal = dynamic(
  () => import('./DeleteConfirmModal').then((m) => m.DeleteConfirmModal),
  { ssr: false }
);
const ImagePreviewModal = dynamic(
  () => import('./ImagePreviewModal').then((m) => m.ImagePreviewModal),
  { ssr: false }
);

const PER_PAGE = 20;

const PAYMENT_STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Payment Status' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'verified', label: 'Verified' },
  { value: 'rejected', label: 'Rejected' },
];

const MEMBERSHIP_STATUS_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Membership Status' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

const DATE_FILTER_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'month', label: 'This Month' },
  { value: 'custom', label: 'Custom Date' },
];

const CARD_STATE_OPTIONS: SelectOption[] = [
  { value: '', label: 'All Card States' },
  { value: 'active', label: 'Active Membership' },
  { value: 'inactive', label: 'Inactive Membership' },
  { value: 'expiring_soon', label: 'Expiring Soon (≤60d)' },
  { value: 'expired', label: 'Expired Membership' },
  { value: 'renewal_pending', label: 'Renewal Pending Review' },
  { value: 'renewal_rejected', label: 'Renewal Rejected' },
];

export function AdminDashboard() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [membershipFilter, setMembershipFilter] = useState('');
  const [cardStateFilter, setCardStateFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [customDate, setCustomDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [sendingReminders, setSendingReminders] = useState(false);

  const [reviewingMember, setReviewingMember] = useState<Member | null>(null);
  const [previewingCardMember, setPreviewingCardMember] = useState<Member | null>(null);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [deletingMember, setDeletingMember] = useState<Member | null>(null);
  const [imagePreview, setImagePreview] = useState<{ title: string; url: string } | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const pendingCardJobsRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingCardJobsRef.current > 0) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const getFreshToken = useCallback(async (): Promise<string> => {
    return getValidAdminToken();
  }, []);

  const fetchMembers = useCallback(async () => {
    const token = await getFreshToken();
    const params = new URLSearchParams();
    if (paymentFilter) params.set('paymentStatus', paymentFilter);
    if (membershipFilter) params.set('membershipStatus', membershipFilter);

    const res = await fetch(`/api/admin/applications?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (res.status === 401) {
      clearStoredAdminSession();
      router.replace('/admin/login');
      return null;
    }
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      members?: Member[];
      error?: string;
    };
    if (!res.ok || !payload.ok) {
      throw new Error(payload.error || 'Failed to load applications');
    }
    return payload.members || [];
  }, [paymentFilter, membershipFilter, getFreshToken, router]);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchMembers();
      if (rows !== null) {
        setMembers(rows);
        setCurrentPage(1);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.toLowerCase().includes('session expired')) {
        router.replace('/admin/login');
        return;
      }
      showToast('Failed to load: ' + msg, 'error');
      setMembers([]);
    } finally {
      setLoading(false);
    }
  }, [fetchMembers, showToast, router]);

  useEffect(() => {
    let cancelled = false;
    getFreshToken()
      .then(() => {
        if (!cancelled) {
          setAuthChecked(true);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('session') || msg.toLowerCase().includes('unauthorized')) {
          router.replace('/admin/login');
        } else {
          setConfigError(msg || 'Unable to verify admin session.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [getFreshToken, router]);

  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;
    fetchMembers()
      .then((rows) => {
        if (cancelled || rows === null) return;
        setMembers(rows);
        setCurrentPage(1);
      })
      .catch((e) => {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.toLowerCase().includes('session expired')) {
          router.replace('/admin/login');
          return;
        }
        showToast('Failed to load: ' + msg, 'error');
        setMembers([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authChecked, fetchMembers, showToast, router]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    const nowMs = now.getTime();
    const todayStr = now.toISOString().slice(0, 10);
    const localTodayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    return members.filter((m) => {
      const matchesSearch =
        !q ||
        (m.full_name || '').toLowerCase().includes(q) ||
        (m.application_id || '').toLowerCase().includes(q) ||
        (m.member_id || '').toLowerCase().includes(q) ||
        (m.mobile_number || '').includes(q) ||
        (m.email || '').toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (cardStateFilter) {
        if (cardStateFilter === 'renewal_pending') {
          if (m.renewal_status !== 'pending_review') return false;
        } else if (cardStateFilter === 'renewal_rejected') {
          if (m.renewal_status !== 'rejected') return false;
        } else {
          const summary = getMembershipStateSummary(m, now);
          if (cardStateFilter === 'active' && summary.state !== 'active') return false;
          if (cardStateFilter === 'inactive' && summary.state !== 'inactive') return false;
          if (cardStateFilter === 'expired' && summary.state !== 'expired') return false;
          if (cardStateFilter === 'expiring_soon' && summary.state !== 'expiring_soon') return false;
        }
      }

      if (!dateFilter) return true;
      if (!m.created_at) return false;

      const createdMs = Date.parse(m.created_at);
      if (!Number.isFinite(createdMs)) return false;

      if (dateFilter === '7d') {
        return nowMs - createdMs <= sevenDaysMs;
      }
      if (dateFilter === '30d') {
        return nowMs - createdMs <= thirtyDaysMs;
      }

      const created = new Date(m.created_at);
      if (dateFilter === 'month') {
        return created.getFullYear() === curYear && created.getMonth() === curMonth;
      }

      const createdLocalStr = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(created.getDate()).padStart(2, '0')}`;

      if (dateFilter === 'today') {
        return createdLocalStr === localTodayStr || m.created_at.slice(0, 10) === todayStr;
      }
      if (dateFilter === 'custom' && customDate) {
        return createdLocalStr === customDate;
      }
      return true;
    });
  }, [members, searchQuery, cardStateFilter, dateFilter, customDate]);

  const dueReminderCount = useMemo(() => {
    const now = new Date();
    let count = 0;
    for (const m of members) {
      if (classifyExpiryReminderCandidate(m, 30, now)) count++;
    }
    return count;
  }, [members]);

  const handleLogout = async () => {
    await logoutAdmin();
    router.replace('/admin/login');
  };

  const handleDownloadWeeklyReport = async () => {
    if (downloadingReport) return;
    setDownloadingReport(true);
    try {
      const token = await getFreshToken();
      const params = new URLSearchParams({ range: '7d' });
      if (paymentFilter) params.set('paymentStatus', paymentFilter);
      if (membershipFilter) params.set('membershipStatus', membershipFilter);

      const res = await fetch(`/api/admin/reports/weekly?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.status === 401) {
        clearStoredAdminSession();
        router.replace('/admin/login');
        return;
      }
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || 'Failed to generate Excel report');
      }

      const arrayBuffer = await res.arrayBuffer();
      const blob = new Blob([arrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const disposition = res.headers.get('content-disposition') || '';
      const nameMatch = disposition.match(/filename="?([^";]+)"?/i);
      const rawName =
        nameMatch?.[1]?.trim() ||
        `cheyutha-weekly-report-${new Date().toISOString().slice(0, 10)}.xlsx`;
      const filename = rawName.toLowerCase().endsWith('.xlsx') ? rawName : `${rawName}.xlsx`;

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.style.display = 'none';
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);

      showToast('Weekly Excel report downloaded!', 'success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Report download failed: ' + msg, 'error');
    } finally {
      setDownloadingReport(false);
    }
  };

  const getAdminSignedUrl = useCallback(
    async (bucket: string, path: string, expiresIn = 300): Promise<string> => {
      const token = await getFreshToken();
      const res = await fetch('/api/admin/files/signed-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bucket, path, expiresIn }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        signedUrl?: string;
        error?: string;
      };
      if (!res.ok || !payload.ok || !payload.signedUrl) {
        throw new Error(payload.error || 'Could not generate signed URL');
      }
      return payload.signedUrl;
    },
    [getFreshToken]
  );

  const handlePreviewFile = async (bucket: string, path: string, label: string) => {
    try {
      const url = await getAdminSignedUrl(bucket, path, 300);
      setImagePreview({ title: label, url });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Could not load file: ' + msg, 'error');
    }
  };

  const handleOpenCard = async (path: string) => {
    try {
      const url = await getAdminSignedUrl(CONFIG.BUCKET_CARDS, path, 300);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Could not open card: ' + msg, 'error');
    }
  };

  const issueCardPdfInBackground = useCallback(
    (params: {
      rowId: string;
      fullName: string;
      age: number | string | null;
      gender: string;
      memberId: string;
      issuedAt: string;
      expiresAt: string;
      durationYears: number;
      photoUrl: string | null;
      isRenewal?: boolean;
    }) => {
      pendingCardJobsRef.current += 1;
      void (async () => {
        try {
          const { renderHealthCardPdfBlob } = await import('@/lib/utils/render-card-pdf');
          const pdfBlob = await renderHealthCardPdfBlob({
            fullName: params.fullName,
            memberId: params.memberId,
            age: params.age ?? '—',
            gender: params.gender || '—',
            issueDate: formatLongDate(params.issuedAt),
            expiryDate: formatLongDate(params.expiresAt),
            verifyUrl: `${window.location.origin}/verify?id=${encodeURIComponent(params.memberId)}`,
            durationYears: params.durationYears === 10 ? 10 : 1,
            photoUrl: params.photoUrl,
          });

          const fd = new FormData();
          fd.append('pdfFile', new File([pdfBlob], 'card.pdf', { type: 'application/pdf' }));
          fd.append('sendEmail', 'true');
          fd.append('asyncEmail', 'true');
          if (params.isRenewal) fd.append('isRenewal', 'true');

          const freshToken = await getFreshToken();
          const regenRes = await fetch(`/api/admin/applications/${params.rowId}/regenerate-card`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${freshToken}`,
            },
            body: fd,
          });
          const regenPayload = (await regenRes.json().catch(() => ({}))) as {
            ok?: boolean;
            cardPdfPath?: string;
            emailSent?: boolean;
            emailQueued?: boolean;
            error?: string;
          };
          if (!regenRes.ok || !regenPayload.ok) {
            throw new Error(regenPayload.error || 'Card PDF generation failed');
          }

          const emailOk = Boolean(regenPayload.emailSent || regenPayload.emailQueued);
          const cardPdfPath = regenPayload.cardPdfPath || `${params.memberId}/card.pdf`;

          setMembers((prev) =>
            prev.map((m) =>
              m.id === params.rowId
                ? {
                    ...m,
                    card_pdf_path: cardPdfPath,
                    email_status: emailOk ? 'sent' : 'failed',
                  }
                : m
            )
          );
          const actionLabel = params.isRenewal ? 'Renewed card PDF' : 'Card PDF';
          showToast(
            emailOk
              ? `${actionLabel} issued & email sent for ${params.memberId}!`
              : `${actionLabel} saved for ${params.memberId}, but email failed — use Retry Email.`,
            emailOk ? 'success' : 'error'
          );
        } catch (bgErr) {
          const msg = bgErr instanceof Error ? bgErr.message : String(bgErr);
          showToast(`Saved (${params.memberId}), but PDF issue failed: ${msg}`, 'error');
        } finally {
          pendingCardJobsRef.current = Math.max(0, pendingCardJobsRef.current - 1);
        }
      })();
    },
    [getFreshToken, showToast]
  );

  const handleApproveApplication = async (member: Member, cachedPhotoUrl?: string | null) => {
    try {
      const token = await getFreshToken();
      const res = await fetch(`/api/admin/applications/${member.id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ deferPdf: true, skipPhotoUrl: Boolean(cachedPhotoUrl) }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        alreadyApproved?: boolean;
        memberId?: string;
        issuedAt?: string;
        expiresAt?: string;
        photoUrl?: string | null;
        emailSent?: boolean;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Approval failed');
      }

      const assignedMemberId = payload.memberId || member.member_id;

      // Update UI immediately so approval feels instant (<0.4s)
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id
            ? {
                ...m,
                member_id: assignedMemberId,
                payment_status: 'verified',
                membership_status: 'approved',
                status: 'active',
                issued_at: payload.issuedAt || m.issued_at,
                expires_at: payload.expiresAt || m.expires_at,
              }
            : m
        )
      );
      setReviewingMember(null);

      if (!payload.alreadyApproved && assignedMemberId && payload.issuedAt && payload.expiresAt) {
        showToast(`Approved (${assignedMemberId})! Issuing Card PDF & email…`, 'success');
        issueCardPdfInBackground({
          rowId: member.id,
          fullName: member.full_name,
          age: member.age ?? '—',
          gender: member.gender || '—',
          memberId: assignedMemberId,
          issuedAt: payload.issuedAt,
          expiresAt: payload.expiresAt,
          durationYears: Number(member.membership_duration_years) === 10 ? 10 : 1,
          photoUrl: cachedPhotoUrl ?? payload.photoUrl ?? null,
        });
      } else {
        showToast(
          payload.emailSent
            ? `Approved (${assignedMemberId}) & emailed Membership Card PDF!`
            : `Approved (${assignedMemberId})`,
          'success'
        );
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Approval failed: ' + msg, 'error');
    }
  };

  const handleApproveRenewal = async (
    member: Member,
    planId: MembershipPlanId,
    cachedPhotoUrl?: string | null
  ) => {
    try {
      const token = await getFreshToken();
      const res = await fetch(`/api/admin/applications/${member.id}/renew`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'approve',
          plan: planId,
          deferPdf: true,
          skipPhotoUrl: Boolean(cachedPhotoUrl),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        memberId?: string;
        issuedAt?: string;
        expiresAt?: string;
        durationYears?: number;
        paymentAmount?: number;
        renewalCount?: number;
        photoUrl?: string | null;
        error?: string;
      };
      if (!res.ok || !payload.ok || !payload.memberId || !payload.issuedAt || !payload.expiresAt) {
        throw new Error(payload.error || 'Renewal approval failed');
      }

      const years = payload.durationYears === 10 ? 10 : 1;
      const amount = payload.paymentAmount === 1000 ? 1000 : 250;

      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id
            ? {
                ...m,
                status: 'active',
                membership_status: 'approved',
                payment_status: 'verified',
                membership_duration_years: years,
                payment_amount: amount,
                issued_at: payload.issuedAt!,
                expires_at: payload.expiresAt!,
                last_renewed_at: payload.issuedAt!,
                renewal_count: payload.renewalCount ?? (m.renewal_count || 0) + 1,
                renewal_status: 'none',
                renewal_plan_years: null,
                renewal_amount: null,
                renewal_rejection_reason: null,
              }
            : m
        )
      );
      setReviewingMember(null);
      showToast(`Renewed (${payload.memberId})! Generating updated Card PDF & email…`, 'success');

      issueCardPdfInBackground({
        rowId: member.id,
        fullName: member.full_name,
        age: member.age ?? '—',
        gender: member.gender || '—',
        memberId: payload.memberId,
        issuedAt: payload.issuedAt,
        expiresAt: payload.expiresAt,
        durationYears: years,
        photoUrl: cachedPhotoUrl ?? payload.photoUrl ?? null,
        isRenewal: true,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Renewal failed: ' + msg, 'error');
    }
  };

  const handleRejectRenewal = async (member: Member, reason: string) => {
    try {
      const token = await getFreshToken();
      const res = await fetch(`/api/admin/applications/${member.id}/renew`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'reject', rejectionReason: reason }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        emailSent?: boolean;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Renewal rejection failed');
      }
      setReviewingMember(null);
      showToast(
        payload.emailSent
          ? 'Renewal payment rejected & member notified via email.'
          : 'Renewal payment rejected.',
        'success'
      );
      await loadMembers();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Renewal rejection failed: ' + msg, 'error');
    }
  };

  const handleSendBatchReminders = async () => {
    if (sendingReminders) return;
    setSendingReminders(true);
    try {
      const token = await getFreshToken();
      const res = await fetch('/api/cron/renewal-reminders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ daysBefore: 30 }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        sentCount?: number;
        failedCount?: number;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Could not send renewal reminders.');
      }
      const sent = payload.sentCount || 0;
      const failed = payload.failedCount || 0;
      showToast(
        sent > 0
          ? `Sent ${sent} renewal reminder email(s)${failed ? ` (${failed} failed)` : ''}.`
          : 'No members currently due for an expiry reminder.',
        failed > 0 && sent === 0 ? 'error' : 'success'
      );
      await loadMembers();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Reminder dispatch failed: ' + msg, 'error');
    } finally {
      setSendingReminders(false);
    }
  };

  const handleSendSingleReminder = async (member: Member) => {
    try {
      const token = await getFreshToken();
      const res = await fetch(`/api/admin/applications/${member.id}/remind-renewal`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        stage?: 'expiring_soon' | 'expired';
        sentAt?: string;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Could not send reminder email.');
      }
      if (payload.sentAt) {
        const sentAt = payload.sentAt;
        setMembers((prev) =>
          prev.map((m) =>
            m.id === member.id
              ? payload.stage === 'expired'
                ? { ...m, renewal_reminder_expired_sent_at: sentAt }
                : { ...m, renewal_reminder_30d_sent_at: sentAt }
              : m
          )
        );
      }
      showToast(`Renewal reminder email sent to ${member.email}.`, 'success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Reminder failed: ' + msg, 'error');
    }
  };

  const handleRejectApplication = async (member: Member, reason: string) => {
    try {
      const token = await getFreshToken();
      const res = await fetch(`/api/admin/applications/${member.id}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rejectionReason: reason }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        emailSent?: boolean;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Rejection failed');
      }
      setReviewingMember(null);
      showToast(
        payload.emailSent
          ? 'Payment rejected & applicant notified via email.'
          : 'Payment rejected, but email failed — use Retry Email.',
        payload.emailSent ? 'success' : 'error'
      );
      await loadMembers();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Rejection failed: ' + msg, 'error');
    }
  };

  const handleRetryEmail = async (member: Member) => {
    setResendingId(member.id);
    try {
      const token = await getFreshToken();
      const res = await fetch(`/api/admin/applications/${member.id}/retry-email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Email send failed');
      }
      showToast(`Email sent to ${member.email}`, 'success');
      await loadMembers();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Email failed: ' + msg, 'error');
    } finally {
      setResendingId(null);
    }
  };

  const handleSaveEdit = async (id: string, updates: MemberUpdate) => {
    try {
      const token = await getFreshToken();
      const res = await fetch(`/api/admin/applications/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Update failed');
      }
      setEditingMember(null);
      showToast('Member updated successfully!', 'success');
      await loadMembers();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Update failed: ' + msg, 'error');
    }
  };

  const handleConfirmDelete = async (member: Member) => {
    try {
      const token = await getFreshToken();
      const res = await fetch(`/api/admin/applications/${member.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Delete failed');
      }

      setDeletingMember(null);
      showToast('Application deleted successfully.', 'success');
      await loadMembers();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast('Delete failed: ' + msg, 'error');
    }
  };

  if (configError) {
    return (
      <div className={styles.loginScreen}>
        <div className={styles.loginBox} style={{ textAlign: 'center' }}>
          <h2>Admin Configuration Error</h2>
          <p>{configError}</p>
          <p style={{ fontSize: '0.85rem', marginTop: 8 }}>
            Ensure <code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code> (plus{' '}
            <code>SUPABASE_SERVICE_ROLE_KEY</code> if RLS is restricted) are configured in Vercel
            Environment Variables and that your Supabase project is active, then redeploy.
          </p>
          <Link href="/" className={styles.btnPublicSite} style={{ marginTop: 14, display: 'inline-block' }}>
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  if (!authChecked) {
    return (
      <div className={styles.loginScreen}>
        <div className={styles.spinner} />
      </div>
    );
  }

  return (
    <>
      <header className={styles.header}>
        <div className={styles.logo}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/img/cheyutha_logo_sm.webp"
            alt="Logo"
            width={40}
            height={42}
            decoding="async"
          />
          <div>
            <span>Cheyutha Foundation</span>
            <small>Membership &amp; Payment Verification Registry</small>
          </div>
        </div>
        <div className={styles.headerRight}>
          <Link href="/" className={styles.btnPublicSite}>
            Public Site
          </Link>
          <span className={styles.badgeAdmin}>ADMIN</span>
          <button type="button" className={styles.btnLogout} onClick={handleLogout}>
            Logout
          </button>
        </div>
      </header>

      <main className={styles.main}>
        <StatsGrid members={members} />

        <div className={styles.toolbar}>
          <div className={styles.searchBox}>
            <Search size={16} className={styles.searchIcon} />
            <input
              type="text"
              placeholder="Search by name, Application ID, Member ID, or mobile…"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className={styles.filterDropdown}>
            <CustomSelect
              id="paymentStatusFilter"
              value={paymentFilter}
              options={PAYMENT_STATUS_OPTIONS}
              placeholder="All Payment Status"
              onChange={(val) => {
                setPaymentFilter(val);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className={styles.filterDropdown}>
            <CustomSelect
              id="membershipStatusFilter"
              value={membershipFilter}
              options={MEMBERSHIP_STATUS_OPTIONS}
              placeholder="All Membership Status"
              onChange={(val) => {
                setMembershipFilter(val);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className={styles.filterDropdown}>
            <CustomSelect
              id="cardStateFilter"
              value={cardStateFilter}
              options={CARD_STATE_OPTIONS}
              placeholder="All Card States"
              onChange={(val) => {
                setCardStateFilter(val);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className={styles.filterDropdown}>
            <CustomSelect
              id="dateFilter"
              value={dateFilter}
              options={DATE_FILTER_OPTIONS}
              placeholder="All Dates"
              onChange={(val) => {
                setDateFilter(val);
                if (val !== 'custom') setCustomDate('');
                setCurrentPage(1);
              }}
            />
          </div>

          {dateFilter === 'custom' && (
            <input
              type="date"
              aria-label="Filter by specific date"
              className={styles.dateInput}
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.target.value);
                setCurrentPage(1);
              }}
            />
          )}

          <button type="button" className={styles.btnRefresh} onClick={loadMembers}>
            <RefreshCw size={14} /> Refresh
          </button>

          <button
            type="button"
            className={styles.btnReport}
            disabled={downloadingReport}
            onClick={handleDownloadWeeklyReport}
          >
            <FileSpreadsheet size={15} aria-hidden="true" />
            <span>{downloadingReport ? 'Exporting…' : 'Weekly Report (.xlsx)'}</span>
          </button>
        </div>

        {dueReminderCount > 0 && (
          <div className={styles.reminderBanner} role="status">
            <div className={styles.reminderBannerText}>
              <BellRing size={16} aria-hidden="true" />
              <span>
                <strong>{dueReminderCount}</strong> member{dueReminderCount === 1 ? '' : 's'}{' '}
                expiring within 30 days or already expired need a renewal reminder email.
              </span>
            </div>
            <button
              type="button"
              className={styles.btnReminder}
              disabled={sendingReminders}
              onClick={handleSendBatchReminders}
            >
              {sendingReminders ? 'Sending Reminders…' : 'Send Renewal Reminders'}
            </button>
          </div>
        )}

        <MembersTable
          members={filteredMembers}
          loading={loading}
          currentPage={currentPage}
          perPage={PER_PAGE}
          resendingId={resendingId}
          onPageChange={(page) => {
            setCurrentPage(page);
            window.scrollTo(0, 0);
          }}
          onPreviewFile={handlePreviewFile}
          onOpenCard={handleOpenCard}
          onReview={setReviewingMember}
          onPreviewCard={setPreviewingCardMember}
          onResendEmail={handleRetryEmail}
          onEdit={setEditingMember}
          onDelete={setDeletingMember}
        />
      </main>

      {reviewingMember && (
        <ReviewApplicationModal
          key={reviewingMember.id}
          member={reviewingMember}
          getToken={getFreshToken}
          onClose={() => setReviewingMember(null)}
          onApprove={handleApproveApplication}
          onReject={handleRejectApplication}
          onRetryEmail={handleRetryEmail}
          onRenewApprove={handleApproveRenewal}
          onRenewReject={handleRejectRenewal}
          onSendRenewalReminder={handleSendSingleReminder}
        />
      )}

      {previewingCardMember && (
        <CardPreviewModal
          key={previewingCardMember.id}
          member={previewingCardMember}
          getToken={getFreshToken}
          onClose={() => setPreviewingCardMember(null)}
          onCardRegenerated={loadMembers}
        />
      )}

      {editingMember && (
        <EditMemberModal
          key={editingMember.id}
          member={editingMember}
          onClose={() => setEditingMember(null)}
          onSave={handleSaveEdit}
        />
      )}

      {deletingMember && (
        <DeleteConfirmModal
          member={deletingMember}
          onClose={() => setDeletingMember(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {imagePreview && (
        <ImagePreviewModal preview={imagePreview} onClose={() => setImagePreview(null)} />
      )}

      {toast && (
        <div
          className={`${styles.toast} ${
            toast.type === 'success' ? styles.toastSuccess : styles.toastError
          }`}
        >
          {toast.msg}
        </div>
      )}
    </>
  );
}
