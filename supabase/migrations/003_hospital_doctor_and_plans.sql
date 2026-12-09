-- ============================================================================
-- Cheyutha Foundation: Optional Hospital/Doctor Fields & 1-Year / 10-Year Plans
-- Run this migration in your Supabase SQL Editor before deploying.
-- ============================================================================

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS hospital_name TEXT,
  ADD COLUMN IF NOT EXISTS doctor_name TEXT;
