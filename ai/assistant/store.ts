/**
 * Database access for the admin assistant (migration 199). Server only.
 * The tables are not in the generated DB types yet, hence the loose client.
 */

import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { getDb } from "@/data/db";
import { monthStartIso, type AssistantMonth } from "./limits";
import type { RulesSnapshot } from "./proposals";
import type { TurnUsage } from "./run-turn";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => getDb() as any;

/** How long a conversation can be picked up again (messages are purged after this). */
export const CONVERSATION_DAYS = 30;
/** How long proposals and their outcome are kept. */
export const ACTION_MONTHS = 12;

export interface ConversationRow { id: string; tenant_id: string; user_id: string; created_at: string; updated_at: string }

/**
 * A conversation lives at most CONVERSATION_DAYS from its start. Messages are
 * removed only together with their whole conversation: dropping the oldest
 * turns of a live conversation would make the replayed history start halfway
 * (and the API rejects that).
 */
export function conversationExpired(row: Pick<ConversationRow, "created_at">, now: Date = new Date()): boolean {
  return now.getTime() - new Date(row.created_at).getTime() > CONVERSATION_DAYS * 86_400_000;
}

export async function createConversation(tenantId: string, userId: string): Promise<string> {
  const { data, error } = await db()
    .from("assistant_conversations")
    .insert({ tenant_id: tenantId, user_id: userId })
    .select("id")
    .single();
  if (error || !data) throw new Error(`assistant: could not start a conversation (${error?.message ?? "no row"})`);
  return data.id as string;
}

export async function getConversation(id: string): Promise<ConversationRow | null> {
  const { data } = await db().from("assistant_conversations").select("id, tenant_id, user_id, created_at, updated_at").eq("id", id).maybeSingle();
  return (data as ConversationRow | null) ?? null;
}

export async function latestConversation(tenantId: string, userId: string): Promise<ConversationRow | null> {
  const since = new Date(Date.now() - CONVERSATION_DAYS * 86_400_000).toISOString();
  const { data } = await db()
    .from("assistant_conversations")
    .select("id, tenant_id, user_id, created_at, updated_at")
    .eq("tenant_id", tenantId)
    .eq("user_id", userId)
    .gte("created_at", since)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as ConversationRow | null) ?? null;
}

export async function touchConversation(id: string): Promise<void> {
  await db().from("assistant_conversations").update({ updated_at: new Date().toISOString() }).eq("id", id);
}

export async function loadMessages(conversationId: string): Promise<Anthropic.MessageParam[]> {
  const { data, error } = await db()
    .from("assistant_messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("id", { ascending: true });
  if (error) throw new Error(`assistant: could not load the conversation (${error.message})`);
  return ((data ?? []) as { role: "user" | "assistant"; content: Anthropic.MessageParam["content"] }[])
    .map((r) => ({ role: r.role, content: r.content }));
}

export async function insertMessage(input: {
  conversationId: string;
  tenantId:       string;
  role:           "user" | "assistant";
  content:        Anthropic.MessageParam["content"];
  usage?:         TurnUsage | undefined;
  isAnswer?:      boolean | undefined;
}): Promise<void> {
  const { error } = await db().from("assistant_messages").insert({
    conversation_id:    input.conversationId,
    tenant_id:          input.tenantId,
    role:               input.role,
    content:            input.content,
    input_tokens:       input.usage?.input ?? 0,
    output_tokens:      input.usage?.output ?? 0,
    cache_read_tokens:  input.usage?.cacheRead ?? 0,
    cache_write_tokens: input.usage?.cacheWrite ?? 0,
    is_answer:          input.isAnswer === true,
  });
  if (error) throw new Error(`assistant: could not store a message (${error.message})`);
}

/** Record how the last answer of a conversation was paid. */
export async function recordAnswerBilling(conversationId: string, counted: boolean, credits: number): Promise<void> {
  const { data } = await db()
    .from("assistant_messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("is_answer", true)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return;
  await db().from("assistant_messages").update({ counted, charged_credits: credits }).eq("id", (data as { id: number }).id);
}

export async function monthUsage(tenantId: string, now: Date = new Date()): Promise<AssistantMonth> {
  const { data, error } = await db()
    .from("assistant_messages")
    .select("charged_credits")
    .eq("tenant_id", tenantId)
    .eq("is_answer", true)
    .eq("counted", true)
    .gte("created_at", monthStartIso(now));
  if (error) throw new Error(`assistant: could not read this month's usage (${error.message})`);
  const rows = (data ?? []) as { charged_credits: number | string }[];
  return { answers: rows.length, credits: rows.reduce((s, r) => s + Number(r.charged_credits || 0), 0) };
}

// ── Actions ───────────────────────────────────────────────────────────────────

export type ActionStatus = "proposed" | "executed" | "cancelled" | "undone" | "rejected";

export interface ActionRow {
  id:              string;
  conversation_id: string | null;
  tenant_id:       string;
  kind:            string;
  status:          ActionStatus;
  summary:         string;
  detail:          Record<string, unknown>;
  before:          RulesSnapshot;
  after:           RulesSnapshot;
  error:           string | null;
  created_at:      string;
  decided_at:      string | null;
  undone_at:       string | null;
}

const ACTION_COLUMNS = "id, conversation_id, tenant_id, kind, status, summary, detail, before, after, error, created_at, decided_at, undone_at";

export async function insertAction(input: {
  conversationId: string;
  tenantId:       string;
  userId:         string;
  kind:           string;
  summary:        string;
  detail:         Record<string, unknown>;
  before:         RulesSnapshot;
  after:          RulesSnapshot;
}): Promise<string> {
  const { data, error } = await db().from("assistant_actions").insert({
    conversation_id: input.conversationId,
    tenant_id:       input.tenantId,
    kind:            input.kind,
    summary:         input.summary,
    detail:          input.detail,
    before:          input.before,
    after:           input.after,
    created_by:      input.userId,
  }).select("id").single();
  if (error || !data) throw new Error(`assistant: could not store the proposal (${error?.message ?? "no row"})`);
  return data.id as string;
}

export async function getAction(id: string): Promise<ActionRow | null> {
  const { data } = await db().from("assistant_actions").select(ACTION_COLUMNS).eq("id", id).maybeSingle();
  return (data as ActionRow | null) ?? null;
}

export async function listActions(conversationId: string): Promise<ActionRow[]> {
  const { data } = await db().from("assistant_actions").select(ACTION_COLUMNS).eq("conversation_id", conversationId).order("created_at", { ascending: true });
  return (data ?? []) as ActionRow[];
}

/**
 * Move an action from one status to another, only if it is still in `from`
 * (so two clicks cannot both execute it). Returns false when it was not.
 */
export async function transitionAction(
  id:     string,
  from:   ActionStatus,
  to:     ActionStatus,
  userId: string,
  error?: string,
): Promise<boolean> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: to, ...(error ? { error } : {}) };
  if (to === "undone") Object.assign(patch, { undone_by: userId, undone_at: now });
  else Object.assign(patch, { decided_by: userId, decided_at: now });
  const { data } = await db().from("assistant_actions").update(patch).eq("id", id).eq("status", from).select("id");
  return Array.isArray(data) && data.length === 1;
}

// ── Retention ─────────────────────────────────────────────────────────────────

export async function purgeAssistantData(now: Date = new Date()): Promise<{ messages: number; conversations: number; actions: number }> {
  const convCutoff = new Date(now.getTime() - CONVERSATION_DAYS * 86_400_000).toISOString();
  const actCutoff  = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - ACTION_MONTHS, now.getUTCDate())).toISOString();

  // Whole conversations past their window; their messages go with them
  // (ON DELETE CASCADE). Their actions keep their own 12 months
  // (conversation_id becomes NULL).
  const old = await db().from("assistant_conversations").select("id").lt("created_at", convCutoff);
  if (old.error) throw new Error(`assistant purge: ${old.error.message}`);
  const ids = ((old.data ?? []) as { id: string }[]).map((r) => r.id);
  let messages = 0;
  if (ids.length > 0) {
    const m = await db().from("assistant_messages").delete().in("conversation_id", ids).select("id");
    if (m.error) throw new Error(`assistant purge: ${m.error.message}`);
    messages = m.data?.length ?? 0;
    const c = await db().from("assistant_conversations").delete().in("id", ids).select("id");
    if (c.error) throw new Error(`assistant purge: ${c.error.message}`);
  }
  const a = await db().from("assistant_actions").delete().lt("created_at", actCutoff).select("id");
  if (a.error) throw new Error(`assistant purge: ${a.error.message}`);
  return { messages, conversations: ids.length, actions: a.data?.length ?? 0 };
}
