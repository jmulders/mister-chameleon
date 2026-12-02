-- ── pending_trial_signups: a confirmed signup waits for approval ─────────────
--
-- Since 29 Nov 2026 opening the confirmation link no longer makes the account.
-- The signup becomes 'awaiting_approval' and a super admin approves it (the
-- account is made, status 'completed') or rejects it ('rejected').
-- See billing/trial-signup.ts. Safe to run twice.

ALTER TABLE public.pending_trial_signups
  DROP CONSTRAINT IF EXISTS pending_trial_signups_status_check;

ALTER TABLE public.pending_trial_signups
  ADD CONSTRAINT pending_trial_signups_status_check
  CHECK (status IN ('pending', 'completed', 'failed', 'dismissed', 'awaiting_approval', 'rejected'));
