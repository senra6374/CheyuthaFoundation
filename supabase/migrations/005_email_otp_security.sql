
CREATE TABLE IF NOT EXISTS public.email_otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  expires_at TIMESTAMPTZ NOT NULL,
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  invalidated_at TIMESTAMPTZ NULL,
  verified_at TIMESTAMPTZ NULL,
  consumed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_otp_challenges_email_created
  ON public.email_otp_challenges (email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_otp_challenges_expires
  ON public.email_otp_challenges (expires_at);

CREATE INDEX IF NOT EXISTS idx_email_otp_challenges_active
  ON public.email_otp_challenges (email)
  WHERE verified_at IS NULL AND invalidated_at IS NULL AND consumed_at IS NULL;

-- 2. Single-Use Email Verifications Table
CREATE TABLE IF NOT EXISTS public.email_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id UUID NOT NULL REFERENCES public.email_otp_challenges(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ NULL,
  consumed_application_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_email_verifications_challenge UNIQUE (challenge_id)
);

CREATE INDEX IF NOT EXISTS idx_email_verifications_email
  ON public.email_verifications (email);

CREATE INDEX IF NOT EXISTS idx_email_verifications_expires
  ON public.email_verifications (expires_at);

-- 3. Persistent Shared Rate-Limiting Buckets
CREATE TABLE IF NOT EXISTS public.rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at
  ON public.rate_limits (reset_at);

-- 4. Minimal Security Monitoring Events (hashed email only; no OTPs or secrets)
CREATE TABLE IF NOT EXISTS public.otp_security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  ip_address TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_security_events_type_created
  ON public.otp_security_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_otp_security_events_email_created
  ON public.otp_security_events (email_hash, created_at DESC);

-- 5. Strict Row Level Security & Direct Table Lockdown
ALTER TABLE public.email_otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_security_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.email_otp_challenges FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.email_verifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.otp_security_events FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.email_otp_challenges TO service_role;
GRANT ALL ON TABLE public.email_verifications TO service_role;
GRANT ALL ON TABLE public.rate_limits TO service_role;
GRANT ALL ON TABLE public.otp_security_events TO service_role;

-- 6. Atomic Persistent Rate Limiter RPC
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_key TEXT,
  p_limit INTEGER,
  p_window_ms BIGINT
)
RETURNS TABLE (
  allowed BOOLEAN,
  remaining INTEGER,
  retry_after_sec INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_count INTEGER;
  v_reset_at TIMESTAMPTZ;
  v_retry INTEGER;
BEGIN
  INSERT INTO public.rate_limits (bucket_key, count, reset_at)
  VALUES (p_key, 1, v_now + (p_window_ms * INTERVAL '1 millisecond'))
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    count = CASE
      WHEN public.rate_limits.reset_at <= v_now THEN 1
      ELSE public.rate_limits.count + 1
    END,
    reset_at = CASE
      WHEN public.rate_limits.reset_at <= v_now THEN v_now + (p_window_ms * INTERVAL '1 millisecond')
      ELSE public.rate_limits.reset_at
    END
  RETURNING public.rate_limits.count, public.rate_limits.reset_at
  INTO v_count, v_reset_at;

  v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_reset_at - v_now)))::INTEGER);

  RETURN QUERY SELECT
    (v_count <= p_limit),
    GREATEST(0, p_limit - v_count),
    v_retry;
END;
$$;

-- 7. Atomic Issue OTP Challenge RPC (enforces 60s cooldown, 3/hour cap, invalidates prior active)
CREATE OR REPLACE FUNCTION public.issue_email_otp_challenge(
  p_challenge_id UUID,
  p_email TEXT,
  p_otp_hash TEXT,
  p_ttl_seconds INTEGER,
  p_max_attempts INTEGER,
  p_cooldown_seconds INTEGER,
  p_hourly_limit INTEGER
)
RETURNS TABLE (
  status TEXT,
  retry_after_sec INTEGER,
  challenge_id UUID,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_last_sent TIMESTAMPTZ;
  v_oldest_hour TIMESTAMPTZ;
  v_hour_count INTEGER;
  v_cooldown_rem INTEGER;
  v_expires TIMESTAMPTZ;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('otp_issue:' || p_email));

  SELECT c.last_sent_at
  INTO v_last_sent
  FROM public.email_otp_challenges c
  WHERE c.email = p_email
  ORDER BY c.created_at DESC
  LIMIT 1;

  IF v_last_sent IS NOT NULL AND v_last_sent + make_interval(secs => p_cooldown_seconds) > v_now THEN
    v_cooldown_rem := GREATEST(
      1,
      CEIL(EXTRACT(EPOCH FROM (v_last_sent + make_interval(secs => p_cooldown_seconds) - v_now)))::INTEGER
    );
    RETURN QUERY SELECT 'COOLDOWN'::TEXT, v_cooldown_rem, NULL::UUID, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT COUNT(*)::INTEGER, MIN(c.created_at)
  INTO v_hour_count, v_oldest_hour
  FROM public.email_otp_challenges c
  WHERE c.email = p_email
    AND c.created_at >= v_now - INTERVAL '1 hour';

  IF v_hour_count >= p_hourly_limit THEN
    v_cooldown_rem := GREATEST(
      1,
      CEIL(EXTRACT(EPOCH FROM (v_oldest_hour + INTERVAL '1 hour' - v_now)))::INTEGER
    );
    RETURN QUERY SELECT 'HOURLY_LIMIT'::TEXT, v_cooldown_rem, NULL::UUID, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  UPDATE public.email_otp_challenges
  SET invalidated_at = v_now
  WHERE email = p_email
    AND verified_at IS NULL
    AND consumed_at IS NULL
    AND invalidated_at IS NULL;

  v_expires := v_now + make_interval(secs => p_ttl_seconds);

  INSERT INTO public.email_otp_challenges (
    id, email, otp_hash, attempts, max_attempts, expires_at, last_sent_at, created_at
  )
  VALUES (
    p_challenge_id, p_email, p_otp_hash, 0, p_max_attempts, v_expires, v_now, v_now
  );

  RETURN QUERY SELECT 'OK'::TEXT, 0, p_challenge_id, v_expires;
END;
$$;

-- 8. Remove challenge if outbound email delivery failed
CREATE OR REPLACE FUNCTION public.delete_failed_otp_challenge(p_challenge_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.email_otp_challenges
  WHERE id = p_challenge_id
    AND verified_at IS NULL
    AND consumed_at IS NULL;
END;
$$;

-- 9. Atomic Claim Attempt RPC (row lock + increment before timingSafeEqual check in Node)
CREATE OR REPLACE FUNCTION public.claim_email_otp_attempt(
  p_challenge_id UUID,
  p_email TEXT
)
RETURNS TABLE (
  status TEXT,
  otp_hash TEXT,
  attempts_remaining INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_row public.email_otp_challenges%ROWTYPE;
  v_next_attempts INTEGER;
BEGIN
  SELECT *
  INTO v_row
  FROM public.email_otp_challenges c
  WHERE c.id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'INVALID_CHALLENGE'::TEXT, NULL::TEXT, 0;
    RETURN;
  END IF;

  IF v_row.email <> p_email THEN
    RETURN QUERY SELECT 'EMAIL_MISMATCH'::TEXT, NULL::TEXT, 0;
    RETURN;
  END IF;

  IF v_row.verified_at IS NOT NULL OR v_row.consumed_at IS NOT NULL THEN
    RETURN QUERY SELECT 'ALREADY_USED'::TEXT, NULL::TEXT, 0;
    RETURN;
  END IF;

  IF v_row.attempts >= v_row.max_attempts THEN
    RETURN QUERY SELECT 'MAX_ATTEMPTS'::TEXT, NULL::TEXT, 0;
    RETURN;
  END IF;

  IF v_row.invalidated_at IS NOT NULL THEN
    RETURN QUERY SELECT 'INVALIDATED'::TEXT, NULL::TEXT, 0;
    RETURN;
  END IF;

  IF v_row.expires_at <= v_now THEN
    RETURN QUERY SELECT 'EXPIRED'::TEXT, NULL::TEXT, 0;
    RETURN;
  END IF;

  v_next_attempts := v_row.attempts + 1;

  UPDATE public.email_otp_challenges
  SET attempts = v_next_attempts
  WHERE id = p_challenge_id;

  RETURN QUERY SELECT
    'OK'::TEXT,
    v_row.otp_hash,
    GREATEST(0, v_row.max_attempts - v_next_attempts);
END;
$$;

-- 10. Finalize Verified OTP & Create Single-Use Verification Record
CREATE OR REPLACE FUNCTION public.finalize_email_otp_verification(
  p_challenge_id UUID,
  p_email TEXT,
  p_verification_id UUID,
  p_token_hash TEXT,
  p_verified_ttl_seconds INTEGER
)
RETURNS TABLE (
  status TEXT,
  verification_id UUID,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_row public.email_otp_challenges%ROWTYPE;
  v_expires TIMESTAMPTZ;
BEGIN
  SELECT *
  INTO v_row
  FROM public.email_otp_challenges c
  WHERE c.id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND OR v_row.email <> p_email THEN
    RETURN QUERY SELECT 'INVALID_CHALLENGE'::TEXT, NULL::UUID, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_row.verified_at IS NOT NULL OR v_row.consumed_at IS NOT NULL THEN
    RETURN QUERY SELECT 'ALREADY_USED'::TEXT, NULL::UUID, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_row.invalidated_at IS NOT NULL THEN
    RETURN QUERY SELECT 'INVALID_CHALLENGE'::TEXT, NULL::UUID, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_row.expires_at <= v_now THEN
    RETURN QUERY SELECT 'EXPIRED'::TEXT, NULL::UUID, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  UPDATE public.email_otp_challenges
  SET verified_at = v_now,
      consumed_at = v_now
  WHERE id = p_challenge_id;

  v_expires := v_now + make_interval(secs => p_verified_ttl_seconds);

  INSERT INTO public.email_verifications (
    id, challenge_id, email, token_hash, expires_at, created_at
  )
  VALUES (
    p_verification_id, p_challenge_id, p_email, p_token_hash, v_expires, v_now
  );

  RETURN QUERY SELECT 'OK'::TEXT, p_verification_id, v_expires;
END;
$$;

-- 11. Single-Use Verification Lookup & Atomic Consumption
CREATE OR REPLACE FUNCTION public.consume_email_verification(
  p_verification_id UUID,
  p_email TEXT,
  p_token_hash TEXT,
  p_application_id TEXT
)
RETURNS TABLE (
  status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_row public.email_verifications%ROWTYPE;
BEGIN
  SELECT *
  INTO v_row
  FROM public.email_verifications v
  WHERE v.id = p_verification_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'INVALID_VERIFICATION'::TEXT;
    RETURN;
  END IF;

  IF v_row.email <> p_email THEN
    RETURN QUERY SELECT 'EMAIL_MISMATCH'::TEXT;
    RETURN;
  END IF;

  IF v_row.token_hash <> p_token_hash THEN
    RETURN QUERY SELECT 'INVALID_VERIFICATION'::TEXT;
    RETURN;
  END IF;

  IF v_row.consumed_at IS NOT NULL THEN
    IF v_row.consumed_application_id = p_application_id THEN
      RETURN QUERY SELECT 'OK'::TEXT;
      RETURN;
    END IF;
    RETURN QUERY SELECT 'ALREADY_USED'::TEXT;
    RETURN;
  END IF;

  IF v_row.expires_at <= v_now THEN
    RETURN QUERY SELECT 'EXPIRED'::TEXT;
    RETURN;
  END IF;

  UPDATE public.email_verifications
  SET consumed_at = v_now,
      consumed_application_id = p_application_id
  WHERE id = p_verification_id;

  RETURN QUERY SELECT 'OK'::TEXT;
END;
$$;

-- 12. Recoverable Release if Registration Transaction Fails After Consumption
CREATE OR REPLACE FUNCTION public.release_email_verification(
  p_verification_id UUID,
  p_application_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.email_verifications
  SET consumed_at = NULL,
      consumed_application_id = NULL
  WHERE id = p_verification_id
    AND consumed_application_id = p_application_id;
END;
$$;

-- 13. Cleanup Expired Challenges, Verifications, Rate Limits & Old Security Logs
CREATE OR REPLACE FUNCTION public.cleanup_expired_otp_records(
  p_retention_hours INTEGER DEFAULT 24
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_cutoff TIMESTAMPTZ := v_now - make_interval(hours => GREATEST(1, p_retention_hours));
  v_deleted_verifications INTEGER := 0;
  v_deleted_challenges INTEGER := 0;
  v_deleted_limits INTEGER := 0;
  v_deleted_events INTEGER := 0;
BEGIN
  DELETE FROM public.email_verifications
  WHERE expires_at < v_cutoff;
  GET DIAGNOSTICS v_deleted_verifications = ROW_COUNT;

  -- Never delete active challenges; only delete expired/invalidated ones past retention
  DELETE FROM public.email_otp_challenges
  WHERE expires_at < v_cutoff;
  GET DIAGNOSTICS v_deleted_challenges = ROW_COUNT;

  DELETE FROM public.rate_limits
  WHERE reset_at < v_now - INTERVAL '1 hour';
  GET DIAGNOSTICS v_deleted_limits = ROW_COUNT;

  DELETE FROM public.otp_security_events
  WHERE created_at < v_now - INTERVAL '30 days';
  GET DIAGNOSTICS v_deleted_events = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_verifications', v_deleted_verifications,
    'deleted_challenges', v_deleted_challenges,
    'deleted_rate_limits', v_deleted_limits,
    'deleted_events', v_deleted_events
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(TEXT, INTEGER, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.issue_email_otp_challenge(UUID, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_failed_otp_challenge(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_email_otp_attempt(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_email_otp_verification(UUID, TEXT, UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_email_verification(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_email_verification(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_expired_otp_records(INTEGER) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(TEXT, INTEGER, BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION public.issue_email_otp_challenge(UUID, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_failed_otp_challenge(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_email_otp_attempt(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_email_otp_verification(UUID, TEXT, UUID, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_email_verification(UUID, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_email_verification(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_otp_records(INTEGER) TO service_role;
