-- Migration 210 — extra retargeting audiences per tenant
--
-- The ad sync pushed one segment into one list per platform. Extra audiences
-- each have their own filter (for example: got letter campaign X and scanned
-- it) and their own list on Google, Meta and LinkedIn, on the same platform
-- connection as the main audience.
--
--   ad_sync_audiences                      one row per extra audience
--   ad_sync_audience_members + audience_id which audience a pushed hash is in
--                                          ('main' = the main audience); the
--                                          primary key now includes it
--   ad_sync_runs + audience_id             which audience a run was for
--
-- Service-role only (RLS on, no policies). Safe to run twice.

CREATE TABLE IF NOT EXISTS ad_sync_audiences (
  id                       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                TEXT        NOT NULL,
  name                     TEXT        NOT NULL,
  -- AdSyncSegment (lib/ad-sync/types.ts), incl. letterCampaign / letterScanned
  segment                  JSONB       NOT NULL DEFAULT '{}'::jsonb,
  google_user_list_id      TEXT,
  meta_audience_id         TEXT,
  linkedin_dmp_segment_id  TEXT,
  enabled                  BOOLEAN     NOT NULL DEFAULT true,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ad_sync_audiences_tenant_idx ON ad_sync_audiences (tenant_id);

ALTER TABLE ad_sync_audiences ENABLE ROW LEVEL SECURITY;

ALTER TABLE ad_sync_audience_members ADD COLUMN IF NOT EXISTS audience_id TEXT NOT NULL DEFAULT 'main';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.conname = 'ad_sync_audience_members_pkey' AND a.attname = 'audience_id'
  ) THEN
    ALTER TABLE ad_sync_audience_members DROP CONSTRAINT IF EXISTS ad_sync_audience_members_pkey;
    ALTER TABLE ad_sync_audience_members
      ADD CONSTRAINT ad_sync_audience_members_pkey PRIMARY KEY (tenant_id, platform, audience_id, email_hash);
  END IF;
END $$;

ALTER TABLE ad_sync_runs ADD COLUMN IF NOT EXISTS audience_id TEXT;

COMMENT ON TABLE ad_sync_audiences IS 'Extra retargeting audiences: own filter (e.g. a letter campaign) and own platform list ids, on the tenant''s ad-sync connection.';
COMMENT ON COLUMN ad_sync_audience_members.audience_id IS '''main'' for the main audience, else ad_sync_audiences.id.';
