-- ============================================================================
-- Cheyutha Foundation: Idempotent Membership Expiry & Renewal Reminder Tracking
-- Run this migration in your Supabase SQL Editor before deploying.
-- ============================================================================

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS renewal_reminder_30d_sent_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS renewal_reminder_expired_sent_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_members_expiry_reminder
  ON public.members (expires_at)
  WHERE membership_status = 'approved';
