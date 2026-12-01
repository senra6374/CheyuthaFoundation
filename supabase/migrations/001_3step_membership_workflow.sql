-- ============================================================================
-- Cheyutha Foundation: 3-Step Membership Registration & Payment Verification
-- Run this migration in your Supabase SQL Editor before using the new workflow.
-- ============================================================================

-- 1. Extend members table with application, payment, and validity columns
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS application_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'under_review',
  ADD COLUMN IF NOT EXISTS membership_status TEXT NOT NULL DEFAULT 'pending_approval',
  ADD COLUMN IF NOT EXISTS payment_screenshot_path TEXT,
  ADD COLUMN IF NOT EXISTS payment_amount INTEGER NOT NULL DEFAULT 250,
  ADD COLUMN IF NOT EXISTS membership_duration_years INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS issued_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_by TEXT,
  ADD COLUMN IF NOT EXISTS email_error TEXT;

-- Allow member_id and card_pdf_path to be NULL while application is pending admin approval
ALTER TABLE public.members
  ALTER COLUMN member_id DROP NOT NULL,
  ALTER COLUMN card_pdf_path DROP NOT NULL;

-- Backfill existing approved/active records so legacy data remains valid
UPDATE public.members
SET
  application_id = COALESCE(application_id, 'APP-' || member_id),
  payment_status = CASE WHEN status = 'active' THEN 'verified' ELSE payment_status END,
  membership_status = CASE WHEN status = 'active' THEN 'approved' ELSE membership_status END,
  issued_at = COALESCE(issued_at, created_at),
  expires_at = COALESCE(expires_at, created_at + INTERVAL '1 year')
WHERE member_id IS NOT NULL AND application_id IS NULL;

-- Useful indexes for lookup and admin filtering
CREATE INDEX IF NOT EXISTS idx_members_application_id ON public.members (application_id);
CREATE INDEX IF NOT EXISTS idx_members_payment_status ON public.members (payment_status);
CREATE INDEX IF NOT EXISTS idx_members_membership_status ON public.members (membership_status);
CREATE INDEX IF NOT EXISTS idx_members_mobile_number ON public.members (mobile_number);

-- 2. Create private storage bucket for UPI payment screenshots
INSERT INTO storage.buckets (id, name, public)
VALUES ('payment-screenshots', 'payment-screenshots', false)
ON CONFLICT (id) DO NOTHING;

-- Allow public/anon uploads to payment-screenshots (for registration & resubmission)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'Allow anon upload payment screenshots'
  ) THEN
    CREATE POLICY "Allow anon upload payment screenshots"
      ON storage.objects FOR INSERT
      TO anon, authenticated
      WITH CHECK (bucket_id = 'payment-screenshots');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'Allow authenticated read payment screenshots'
  ) THEN
    CREATE POLICY "Allow authenticated read payment screenshots"
      ON storage.objects FOR SELECT
      TO anon, authenticated
      USING (bucket_id = 'payment-screenshots');
  END IF;
END $$;
