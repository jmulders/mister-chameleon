-- ── AI assistant in the admin (docs/design/ai-assistent.md) ─────────────────
--
-- Three tables:
--   assistant_conversations  one conversation of one admin user on one tenant
--   assistant_messages       the raw Messages API turns, replayed unchanged
--                            (thinking blocks must come back as they were);
--                            kept 30 days (/api/cron/assistant-purge)
--   assistant_actions        every proposal and what became of it, with the
--                            rules config before and after; kept 12 months
--
-- Only the service role reads and writes these (RLS on, no policies), like the
-- other admin tables. Safe to run twice.

CREATE TABLE IF NOT EXISTS public.assistant_conversations (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   text        NOT NULL,
  user_id     text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS assistant_conversations_tenant_user_idx
  ON public.assistant_conversations (tenant_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.assistant_messages (
  id                  bigserial   PRIMARY KEY,
  conversation_id     uuid        NOT NULL REFERENCES public.assistant_conversations (id) ON DELETE CASCADE,
  tenant_id           text        NOT NULL,
  role                text        NOT NULL CHECK (role IN ('user', 'assistant')),
  content             jsonb       NOT NULL,
  input_tokens        integer     NOT NULL DEFAULT 0,
  output_tokens       integer     NOT NULL DEFAULT 0,
  cache_read_tokens   integer     NOT NULL DEFAULT 0,
  cache_write_tokens  integer     NOT NULL DEFAULT 0,
  -- The last assistant message of a user's question: one "answer".
  is_answer           boolean     NOT NULL DEFAULT false,
  -- Counted against the tenant's month (false for a super admin's answers).
  counted             boolean     NOT NULL DEFAULT false,
  -- Credits charged for this answer (0 when it fell within the included ones).
  charged_credits     numeric     NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS assistant_messages_conversation_idx
  ON public.assistant_messages (conversation_id, id);

CREATE INDEX IF NOT EXISTS assistant_messages_tenant_answers_idx
  ON public.assistant_messages (tenant_id, created_at)
  WHERE is_answer AND counted;

CREATE TABLE IF NOT EXISTS public.assistant_actions (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  uuid        REFERENCES public.assistant_conversations (id) ON DELETE SET NULL,
  tenant_id        text        NOT NULL,
  kind             text        NOT NULL,
  status           text        NOT NULL DEFAULT 'proposed'
                   CHECK (status IN ('proposed', 'executed', 'cancelled', 'undone', 'rejected')),
  summary          text        NOT NULL,
  detail           jsonb       NOT NULL DEFAULT '{}'::jsonb,
  before           jsonb       NOT NULL,
  after            jsonb       NOT NULL,
  error            text,
  created_by       text        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  decided_by       text,
  decided_at       timestamptz,
  undone_by        text,
  undone_at        timestamptz
);

CREATE INDEX IF NOT EXISTS assistant_actions_conversation_idx
  ON public.assistant_actions (conversation_id, created_at);

CREATE INDEX IF NOT EXISTS assistant_actions_tenant_idx
  ON public.assistant_actions (tenant_id, created_at DESC);

ALTER TABLE public.assistant_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_messages      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_actions       ENABLE ROW LEVEL SECURITY;
