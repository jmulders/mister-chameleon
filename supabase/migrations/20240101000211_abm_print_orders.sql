-- Migration 211 — print orders: Mister Chameleon prints and posts letters
--
-- A tenant can order printing and posting of a campaign's letters from the
-- platform, paid per letter from their wallet. The platform has a print shop
-- do it (Admin › Platform › Print orders).
--
--   abm_print_orders   one row per order: how many letters, the price per
--                      letter and the total in cents (wallet credits, 1 = €0.01),
--                      and where it stands: ordered → printing → posted, or
--                      cancelled (the wallet is refunded)
--
-- The letters of an order are the recipients with provider 'mc-print' and
-- provider_ref = the order id. The price per letter is platform_settings
-- key 'letter_print' (no row = the service is off).
--
-- Service-role only (RLS on, no policies). Safe to run twice.

CREATE TABLE IF NOT EXISTS public.abm_print_orders (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      TEXT        NOT NULL,
  campaign_id    UUID        REFERENCES public.abm_campaigns (id) ON DELETE SET NULL,
  -- Kept for the record when the campaign is deleted later.
  campaign_name  TEXT        NOT NULL DEFAULT '',
  letters        INTEGER     NOT NULL CHECK (letters >= 0),
  price_cents    INTEGER     NOT NULL CHECK (price_cents >= 0),
  total_cents    INTEGER     NOT NULL CHECK (total_cents >= 0),
  status         TEXT        NOT NULL DEFAULT 'ordered',
  ordered_by     TEXT,
  ordered_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  printing_at    TIMESTAMPTZ,
  posted_at      TIMESTAMPTZ,
  cancelled_at   TIMESTAMPTZ,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT abm_print_orders_status_check CHECK (status IN ('ordered', 'printing', 'posted', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS abm_print_orders_tenant_idx ON public.abm_print_orders (tenant_id, ordered_at DESC);
CREATE INDEX IF NOT EXISTS abm_print_orders_status_idx ON public.abm_print_orders (status, ordered_at DESC);

ALTER TABLE public.abm_print_orders ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.abm_print_orders IS 'Letters a tenant had Mister Chameleon print and post, paid per letter from the wallet. Letters: abm_campaign_recipients with provider mc-print and provider_ref = id.';
