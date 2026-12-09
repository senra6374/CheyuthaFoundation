import type { Member } from '@/types/member';

export const RENEWAL_WINDOW_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export type EffectiveMembershipState =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'inactive'
  | 'pending'
  | 'rejected';

export interface MembershipStateSummary {
  state: EffectiveMembershipState;
  label: string;
  isApproved: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean;
  isInactive: boolean;
  daysRemaining: number | null;
  canRenew: boolean;
  recommendRenewal: boolean;
}

export function resolveEffectiveExpiryIso(member: Partial<Member>): string | null {
  if (member.expires_at) return member.expires_at;
  const issueDate = member.issued_at || member.created_at;
  if (!issueDate) return null;
  const d = new Date(issueDate);
  if (Number.isNaN(d.getTime())) return null;
  const years = Number(member.membership_duration_years) === 10 ? 10 : 1;
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString();
}

export function getMembershipStateSummary(
  member: Partial<Member>,
  nowInput: Date = new Date()
): MembershipStateSummary {
  const isApproved = member.membership_status === 'approved';
  const nowMs = nowInput.getTime();

  if (!isApproved) {
    const isRejected = member.membership_status === 'rejected' || member.payment_status === 'rejected';
    return {
      state: isRejected ? 'rejected' : 'pending',
      label: isRejected ? 'Rejected' : 'Pending Approval',
      isApproved: false,
      isExpired: false,
      isExpiringSoon: false,
      isInactive: member.status === 'inactive',
      daysRemaining: null,
      canRenew: false,
      recommendRenewal: false,
    };
  }

  const expiryIso = resolveEffectiveExpiryIso(member);
  const expiryMs = expiryIso ? Date.parse(expiryIso) : NaN;
  const hasValidExpiry = Number.isFinite(expiryMs);
  const daysRemaining = hasValidExpiry ? Math.ceil((expiryMs - nowMs) / DAY_MS) : null;
  const isExpired = hasValidExpiry ? expiryMs <= nowMs : false;
  const isInactive = member.status === 'inactive';
  const isExpiringSoon =
    !isInactive && !isExpired && daysRemaining !== null && daysRemaining <= RENEWAL_WINDOW_DAYS;
  const canRenew = Boolean(member.member_id);

  if (isInactive) {
    return {
      state: 'inactive',
      label: 'Inactive Membership',
      isApproved: true,
      isExpired,
      isExpiringSoon: false,
      isInactive: true,
      daysRemaining,
      canRenew,
      recommendRenewal: canRenew,
    };
  }

  if (isExpired) {
    return {
      state: 'expired',
      label: 'Expired Membership',
      isApproved: true,
      isExpired: true,
      isExpiringSoon: false,
      isInactive: false,
      daysRemaining,
      canRenew,
      recommendRenewal: canRenew,
    };
  }

  if (isExpiringSoon) {
    return {
      state: 'expiring_soon',
      label: 'Expiring Soon',
      isApproved: true,
      isExpired: false,
      isExpiringSoon: true,
      isInactive: false,
      daysRemaining,
      canRenew,
      recommendRenewal: canRenew,
    };
  }

  return {
    state: 'active',
    label: 'Active Membership',
    isApproved: true,
    isExpired: false,
    isExpiringSoon: false,
    isInactive: false,
    daysRemaining,
    canRenew,
    recommendRenewal: false,
  };
}

export function calculateRenewalDates(
  member: Partial<Member>,
  durationYears: number,
  nowInput: Date = new Date()
): {
  issuedAt: string;
  expiresAt: string;
  extendedFromExisting: boolean;
} {
  const years = Number(durationYears) === 10 ? 10 : 1;
  const now = new Date(nowInput.getTime());
  const currentExpiryIso = resolveEffectiveExpiryIso(member);
  const currentExpiryMs = currentExpiryIso ? Date.parse(currentExpiryIso) : NaN;

  const canExtendExisting =
    member.status === 'active' &&
    Number.isFinite(currentExpiryMs) &&
    currentExpiryMs > now.getTime();

  const baseDate = canExtendExisting ? new Date(currentExpiryMs) : new Date(now.getTime());
  const nextExpiry = new Date(baseDate.getTime());
  nextExpiry.setFullYear(nextExpiry.getFullYear() + years);

  return {
    issuedAt: now.toISOString(),
    expiresAt: nextExpiry.toISOString(),
    extendedFromExisting: canExtendExisting,
  };
}
