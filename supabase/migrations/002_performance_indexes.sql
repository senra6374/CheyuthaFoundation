-- ============================================================================
-- Cheyutha Foundation: Performance Indexes for Public Lookups & Admin Filters
-- Run this migration in your Supabase SQL Editor to speed up query paths.
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_members_application_id
  ON public.members (application_id)
  WHERE application_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_members_member_id_desc
  ON public.members (member_id DESC)
  WHERE member_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_members_mobile_created_at
  ON public.members (mobile_number, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_members_created_at_desc
  ON public.members (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_members_status_filters
  ON public.members (payment_status, membership_status, created_at DESC);
