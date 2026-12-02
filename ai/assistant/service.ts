/**
 * Server wiring for the admin assistant: the real loaders, the model call and
 * the billing around one question. Used by POST /api/admin/assistant and the
 * proposal actions. Server only.
 */

import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAssistantRuntimeConfig } from "@/ai/config";
import { getTenantRulesAction } from "@/app/admin/tenants/[tenantId]/rules/actions";
import { fetchVariantCatalogue } from "@/decision/rules/fetch-variant-catalogue";
import { getRuleFireStats } from "@/lib/observability/rule-fire-stats";
import { checkWalletForAiGeneration } from "@/billing/ai-generation-guard";
import { chargeAiUsage } from "@/billing/ai-usage-charge";
import { getDb } from "@/data/db";
import { ASSISTANT_SYSTEM_PROMPT } from "./prompt";
import { ASSISTANT_TOOLS, type ToolContext } from "./tools";
import { snapshotOf, type RulesSnapshot } from "./proposals";
import { insertAction } from "./store";

/** The tenant's rules, fresh from the database (no cache). */
export async function loadLiveRules(tenantId: string): Promise<{ snapshot: RulesSnapshot; saved: boolean; unreadable: boolean }> {
  const res = await getTenantRulesAction(tenantId);
  if (!res.ok) throw new Error(res.error);
  return { snapshot: snapshotOf(res.config), saved: res.seed === undefined, unreadable: res.seed === "invalid" };
}

export function buildToolContext(input: { tenantId: string; conversationId: string; userId: string }): ToolContext {
  const { tenantId, conversationId, userId } = input;
  return {
    tenantId,
    loadRules:  () => loadLiveRules(tenantId),
    catalogue:  () => fetchVariantCatalogue(tenantId),
    fireStats:  () => getRuleFireStats(tenantId, 30),
    saveProposal: async (p) => ({
      id: await insertAction({ conversationId, tenantId, userId, kind: p.kind, summary: p.summary, detail: p.detail, before: p.before, after: p.after }),
    }),
    proposalCount: { n: 0 },
  };
}

/** One model call: streaming (long tool loops), adaptive thinking, cached prefix. */
export function makeModelCaller(): (messages: Anthropic.MessageParam[]) => Promise<Anthropic.Message> {
  const cfg = getAssistantRuntimeConfig();
  if (!cfg.apiKey) throw new Error("ANTHROPIC_API_KEY is not set.");
  const client = new Anthropic({ apiKey: cfg.apiKey });

  // The last tool carries the breakpoint for system + tools; top-level
  // cache_control caches the conversation as it grows.
  const tools = ASSISTANT_TOOLS.map((t, i) =>
    i === ASSISTANT_TOOLS.length - 1 ? { ...t, cache_control: { type: "ephemeral" as const } } : t,
  );

  return (messages) =>
    client.messages.stream({
      model:         cfg.modelId,
      max_tokens:    16000,
      system:        [{ type: "text", text: ASSISTANT_SYSTEM_PROMPT }],
      tools,
      messages,
      thinking:      { type: "adaptive" },
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
    }).finalMessage();
}

export function walletClient(): SupabaseClient {
  return getDb() as unknown as SupabaseClient;
}

export async function walletBlocked(tenantId: string): Promise<boolean> {
  const guard = await checkWalletForAiGeneration(walletClient(), tenantId);
  return guard.blocked;
}

/** Charge one answer. Returns whether the debit went through. */
export async function chargeAnswer(tenantId: string, credits: number, conversationId: string): Promise<boolean> {
  const { charged } = await chargeAiUsage(walletClient(), tenantId, {
    eventType:     "ai_assistant_answer",
    credits,
    category:      "brainpower",
    referenceType: "ai_assistant_answer",
    note:          "AI-assistent: antwoord",
    metadata:      { conversationId },
  });
  return charged;
}
