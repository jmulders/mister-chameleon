-- Migration 209 — follow-up letters (brieven met QR-code, opvolging)
--
--   abm_settings + letter_followup_mode 'letter'   a scanned letter without
--                                                   conversion gets a second
--                                                   letter from a campaign
--                + letter_followup_campaign_id     that campaign
--                + letter_noscan_enabled           a letter nobody scanned
--                                                   gets a second letter too
--                + letter_noscan_days              days after it went out
--                + letter_noscan_campaign_id       from this campaign
--
-- The nightly job (/api/cron/abm-letters) puts the lead on that campaign as an
-- automatic letter. With Stannp connected it is sent the same night, within
-- the monthly cap; without Stannp it waits in the campaign's print file.
--
-- Safe to run twice.

ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_followup_campaign_id uuid REFERENCES public.abm_campaigns (id) ON DELETE SET NULL;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_noscan_enabled      boolean NOT NULL DEFAULT false;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_noscan_days         integer NOT NULL DEFAULT 21;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_noscan_campaign_id  uuid REFERENCES public.abm_campaigns (id) ON DELETE SET NULL;

ALTER TABLE public.abm_settings DROP CONSTRAINT IF EXISTS abm_settings_letter_followup_mode_check;
ALTER TABLE public.abm_settings
  ADD CONSTRAINT abm_settings_letter_followup_mode_check CHECK (letter_followup_mode IN ('off', 'slack', 'email', 'letter'));

-- The no-scan follow-up looks for letters that went out, were never scanned
-- and were not followed up yet.
CREATE INDEX IF NOT EXISTS abm_campaign_recipients_noscan_idx
  ON public.abm_campaign_recipients (tenant_id, campaign_id)
  WHERE first_scan_at IS NULL AND followed_up_at IS NULL;

COMMENT ON COLUMN public.abm_settings.letter_followup_campaign_id IS 'Follow-up mode letter: the campaign the second letter comes from.';
COMMENT ON COLUMN public.abm_settings.letter_noscan_enabled IS 'Send a second letter when a letter was not scanned within letter_noscan_days.';
COMMENT ON COLUMN public.abm_settings.letter_noscan_campaign_id IS 'The campaign the second letter for a letter nobody scanned comes from.';
