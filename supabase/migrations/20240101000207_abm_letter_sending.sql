-- Migration 207 — send ABM letters through Stannp (brieven met QR-code, fase 3)
--
-- The tenant connects its own Stannp account (print and post, EU). The letter
-- goes as our own PDF: rendered on the platform, uploaded to the private
-- bucket abm-letters, and handed to Stannp as a signed link that expires
-- after an hour; the file is removed as soon as Stannp has taken it (the
-- create call). Stannp's own costs are on the tenant's Stannp balance; the
-- platform charges nothing for it.
--
--   abm_settings + stannp_api_key         encrypted (lib/email-crypto)
--                + stannp_webhook_secret  encrypted; checks X-Stannp-Signature
--                + letter_monthly_cap     at most this many real letters per
--                                         calendar month (a safety net)
--                + letter_auto_*          send a letter by itself when a named
--                                         lead qualifies (the nightly job
--                                         sends it; nothing heavy in a page
--                                         request)
--   abm_campaign_recipients + auto        added by the automatic route
--   storage bucket abm-letters            private, PDFs only
--
-- Safe to run twice.

ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS stannp_api_key          text;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS stannp_webhook_secret   text;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_monthly_cap      integer NOT NULL DEFAULT 50;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_auto_enabled     boolean NOT NULL DEFAULT false;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_auto_campaign_id uuid REFERENCES public.abm_campaigns (id) ON DELETE SET NULL;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_auto_min_score   integer NOT NULL DEFAULT 70;

COMMENT ON COLUMN public.abm_settings.stannp_api_key        IS 'Stannp API key, encrypted (AES-256-GCM via EMAIL_ENCRYPTION_KEY). NULL = sending through Stannp is off.';
COMMENT ON COLUMN public.abm_settings.stannp_webhook_secret IS 'Secret of the Stannp webhook, encrypted. Used to check X-Stannp-Signature on /api/webhooks/stannp.';
COMMENT ON COLUMN public.abm_settings.letter_monthly_cap    IS 'At most this many real (non-test) letters per calendar month, all campaigns together.';
COMMENT ON COLUMN public.abm_settings.letter_auto_min_score IS 'Lead score (0-100) a named lead must reach before a letter goes out by itself.';

ALTER TABLE public.abm_campaign_recipients ADD COLUMN IF NOT EXISTS auto boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS abm_campaign_recipients_provider_idx
  ON public.abm_campaign_recipients (provider, status)
  WHERE provider IS NOT NULL;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('abm-letters', 'abm-letters', false, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;
