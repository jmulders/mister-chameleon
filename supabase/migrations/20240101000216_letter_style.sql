-- Migration 216 — the look of a printed letter
--
--   abm_settings + letter_style   jsonb: { mode: plain | brand | letterhead,
--                                 showLogo, logoUrl, color, font, footer,
--                                 letterheadUrl }. Empty = plain, as before.
--                                 Logo, colour and fonts default to the
--                                 tenant's Design settings
--                                 (lib/abm/letters/letter-design.ts).
--
-- Safe to run twice.

ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS letter_style jsonb;

COMMENT ON COLUMN public.abm_settings.letter_style IS
  'Look of the printed letter (lib/abm/letters/letter-design.ts): plain, brand (house style) or letterhead (own A4 background). NULL = plain.';
