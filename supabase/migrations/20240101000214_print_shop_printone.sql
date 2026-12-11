-- Migration 214 — Print.one as a print shop behind Mister Chameleon print
--
-- A print shop is either reached by email (a link per order, migration 212)
-- or is Print.one through its API: orders then go out as Print.one items of
-- the platform's own Print.one account, without anyone downloading a PDF.
--
--   print_shops + kind                     'email' (default) | 'printone'
--               + printone_api_key         encrypted (EMAIL_ENCRYPTION_KEY)
--               + printone_campaign_id     the Print.one campaign (Letter A4, NL)
--               + printone_design_id, printone_design_version
--                                          our letter design in that campaign
--   abm_campaign_recipients + fulfilment_ref
--                                          the shop's own id for the letter
--                                          (the Print.one item id)
--
-- Safe to run twice.

ALTER TABLE public.print_shops ADD COLUMN IF NOT EXISTS kind                    text NOT NULL DEFAULT 'email';
ALTER TABLE public.print_shops ADD COLUMN IF NOT EXISTS printone_api_key        text;
ALTER TABLE public.print_shops ADD COLUMN IF NOT EXISTS printone_campaign_id    text;
ALTER TABLE public.print_shops ADD COLUMN IF NOT EXISTS printone_design_id      text;
ALTER TABLE public.print_shops ADD COLUMN IF NOT EXISTS printone_design_version integer;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'print_shops_kind_check') THEN
    ALTER TABLE public.print_shops ADD CONSTRAINT print_shops_kind_check CHECK (kind IN ('email', 'printone'));
  END IF;
END $$;

ALTER TABLE public.abm_campaign_recipients ADD COLUMN IF NOT EXISTS fulfilment_ref text;

COMMENT ON COLUMN public.print_shops.printone_api_key IS 'Print.one API key of the platform account (kind printone), encrypted. Never returned to the browser.';
COMMENT ON COLUMN public.abm_campaign_recipients.fulfilment_ref IS 'The print shop''s own id for this letter, e.g. the Print.one item id of a Mister Chameleon print order.';
