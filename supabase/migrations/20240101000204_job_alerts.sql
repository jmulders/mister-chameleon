-- Migration 204 — job alerts
--
-- A candidate leaves an email address and a field of work on a werken-bij
-- site (form "job-alert"), and hears when a vacancy in that field opens.
--
--   job_alert_subscriptions  one row per address per tenant. The address is
--                            encrypted (lib/email-crypto); email_hash (an HMAC)
--                            finds it again without decrypting. token is a
--                            random code for the unsubscribe link, so the link
--                            carries no personal data. Unsubscribing deletes
--                            the row.
--   job_alert_vacancies      the vacancies a tenant's alerts have seen. The
--                            first run marks the vacancies that already exist
--                            as seen (baseline) and sends nothing for them.
--   job_alert_sends          one row per vacancy per subscriber, so nobody gets
--                            the same alert twice and a run that stops halfway
--                            continues the next day.
--
-- Service-role only: RLS enabled, no policies. Safe to run twice.

CREATE TABLE IF NOT EXISTS public.job_alert_subscriptions (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        text        NOT NULL,
  email_encrypted  text        NOT NULL,
  email_hash       text        NOT NULL,
  field            text        NOT NULL DEFAULT 'all',
  token            text        NOT NULL UNIQUE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email_hash)
);

CREATE INDEX IF NOT EXISTS job_alert_subscriptions_tenant_idx ON public.job_alert_subscriptions (tenant_id);

CREATE TABLE IF NOT EXISTS public.job_alert_vacancies (
  tenant_id      text        NOT NULL,
  vacancy_id     text        NOT NULL,
  title          text,
  baseline       boolean     NOT NULL DEFAULT false,
  first_seen_at  timestamptz NOT NULL DEFAULT now(),
  done_at        timestamptz,
  PRIMARY KEY (tenant_id, vacancy_id)
);

CREATE TABLE IF NOT EXISTS public.job_alert_sends (
  tenant_id        text        NOT NULL,
  vacancy_id       text        NOT NULL,
  subscription_id  uuid        NOT NULL REFERENCES public.job_alert_subscriptions(id) ON DELETE CASCADE,
  sent_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, vacancy_id, subscription_id)
);

ALTER TABLE public.job_alert_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_alert_vacancies     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_alert_sends         ENABLE ROW LEVEL SECURITY;
