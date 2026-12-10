-- Migration 205 — ABM letter campaigns (brieven met QR-code, fase 1)
--
-- A campaign is one mailing (for example "brief-2027-q1"). Its recipients are
-- ABM leads. Each printed letter carries a QR code with the lead's personal
-- link plus ?c=<campaign code>, so a scan is recorded against the campaign.
--
--   abm_campaigns            one row per mailing; code is the ?c= value.
--   abm_campaign_recipients  which lead is in which mailing, and how far the
--                            letter got (exported, sent, delivered, ...).
--                            The provider columns are filled when the letter
--                            is sent through a print-and-post service (fase 3).
--   abm_lead_visits          + campaign_code: the campaign a /go visit came from.
--
-- The postal address lives in abm_leads.profile (street, postalCode, city,
-- country), like the other lead fields, so no column is added there.
--
-- Service-role only: RLS enabled, no policies, same as the other abm_ tables.
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS public.abm_campaigns (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   text        NOT NULL,
  code        text        NOT NULL,
  name        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);

ALTER TABLE public.abm_campaigns ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.abm_campaign_recipients (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        text        NOT NULL,
  campaign_id      uuid        NOT NULL REFERENCES public.abm_campaigns (id) ON DELETE CASCADE,
  lead_id          uuid        NOT NULL REFERENCES public.abm_leads (id) ON DELETE CASCADE,
  status           text        NOT NULL DEFAULT 'selected'
                   CHECK (status IN ('selected', 'exported', 'queued', 'printing', 'dispatched',
                                     'delivered', 'returned', 'cancelled', 'failed')),
  exported_at      timestamptz,
  sent_at          timestamptz,
  delivered_at     timestamptz,
  provider         text,
  provider_ref     text,
  provider_status  text,
  cost_cents       integer,
  error            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, lead_id)
);

CREATE INDEX IF NOT EXISTS abm_campaign_recipients_tenant_idx ON public.abm_campaign_recipients (tenant_id, campaign_id);
CREATE INDEX IF NOT EXISTS abm_campaign_recipients_lead_idx   ON public.abm_campaign_recipients (lead_id);

ALTER TABLE public.abm_campaign_recipients ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.abm_lead_visits ADD COLUMN IF NOT EXISTS campaign_code text;

CREATE INDEX IF NOT EXISTS abm_lead_visits_campaign_idx
  ON public.abm_lead_visits (tenant_id, campaign_code, visited_at)
  WHERE campaign_code IS NOT NULL;

COMMENT ON COLUMN public.abm_lead_visits.campaign_code IS 'The ?c= campaign code of the /go visit (abm_campaigns.code), NULL for visits without one.';
