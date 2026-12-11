-- Migration 215 — notifications in the admin, and an email on a first scan
--
--   admin_notifications            what happened that a tenant's admins should
--                                  see: a bell in the admin with the unread
--                                  count. First kind: a printed letter was
--                                  scanned for the first time.
--   abm_settings + notify_email    who gets an email on a first scan
--                                  (comma-separated); empty = no email
--
-- Service-role only (RLS on, no policies). Safe to run twice.

CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   TEXT        NOT NULL,
  kind        TEXT        NOT NULL,
  title       TEXT        NOT NULL,
  body        TEXT        NOT NULL DEFAULT '',
  href        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS admin_notifications_tenant_idx ON public.admin_notifications (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_notifications_unread_idx ON public.admin_notifications (tenant_id) WHERE read_at IS NULL;

ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.abm_settings ADD COLUMN IF NOT EXISTS notify_email text;

COMMENT ON TABLE public.admin_notifications IS 'Notifications for a tenant''s admins, shown under the bell in the admin (e.g. a letter scanned for the first time).';
COMMENT ON COLUMN public.abm_settings.notify_email IS 'Email address(es), comma-separated, that get an email when a printed letter is scanned for the first time. Empty = none.';
