-- Migration 206 — ABM letter texts per variant (brieven met QR-code, fase 2)
--
-- The text of a letter is chosen per lead, like a variant on the site: each
-- variant has a condition (the same RuleCondition tree as rules and audience
-- segments, over the same fields: industry, company size, country, ...) and a
-- priority. The first variant whose condition matches wins; lower priority
-- number first, and variants of the campaign itself before the ones for all
-- campaigns. Without any variant the built-in Dutch default is used.
--
--   abm_letter_variants   campaign_id NULL = for every campaign of the tenant.
--   abm_settings          + the sender block, the signature, and the two
--                           lines article 14 GDPR needs on a letter: where the
--                           data came from and how to opt out.
--
-- Service-role only: RLS enabled, no policies. Safe to run twice.

CREATE TABLE IF NOT EXISTS public.abm_letter_variants (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    text        NOT NULL,
  campaign_id  uuid        REFERENCES public.abm_campaigns (id) ON DELETE CASCADE,
  label        text        NOT NULL,
  priority     integer     NOT NULL DEFAULT 100,
  condition    jsonb,
  headline     text        NOT NULL DEFAULT '',
  salutation   text        NOT NULL DEFAULT '',
  body         text        NOT NULL DEFAULT '',
  closing      text        NOT NULL DEFAULT '',
  qr_caption   text        NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS abm_letter_variants_tenant_idx ON public.abm_letter_variants (tenant_id, campaign_id, priority);

ALTER TABLE public.abm_letter_variants ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_sender      text;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_signature   text;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_data_source text;
ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_opt_out     text;

COMMENT ON COLUMN public.abm_settings.letter_sender      IS 'Sender block printed top right on a letter: company name and address, one item per line.';
COMMENT ON COLUMN public.abm_settings.letter_signature   IS 'Name and role under the closing of a letter, one per line.';
COMMENT ON COLUMN public.abm_settings.letter_data_source IS 'Where the recipient data came from, for the article 14 GDPR line on a letter (e.g. "LinkedIn Sales Navigator").';
COMMENT ON COLUMN public.abm_settings.letter_opt_out     IS 'How to opt out of letters (an email address or URL), printed on every letter.';
