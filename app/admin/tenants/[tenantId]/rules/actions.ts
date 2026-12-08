/**
 * Tenant-scoped Rules Actions
 *
 * Thin wrappers around the shared rules_config table that scope every read and
 * write to a per-tenant key ("homepage_<tenantId>") instead of the global
 * "homepage" key used by the dashboard editor.
 *
 * ─── Storage key convention ───────────────────────────────────────────────────
 *
 *   Global (legacy dashboard):  key = "homepage"
 *   Per-tenant (admin workspace): key = "homepage_<tenantId>"
 *
 *   No schema change is required — the existing `rules_config` table stores
 *   arbitrary text keys.  The per-tenant keys are simply namespaced by tenant
 *   slug and never collide with the global key.
 *
 * ─── Safety model ────────────────────────────────────────────────────────────
 *
 *   All writes go through validateStoredConfig() — same whitelist validation as
 *   the global actions.  The tenantId param is validated to be a non-empty
 *   string before any DB access.
 */

"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import {
  type StoredRulesConfig,
  validateStoredConfig,
  SEED_RULES_CONFIG,
} from "@/decision/rules/stored-rule";
import { loadTenantRulesConfig, tenantRulesCacheTag } from "@/decision/rules/load-tenant-rules";
import { generatePresetRulesConfig, mergePresetRules } from "@/decision/rules/generate-preset-rules";
import { writeTenantRulesConfig } from "@/decision/rules/write-tenant-rules";
import { getDb } from "@/data/db";
import { fetchVariantCatalogue } from "@/decision/rules/fetch-variant-catalogue";
import { buildTenantExport } from "@/lib/tenant-export/build-tenant-export";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoredRule } from "@/decision/rules/stored-rule";
import { getRequiredAdminSession } from "@/lib/admin-auth/authorization";
import { isSelfServiceEnabled }    from "@/lib/self-service/self-service-store";
import { getTenantById }           from "@/tenant/server";
import { getTenantAiRuntimeConfig } from "@/ai/config";
import { createAiProvider }        from "@/ai/providers/create-ai-provider";
import {
  checkWalletForAiGeneration,
  aiGenerationBlockMessage,
}                                  from "@/billing/ai-generation-guard";
import { safeBaseConfig, type RuleSuggestionBrief } from "@/ai/rule-suggester";
import { runRuleSuggestion, chargeForRuleSuggestion } from "@/ai/rule-suggestion-flow";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";

// ── Typed query helpers ────────────────────────────────────────────────────────
//
// The hand-authored Database type lacks the PostgrestVersion discriminant that
// the Supabase v2 client requires, so both .select() (returns never) and
// .upsert() (expects never) fail in strict mode.  Cast through unknown to
// give TypeScript the shapes it needs without any unsafe coercion at runtime.

type SingleResult<T> = { data: T | null; error: { message: string } | null };
function asSingle<T>(result: unknown): SingleResult<T> { return result as SingleResult<T>; }

// ── Key helper ─────────────────────────────────────────────────────────────────

/** Returns the rules_config table key for a given tenant. */
function tenantRulesKey(tenantId: string): string {
  return `homepage_${tenantId}`;
}

/**
 * The tenant's saved row, read past the cache, for a read-modify-write.
 * "broken" = a row exists but cannot be read as a rules config; writing over
 * it would replace the tenant's rules with something else, so callers refuse.
 */
async function readRulesRowForWrite(tenantId: string): Promise<
  | { kind: "none" }
  | { kind: "ok"; config: StoredRulesConfig }
  | { kind: "broken" }
  | { kind: "error"; message: string }
> {
  const { data, error } = asSingle<{ config: unknown }>(
    await getDb().from("rules_config").select("config").eq("key", tenantRulesKey(tenantId)).maybeSingle(),
  );
  if (error) return { kind: "error", message: error.message };
  if (!data) return { kind: "none" };
  const errors = validateStoredConfig(data.config, undefined, { allowUnknownVariantKeys: true });
  return errors.length === 0 ? { kind: "ok", config: data.config as StoredRulesConfig } : { kind: "broken" };
}

const BROKEN_ROW_MESSAGE =
  "The saved rules cannot be read, so they were left as they are. Fix them in the editor and save, or use Reset.";

// ── Read ───────────────────────────────────────────────────────────────────────

/**
 * Load the rules configuration for a specific tenant.
 * Falls back to SEED_RULES_CONFIG when no row exists yet so the editor always
 * has something sensible to display on first load.
 *
 * Validation uses the same CMS variant extraKeys as the save path so that
 * configs containing CMS-sourced variant keys (e.g. Sanity heroVariant docs)
 * pass validation on read just as they did on write.
 */
export async function getTenantRulesAction(tenantId: string): Promise<{
  ok:     true;
  config: StoredRulesConfig;
  /**
   * Set when `config` is the seed, not what is in effect: "none" = no saved
   * rules yet (decide then uses the built-in runtime rules), "invalid" = the
   * saved row could not be loaded into the editor.
   */
  seed?:  "none" | "invalid";
  /**
   * Variant keys in the saved rules that the CMS catalogue does not offer now
   * (a variant was removed, or the CMS could not be reached). The rules are
   * loaded as they run; a save is refused until these are fixed.
   */
  unknownKeys?: string[];
} | {
  ok:    false;
  error: string;
}> {
  await requireTenantAction(tenantId);

  if (!tenantId) {
    return { ok: false, error: "tenantId must be a non-empty string" };
  }

  const key = tenantRulesKey(tenantId);

  // Fetch DB row and CMS catalogue in parallel — the catalogue is needed so
  // that the read-side validation accepts the same variant keys as the write.
  const [result, catalogue] = await Promise.all([
    asSingle<{ config: Record<string, unknown> }>(
      getDb()
        .from("rules_config")
        .select("config")
        .eq("key", key)
        .maybeSingle(),
    ),
    fetchVariantCatalogue(tenantId),
  ]);

  const { data, error } = result;

  if (error) {
    const message = error.message;
    console.error(`[tenant-rules-actions] Failed to read rules for "${tenantId}":`, message);
    return { ok: false, error: `Failed to read rules: ${message}` };
  }

  if (!data) {
    // No row yet — return seed so the editor shows defaults on first visit.
    return { ok: true, config: SEED_RULES_CONFIG, seed: "none" };
  }

  // Use the same extraKeys as the save path for consistent validation.
  const extraKeys = {
    heroKeys:  catalogue.hero.filter((e) => e.source !== "platform").map((e) => e.key),
    proofKeys: catalogue.proof.filter((e) => e.source !== "platform").map((e) => e.key),
    ctaKeys:   catalogue.cta.filter((e) => e.source !== "platform").map((e) => e.key),
  };

  const raw = data.config as unknown;
  const errors = validateStoredConfig(raw, extraKeys);

  if (errors.length > 0) {
    // The runtime reads leniently (unknown variant keys allowed). When only the
    // variant keys fail, show the rules as they run, with the keys flagged:
    // showing the seed instead made a Save replace the live rules with it.
    const lenient = validateStoredConfig(raw, extraKeys, { allowUnknownVariantKeys: true });
    if (lenient.length === 0) {
      return { ok: true, config: raw as StoredRulesConfig, unknownKeys: errors.map((e) => (e.ruleId ? `${e.ruleId}: ` : "") + e.message) };
    }
    // Row is structurally broken — return seed so the editor can recover.
    console.warn(
      `[tenant-rules-actions] rules_config row for "${tenantId}" failed validation; using seed:`,
      errors,
    );
    return { ok: true, config: SEED_RULES_CONFIG, seed: "invalid" };
  }

  return { ok: true, config: raw as StoredRulesConfig };
}

// ── Write ──────────────────────────────────────────────────────────────────────

/**
 * Validate and persist a rules configuration for a specific tenant.
 *
 * The `updatedAt` timestamp is always stamped server-side.
 * Returns `{ ok: true }` on success, or `{ ok: false, error }` on failure.
 */
export async function saveTenantRulesAction(
  tenantId: string,
  config:   unknown,
): Promise<{ ok: true } | { ok: false; error: string; fieldErrors?: string[] }> {
  await requireTenantAction(tenantId);

  if (!tenantId) {
    return { ok: false, error: "tenantId must be a non-empty string" };
  }

  // Fetch CMS variant keys so the validator accepts CMS-created variants.
  const catalogue = await fetchVariantCatalogue(tenantId);
  const extraKeys = {
    heroKeys:  catalogue.hero.filter((e) => e.source !== "platform").map((e) => e.key),
    proofKeys: catalogue.proof.filter((e) => e.source !== "platform").map((e) => e.key),
    ctaKeys:   catalogue.cta.filter((e) => e.source !== "platform").map((e) => e.key),
  };

  // Validate first — reject anything that doesn't pass the whitelist checks.
  const errors = validateStoredConfig(config, extraKeys);
  if (errors.length > 0) {
    const messages = errors.map((e) =>
      e.ruleId ? `[${e.ruleId}] ${e.field}: ${e.message}` : `${e.field}: ${e.message}`,
    );
    return {
      ok:          false,
      error:       `Validation failed (${errors.length} error${errors.length === 1 ? "" : "s"}).`,
      fieldErrors: messages,
    };
  }

  // Preserves rulesEnabled when the incoming config leaves it out (the
  // RulesEditor saves without knowing about the GlobalRulesToggle), stamps
  // updatedAt and expires the rules cache. Shared with the bundle import.
  const written = await writeTenantRulesConfig(tenantId, config as StoredRulesConfig);
  if (!written.ok) return { ok: false, error: written.error };

  revalidatePath(`/admin/tenants/${tenantId}/rules`);
  return { ok: true };
}

// ── AI rule suggestion (D1 fase 2) ────────────────────────────────────────────

/**
 * Propose ONE personalization rule for this tenant via the shared AiProvider,
 * credit-metered (Brainpower, 6 cr) with a pre-call wallet guard. Returns a
 * VALIDATED draft StoredRule — the caller inserts it into the RulesEditor as an
 * editable, UNSAVED draft. This action NEVER writes to rules_config: "adviseert,
 * beslist niet". The operator adjusts and saves via saveTenantRulesAction (which
 * re-validates the whole config).
 *
 * Guards mirror fase 1: admin session + self-service. Charges only on a valid,
 * validated suggestion (no charge on provider / parse / validation error).
 *
 * @param existing  The editor's current rules ({ id, priority }) so the assigned
 *                  id + priority never collide with what the operator sees.
 */
export async function suggestRuleAction(
  tenantId: string,
  brief:    RuleSuggestionBrief,
  existing: { id: string; priority: number }[] = [],
): Promise<{ ok: true; rule: StoredRule } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  if (!tenantId) {
    return { ok: false, error: "tenantId must be a non-empty string" };
  }

  await getRequiredAdminSession();

  // Self-service gate — AI rule suggestion is a self-service authoring feature
  // (mirrors the fase-1 variant generator).
  if (!(await isSelfServiceEnabled(tenantId))) {
    return {
      ok:    false,
      error: "Self-service staat uit voor deze tenant (agency-led). Zet 'Self-service mode' aan bij Settings om AI-regelvoorstellen te gebruiken.",
    };
  }

  if (!brief || typeof brief.audience !== "string" || brief.audience.trim() === "") {
    return { ok: false, error: "Geef een korte omschrijving van de doelgroep om een regel voor te stellen." };
  }

  // Variant catalogue → allowed keys (for the prompt) + extraKeys (for validation).
  const catalogue = await fetchVariantCatalogue(tenantId);
  const extraKeys = {
    heroKeys:  catalogue.hero.filter((e) => e.source !== "platform").map((e) => e.key),
    proofKeys: catalogue.proof.filter((e) => e.source !== "platform").map((e) => e.key),
    ctaKeys:   catalogue.cta.filter((e) => e.source !== "platform").map((e) => e.key),
  };

  // Validated base config to merge the suggestion into (falls back to seed).
  const loaded     = await loadTenantRulesConfig(tenantId, extraKeys);
  const baseConfig = safeBaseConfig(loaded, extraKeys);

  const ctx = {
    catalogue: {
      heroKeys:  catalogue.hero.map((e) => e.key),
      proofKeys: catalogue.proof.map((e) => e.key),
      ctaKeys:   catalogue.cta.map((e) => e.key),
    },
    extraKeys,
    baseConfig,
    takenIds:        existing.map((e) => e.id),
    takenPriorities: existing.map((e) => e.priority),
  };

  // Resolve the tenant's configured provider (shared AiProvider abstraction).
  const tenant   = await getTenantById(tenantId);
  const aiConfig = getTenantAiRuntimeConfig(tenant);
  const provider = createAiProvider(aiConfig.liveProvider);

  const client = getDb() as unknown as SupabaseClient;

  // Credit-metered flow: wallet guard BEFORE the call, charge only AFTER a
  // valid, validated suggestion.
  return runRuleSuggestion(tenantId, brief, ctx, {
    checkWallet:    (id) => checkWalletForAiGeneration(client, id),
    generate:       (r) => provider.generate(r),
    charge:         (rule) => chargeForRuleSuggestion(client, tenantId, rule),
    blockMessage:   aiGenerationBlockMessage,
    retryOnInvalid: true,
  });
}

// ── Export tenant data (portability) ──────────────────────────────────────────

/**
 * Export a tenant's accumulated personalization value (rules/segmentation,
 * variants, visitor profiles + interest history) as a downloadable JSON string.
 *
 * Read-only: mutates nothing. The client turns the returned string into a file
 * download. Backs the "take your work with you" export — a portability
 * guarantee and a no-lock-in sales argument.
 */
export async function exportTenantDataAction(
  tenantId: string,
): Promise<{ ok: true; json: string; filename: string } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  if (!tenantId) {
    return { ok: false, error: "tenantId must be a non-empty string" };
  }

  try {
    const data = await buildTenantExport(tenantId);
    const stamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    return {
      ok:       true,
      json:     JSON.stringify(data, null, 2),
      filename: `mister-chameleon-export_${tenantId}_${stamp}.json`,
    };
  } catch (err) {
    return {
      ok:    false,
      error: `Export failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

// ── Toggle global rules enabled ───────────────────────────────────────────────

/**
 * Set the tenant-level rules master switch (rulesEnabled).
 *
 * Reads the current config, flips rulesEnabled, and writes back.
 * When no config row exists yet, creates one from seed with the new flag.
 */
export async function setTenantRulesEnabledAction(
  tenantId: string,
  enabled:  boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  if (!tenantId) {
    return { ok: false, error: "tenantId must be a non-empty string" };
  }

  // The saved config, or the seed when there is none yet. A row that cannot
  // be read is refused: falling back to the seed replaced the tenant's rules.
  const row = await readRulesRowForWrite(tenantId);
  if (row.kind === "error")  return { ok: false, error: `Failed to read rules: ${row.message}` };
  if (row.kind === "broken") return { ok: false, error: BROKEN_ROW_MESSAGE };
  const existing: StoredRulesConfig = row.kind === "ok"
    ? row.config
    : { ...SEED_RULES_CONFIG, updatedAt: new Date().toISOString() };

  const toWrite: StoredRulesConfig = {
    ...existing,
    rulesEnabled: enabled,
    updatedAt:    new Date().toISOString(),
  };

  const key = tenantRulesKey(tenantId);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (getDb() as any)
    .from("rules_config")
    .upsert(
      {
        key,
        config:     toWrite as unknown as Record<string, unknown>,
        updated_at: toWrite.updatedAt,
      },
      { onConflict: "key" },
    ) as { error: { message: string } | null };

  if (error) {
    return { ok: false, error: `Failed to update rules enabled flag: ${(error as { message: string }).message}` };
  }

  revalidatePath(`/admin/tenants/${tenantId}/rules`);
  revalidateTag(tenantRulesCacheTag(tenantId), {});
  return { ok: true };
}

// ── Reset ──────────────────────────────────────────────────────────────────────

/**
 * Reset a tenant's rules configuration to the seed (code-defined) defaults.
 * Overwrites the tenant's row in rules_config with SEED_RULES_CONFIG.
 */
export async function resetTenantRulesAction(
  tenantId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  if (!tenantId) {
    return { ok: false, error: "tenantId must be a non-empty string" };
  }

  // Reset replaces the rules, not the master switch: a tenant that had
  // personalization off would otherwise find it running again.
  const row = await readRulesRowForWrite(tenantId);
  if (row.kind === "error") return { ok: false, error: `Failed to read rules: ${row.message}` };
  const rulesEnabled = row.kind === "ok" ? row.config.rulesEnabled : undefined;
  const seed: StoredRulesConfig = {
    ...SEED_RULES_CONFIG,
    ...(rulesEnabled !== undefined ? { rulesEnabled } : {}),
    updatedAt: new Date().toISOString(),
  };

  const key = tenantRulesKey(tenantId);

  // TS2769: same suppression as saveTenantRulesAction — Database Insert = never.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (getDb() as any)
    .from("rules_config")
    .upsert(
      {
        key,
        config:     seed as unknown as Record<string, unknown>,
        updated_at: seed.updatedAt,
      },
      { onConflict: "key" },
    ) as { error: { message: string } | null };

  if (error) {
    return { ok: false, error: `Failed to reset rules: ${(error as { message: string }).message}` };
  }

  revalidatePath(`/admin/tenants/${tenantId}/rules`);
  revalidateTag(tenantRulesCacheTag(tenantId), {});
  return { ok: true };
}

// ── Seed preset rules ─────────────────────────────────────────────────────────

/**
 * Seed all 19 scenario preset rules into a tenant's rules_config.
 *
 * Merges with any existing config: tenant-authored rules (source="tenant") are
 * preserved untouched.  Blueprint-sourced preset rules are refreshed.  New
 * preset rules that don't yet exist are added.
 *
 * Safe to call on tenants that already have a config — it will not wipe
 * anything the tenant has customised.
 */
export async function seedPresetRulesAction(
  tenantId: string,
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  if (!tenantId) {
    return { ok: false, error: "tenantId must be a non-empty string" };
  }

  try {
    const generated = generatePresetRulesConfig(tenantId);
    const row = await readRulesRowForWrite(tenantId);
    if (row.kind === "error")  return { ok: false, error: `Failed to read rules: ${row.message}` };
    if (row.kind === "broken") return { ok: false, error: BROKEN_ROW_MESSAGE };

    const configToWrite = row.kind === "ok"
      ? mergePresetRules(row.config, generated)
      : generated;

    // The same structural check as every other write; a merge that does not
    // pass is not written (it used to land unchecked and break the editor).
    const errors = validateStoredConfig(configToWrite, undefined, { allowUnknownVariantKeys: true });
    if (errors.length > 0) {
      return {
        ok:    false,
        error: `The preset rules do not fit the current rules: ${errors.slice(0, 3).map((e) => (e.ruleId ? `[${e.ruleId}] ` : "") + e.message).join(" ")}`,
      };
    }

    // Stamps updatedAt and expires the rules cache, so the presets run at once.
    const written = await writeTenantRulesConfig(tenantId, configToWrite);
    if (!written.ok) return { ok: false, error: `Failed to seed preset rules: ${written.error}` };

    revalidatePath(`/admin/tenants/${tenantId}/rules`);
    return { ok: true, count: configToWrite.rules.length };
  } catch (err) {
    return {
      ok:    false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
