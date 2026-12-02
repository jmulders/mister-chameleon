-- Migration 201 — agency logins (partner_users)
--
-- Links an admin user to a partner (migration 200). A linked user sees the
-- agency's own earnings page at /admin/partner: commission per month and per
-- year, its tenants and its payouts. Read-only; managing the partner stays
-- with platform admins. Users keep their normal role (usually tenant_admin);
-- this table only adds the agency view.
--
-- Service-role only: RLS enabled, no policies.

CREATE TABLE IF NOT EXISTS public.partner_users (
  partner_id     uuid NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  admin_user_id  uuid NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (partner_id, admin_user_id)
);

CREATE INDEX IF NOT EXISTS partner_users_user_idx ON public.partner_users (admin_user_id);

ALTER TABLE public.partner_users ENABLE ROW LEVEL SECURITY;
