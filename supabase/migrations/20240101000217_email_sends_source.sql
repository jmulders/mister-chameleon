-- Migration 217 — where a logged email came from
--
--   email_sends + source    text: form_confirmation | form_followup |
--                           letter_followup | campaign | test. Shown on
--                           Content › Email › Sent (lib/email/email-log.ts).
--                           NULL on older rows: the page then derives it
--                           from dedupe_key.
--   email_sends + lead_id   uuid of the lead the email was personalised for,
--                           when known.
--
-- The code keeps working before this runs: an insert that names a missing
-- column is retried without source and lead_id.
--
-- Safe to run twice.

ALTER TABLE public.email_sends ADD COLUMN IF NOT EXISTS source  text;
ALTER TABLE public.email_sends ADD COLUMN IF NOT EXISTS lead_id uuid;

CREATE INDEX IF NOT EXISTS email_sends_tenant_template_idx
  ON public.email_sends (tenant_id, template_key, created_at);

COMMENT ON COLUMN public.email_sends.source IS
  'Why the email was sent: form_confirmation, form_followup, letter_followup, campaign or test (lib/email/email-log.ts). NULL on rows from before migration 217.';
COMMENT ON COLUMN public.email_sends.lead_id IS
  'Lead the email was personalised for, when known.';
