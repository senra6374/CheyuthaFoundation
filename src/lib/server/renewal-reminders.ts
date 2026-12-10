import type { SupabaseClient } from '@supabase/supabase-js';
import type { Member } from '@/types/member';
import {
  classifyExpiryReminderCandidate,
  getMembershipStateSummary,
  resolveEffectiveExpiryIso,
} from '@/lib/renewal';
import { isMailConfigured, sendRenewalReminderEmail } from '@/lib/server/mailer';
import { formatLongDate } from '@/lib/utils/format';

export interface BatchRenewalReminderResult {
  checkedCount: number;
  dueExpiringSoon: number;
  dueExpired: number;
  sentCount: number;
  failedCount: number;
  dryRun: boolean;
  failures: Array<{ memberId: string; reason: string }>;
}

export async function sendSingleMemberRenewalReminder(params: {
  supabase: SupabaseClient;
  member: Member;
  origin: string;
  now?: Date;
}): Promise<{ stage: 'expiring_soon' | 'expired'; sentAt: string }> {
  const { supabase, member, origin } = params;
  const now = params.now ?? new Date();

  if (member.membership_status !== 'approved' || !member.member_id) {
    throw new Error('Renewal reminders can only be sent to approved members.');
  }
  if (!(member.email || '').trim()) {
    throw new Error('Member does not have an email address on file.');
  }
  if (!isMailConfigured()) {
    throw new Error('Email delivery service is not configured on the server.');
  }

  const summary = getMembershipStateSummary(member, now);
  const stage: 'expiring_soon' | 'expired' =
    summary.isExpired || summary.isInactive ? 'expired' : 'expiring_soon';
  const expiryIso = resolveEffectiveExpiryIso(member);
  const expiryDateStr = expiryIso ? formatLongDate(expiryIso) : 'your expiry date';
  const renewUrl = `${origin}/status?id=${encodeURIComponent(member.member_id)}#renew`;

  await sendRenewalReminderEmail({
    fullName: member.full_name,
    email: member.email,
    memberId: member.member_id,
    expiryDate: expiryDateStr,
    renewUrl,
    stage,
    daysRemaining: summary.daysRemaining,
  });

  const sentAt = now.toISOString();
  const patch =
    stage === 'expired'
      ? { renewal_reminder_expired_sent_at: sentAt, updated_at: sentAt }
      : { renewal_reminder_30d_sent_at: sentAt, updated_at: sentAt };

  await supabase.from('members').update(patch).eq('id', member.id);

  return { stage, sentAt };
}

export async function sendBatchRenewalReminders(params: {
  supabase: SupabaseClient;
  origin: string;
  daysBefore?: number;
  dryRun?: boolean;
  now?: Date;
}): Promise<BatchRenewalReminderResult> {
  const { supabase, origin, dryRun = false } = params;
  const daysBefore = Math.min(90, Math.max(1, Math.floor(params.daysBefore ?? 30)));
  const now = params.now ?? new Date();

  const { data, error } = await supabase
    .from('members')
    .select(
      'id, member_id, full_name, email, status, membership_status, membership_duration_years, created_at, issued_at, expires_at, renewal_status, renewal_reminder_30d_sent_at, renewal_reminder_expired_sent_at'
    )
    .eq('membership_status', 'approved');

  if (error) {
    throw new Error(`Failed to load approved members: ${error.message}`);
  }

  const rows = (data || []) as Member[];
  const candidates: Array<{
    member: Member;
    stage: 'expiring_soon' | 'expired';
    daysRemaining: number | null;
    expiryIso: string | null;
  }> = [];

  let dueExpiringSoon = 0;
  let dueExpired = 0;

  for (const member of rows) {
    const decision = classifyExpiryReminderCandidate(member, daysBefore, now);
    if (!decision) continue;
    if (decision.stage === 'expired') dueExpired++;
    else dueExpiringSoon++;
    candidates.push({ member, ...decision });
  }

  if (dryRun || candidates.length === 0) {
    return {
      checkedCount: rows.length,
      dueExpiringSoon,
      dueExpired,
      sentCount: 0,
      failedCount: 0,
      dryRun,
      failures: [],
    };
  }

  if (!isMailConfigured()) {
    throw new Error('Email delivery service is not configured on the server.');
  }

  let sentCount = 0;
  let failedCount = 0;
  const failures: Array<{ memberId: string; reason: string }> = [];
  const nowIso = now.toISOString();

  for (const item of candidates) {
    const member = item.member;
    const memberId = member.member_id || member.id;
    const expiryDateStr = item.expiryIso ? formatLongDate(item.expiryIso) : 'your expiry date';
    const renewUrl = `${origin}/status?id=${encodeURIComponent(memberId)}#renew`;

    try {
      await sendRenewalReminderEmail({
        fullName: member.full_name,
        email: member.email,
        memberId,
        expiryDate: expiryDateStr,
        renewUrl,
        stage: item.stage,
        daysRemaining: item.daysRemaining,
      });

      const patch =
        item.stage === 'expired'
          ? { renewal_reminder_expired_sent_at: nowIso, updated_at: nowIso }
          : { renewal_reminder_30d_sent_at: nowIso, updated_at: nowIso };
      await supabase.from('members').update(patch).eq('id', member.id);
      sentCount++;
    } catch (err) {
      failedCount++;
      failures.push({
        memberId,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    checkedCount: rows.length,
    dueExpiringSoon,
    dueExpired,
    sentCount,
    failedCount,
    dryRun: false,
    failures,
  };
}
