-- Migration 208 — ABM letter results and follow-up (brieven met QR-code, fase 4)
--
--   abm_campaign_recipients + letter_variant   which text variant the letter had
--                                              (results per variant)
--                           + first_scan_at    the first /go visit with this
--                                              campaign's code; set once, so
--                                              the "scanned" alert fires once
--                           + followed_up_at   when the follow-up ran
--   abm_settings + letter_followup_mode        off | slack (remind sales) |
--                                              email (the letter_followup
--                                              adaptive email to the lead)
--                + letter_followup_days        days after the first scan
--
-- Safe to run twice.

ALTER TABLE public.abm_campaign_recipients ADD COLUMN IF NOT EXISTS letter_variant text;
ALTER TABLE public.abm_campaign_recipients ADD COLUMN IF NOT EXISTS first_scan_at  timestamptz;
ALTER TABLE public.abm_campaign_recipients ADD COLUMN IF NOT EXISTS followed_up_at timestamptz;

CREATE INDEX IF NOT EXISTS abm_campaign_recipients_followup_idx
  ON public.abm_campaign_recipients (tenant_id, first_scan_at)
  WHERE first_scan_at IS NOT NULL AND followed_up_at IS NULL;

ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_followup_mode text NOT NULL DEFAULT 'off';
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_followup_days integer NOT NULL DEFAULT 3;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'abm_settings_letter_followup_mode_check') THEN
    ALTER TABLE public.abm_settings
      ADD CONSTRAINT abm_settings_letter_followup_mode_check CHECK (letter_followup_mode IN ('off', 'slack', 'email'));
  END IF;
END $$;

COMMENT ON COLUMN public.abm_settings.letter_followup_mode IS 'Follow-up of a scanned letter without conversion: off, slack (remind sales) or email (letter_followup email to the lead; only with permission to email them).';
