-- Migration 200 — partner commission for agencies (manual payouts; no money movement)
--
-- An agency (partner) brings in and supports tenants. For every paid
-- subscription invoice of a linked tenant it earns a percentage of the net
-- amount. The commission is computed from the invoices table (migration 197),
-- so nothing extra is written at checkout. A payout row records that the
-- partner has been paid (manually / offline); outstanding = earned − payouts.
--
-- Rates are in basis points (2000 = 20%). A link can override the partner's
-- default rate for one tenant. Only invoices issued on or after the link's
-- `since` date count.
--
-- Service-role only: RLS enabled, no policies (same as the publisher payouts).

CREATE TABLE IF NOT EXISTS public.partners (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL,
  contact_email  text,
  coc_number     text,
  vat_number     text,
  payout_notes   text,
  commission_bp  integer NOT NULL DEFAULT 2000 CHECK (commission_bp BETWEEN 0 AND 10000),
  active         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_tenants (
  tenant_id      text PRIMARY KEY,
  partner_id     uuid NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  commission_bp  integer CHECK (commission_bp BETWEEN 0 AND 10000),  -- NULL = partner default
  since          date NOT NULL DEFAULT current_date,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS partner_tenants_partner_idx ON public.partner_tenants (partner_id);

CREATE TABLE IF NOT EXISTS public.partner_payouts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id     uuid NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  amount_cents   integer NOT NULL CHECK (amount_cents > 0),
  note           text,
  paid_at        timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS partner_payouts_partner_idx ON public.partner_payouts (partner_id, paid_at DESC);

ALTER TABLE public.partners        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_payouts ENABLE ROW LEVEL SECURITY;
