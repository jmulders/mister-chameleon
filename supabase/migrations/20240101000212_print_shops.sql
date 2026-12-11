-- Migration 212 — a network of print shops behind Mister Chameleon print
--
-- Orders of Mister Chameleon print (migration 211) go to one of several print
-- shops. A shop gets an email with a link per order: it downloads the PDF
-- there and reports "printing started" and "posted" itself.
--
--   print_shops                       platform-wide (no tenant): name, email,
--                                     cost per letter (what we pay), the
--                                     postcode areas it serves, whether it is
--                                     active, and the date the data processing
--                                     agreement was signed (no agreement, no
--                                     orders: the shop handles names and
--                                     addresses)
--   abm_print_orders + print_shop_id  the shop the order goes to
--                    + cost_cents     what the shop charges for it
--                    + shop_token_hash, shop_token_expires_at, sent_to_shop_at
--                                     the shop's link (only the SHA-256 of the
--                                     token is stored)
--
-- Service-role only (RLS on, no policies). Safe to run twice.

CREATE TABLE IF NOT EXISTS public.print_shops (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT        NOT NULL,
  email          TEXT        NOT NULL,
  contact_name   TEXT,
  phone          TEXT,
  -- What the shop charges per letter (print, envelope, postage), in cents.
  cost_cents     INTEGER     NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  -- Postcode areas served, e.g. "10-19, 35, 50-59" (first two digits); empty = all.
  regions        TEXT        NOT NULL DEFAULT '',
  active         BOOLEAN     NOT NULL DEFAULT true,
  dpa_signed_on  DATE,
  notes          TEXT        NOT NULL DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.print_shops ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.abm_print_orders ADD COLUMN IF NOT EXISTS print_shop_id         UUID REFERENCES public.print_shops (id) ON DELETE SET NULL;
ALTER TABLE public.abm_print_orders ADD COLUMN IF NOT EXISTS cost_cents            INTEGER CHECK (cost_cents IS NULL OR cost_cents >= 0);
ALTER TABLE public.abm_print_orders ADD COLUMN IF NOT EXISTS shop_token_hash       TEXT;
ALTER TABLE public.abm_print_orders ADD COLUMN IF NOT EXISTS shop_token_expires_at TIMESTAMPTZ;
ALTER TABLE public.abm_print_orders ADD COLUMN IF NOT EXISTS sent_to_shop_at       TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS abm_print_orders_shop_token_idx
  ON public.abm_print_orders (shop_token_hash) WHERE shop_token_hash IS NOT NULL;

COMMENT ON TABLE public.print_shops IS 'Print shops that print and post Mister Chameleon print orders. Platform-wide. dpa_signed_on is required before a shop gets orders.';
COMMENT ON COLUMN public.abm_print_orders.shop_token_hash IS 'SHA-256 (hex) of the token in the print shop''s link to this order. The token itself is never stored.';
