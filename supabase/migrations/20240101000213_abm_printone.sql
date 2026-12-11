-- Migration 213 — sending letters through Print.one (print.one, Dutch print-and-mail API)
--
-- Next to Stannp a tenant can connect their own Print.one account. Letters go
-- out as items of a Print.one campaign the tenant picks, with a letter design
-- (LETTER_A4) we create there once; each letter's texts and QR code travel as
-- merge variables.
--
--   abm_settings + printone_api_key        encrypted (lib/email-crypto), like Stannp's
--                + printone_campaign_id    the Print.one campaign (cmp_…)
--                + printone_design_id      the design we created in it (tmpl_…)
--                + printone_design_version our template version, to replace it after a change
--
-- Recipients sent this way get provider 'printone' and provider_ref = the
-- Print.one item id. Safe to run twice.

ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS printone_api_key        text;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS printone_campaign_id    text;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS printone_design_id      text;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS printone_design_version integer;

COMMENT ON COLUMN public.abm_settings.printone_api_key IS 'Print.one API key (x-api-key), encrypted with EMAIL_ENCRYPTION_KEY. Never returned to the browser.';
