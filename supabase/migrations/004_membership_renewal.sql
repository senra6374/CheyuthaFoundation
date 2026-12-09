-- ============================================================================
-- Cheyutha Foundation: Membership Renewal & Active/Inactive Tracking
-- Run this migration in your Supabase SQL Editor before deploying.
-- ============================================================================

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS renewal_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS renewal_plan_years INTEGER,
  ADD COLUMN IF NOT EXISTS renewal_amount INTEGER,
  ADD COLUMN IF NOT EXISTS renewal_payment_path TEXT,
  ADD COLUMN IF NOT EXISTS renewal_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS renewal_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_renewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS renewal_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_members_renewal_status ON public.members (renewal_status);
CREATE INDEX IF NOT EXISTS idx_members_expires_at ON public.members (expires_at);
CREATE INDEX IF NOT EXISTS idx_members_status ON public.members (status);
