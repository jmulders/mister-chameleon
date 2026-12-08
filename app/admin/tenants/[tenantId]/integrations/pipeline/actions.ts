"use server";

/**
 * app/admin/tenants/[tenantId]/integrations/pipeline/actions.ts
 *
 * Server actions for reading and writing per-tenant enrichment pipeline
 * stage configuration (ordering + activation state).
 *
 * Data is stored in `public.tenant_pipeline_stages` — one row per
 * (tenant_id, stage_key) pair. A row overrides the stage's switch on
 * Integrations (or its platform setting). Without a row the stage follows
 * that switch and the registry order, see lib/enrichment/stage-fallbacks.ts.
 * Saves therefore only keep rows that differ from that, and Reset deletes
 * them, so this page never silently overrules Integrations.
 */

import { createClient }             from "@supabase/supabase-js";
import { revalidatePath }           from "next/cache";
import { getRequiredAdminSession }  from "@/lib/admin-auth/authorization";
import {
  PIPELINE_STAGE_REGISTRY,
  type PipelineStageDefinition,
} from "@/lib/enrichment/pipeline-stage-registry";
import {
  getPlatformFirstPartyCompanySettings,
  getPlatformEnricherSettings,
  firstPartyCompanyFlags,
} from "@/platform/platform-store";
import { getTenantById } from "@/tenant/server";
import { stageFallback, pipelineRowsToKeep, addressStageFlags, type PlatformStageFlags } from "@/lib/enrichment/stage-fallbacks";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";

// ── First-party company-DB ToS toggles ────────────────────────────────────────
//
// Two independent per-tenant policy toggles, stored in tenant_pipeline_stages
// under dedicated keys (NOT reorderable pipeline stages). Each is tri-state:
//   • "inherit" — no DB row; falls back to the platform default.
//   • "on"/"off"— a DB row overrides the platform default.
const FIRSTPARTY_CONSUME_KEY    = "firstpartyConsume";
const FIRSTPARTY_CONTRIBUTE_KEY = "firstpartyContribute";
export type FirstPartyToggleState = "inherit" | "on" | "off";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PipelineStageRow {
  stageKey:    string;
  position:    number;
  enabled:     boolean;
  /** Merged from PIPELINE_STAGE_REGISTRY — not stored in DB. */
  meta:        PipelineStageDefinition;
}

export interface PipelineConfig {
  tenantId: string;
  /** All configurable stages from the registry, sorted by (wave, position). */
  stages:   PipelineStageRow[];
  /** True when at least one stage has its own row; false when every stage follows Integrations. */
  fromDb:   boolean;
}

export interface PipelineActionResult {
  ok:      boolean;
  error?:  string;
}

// ── Supabase client ───────────────────────────────────────────────────────────

function makeClient() {
  return createClient(
    process.env["NEXT_PUBLIC_SUPABASE_URL"]!,
    process.env["SUPABASE_SERVICE_ROLE_KEY"]!,
    { auth: { persistSession: false } },
  );
}

// ── First-party toggles: read + write ─────────────────────────────────────────

export interface FirstPartyTogglesConfig {
  tenantId:            string;
  consume:            FirstPartyToggleState;
  contribute:         FirstPartyToggleState;
  /** Resolved platform defaults, shown as the "inherit" value. */
  platformConsume:    boolean;
  platformContribute: boolean;
}

export async function getFirstPartyTogglesAction(
  tenantId: string,
): Promise<FirstPartyTogglesConfig> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  const db = makeClient();
  const platformResult = await getPlatformFirstPartyCompanySettings();
  const defaults = firstPartyCompanyFlags(platformResult.ok ? platformResult.data : {});

  let consume:    FirstPartyToggleState = "inherit";
  let contribute: FirstPartyToggleState = "inherit";
  try {
    const { data } = await db
      .from("tenant_pipeline_stages")
      .select("stage_key, enabled")
      .eq("tenant_id", tenantId)
      .in("stage_key", [FIRSTPARTY_CONSUME_KEY, FIRSTPARTY_CONTRIBUTE_KEY]);
    for (const row of (data ?? []) as { stage_key: string; enabled: boolean }[]) {
      const state: FirstPartyToggleState = row.enabled ? "on" : "off";
      if (row.stage_key === FIRSTPARTY_CONSUME_KEY)    consume    = state;
      if (row.stage_key === FIRSTPARTY_CONTRIBUTE_KEY) contribute = state;
    }
  } catch { /* table missing → inherit */ }

  return {
    tenantId,
    consume,
    contribute,
    platformConsume:    defaults.consume,
    platformContribute: defaults.contribute,
  };
}

async function applyToggle(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db:       any,
  tenantId: string,
  stageKey: string,
  state:    FirstPartyToggleState,
): Promise<{ error?: { code?: string; message: string } }> {
  if (state === "inherit") {
    const { error } = await db
      .from("tenant_pipeline_stages")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("stage_key", stageKey);
    return { error: error ?? undefined };
  }
  const { error } = await db
    .from("tenant_pipeline_stages")
    .upsert(
      { tenant_id: tenantId, stage_key: stageKey, position: 1, enabled: state === "on", updated_at: new Date().toISOString() },
      { onConflict: "tenant_id,stage_key" },
    );
  return { error: error ?? undefined };
}

export async function saveFirstPartyTogglesAction(
  tenantId:   string,
  consume:    FirstPartyToggleState,
  contribute: FirstPartyToggleState,
): Promise<PipelineActionResult> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  if (!tenantId) return { ok: false, error: "tenantId is required." };

  const db = makeClient();
  for (const [key, state] of [
    [FIRSTPARTY_CONSUME_KEY, consume],
    [FIRSTPARTY_CONTRIBUTE_KEY, contribute],
  ] as const) {
    const { error } = await applyToggle(db, tenantId, key, state);
    if (error) {
      if (error.code === "42P01") {
        return { ok: false, error: "Pipeline stages table not found. Apply migration 090, then reload." };
      }
      return { ok: false, error: error.message };
    }
  }

  revalidatePath(`/admin/tenants/${tenantId}/integrations/pipeline`);
  return { ok: true };
}

// ── Effective state without a row ────────────────────────────────────────────

/** What each stage does without a row: its Integrations switch or platform setting. */
async function loadStageFallback(tenantId: string): Promise<(stageKey: string) => boolean> {
  const [tenant, platform] = await Promise.all([
    getTenantById(tenantId),
    getPlatformEnricherSettings(),
  ]);
  const flag = (r: { ok: boolean; data?: unknown }) =>
    Boolean(r.ok && (r.data as { enabled?: boolean } | undefined)?.enabled);
  const platformFlags: PlatformStageFlags = {
    reverseGeo:  flag(platform.reverseGeocode),
    weather:     flag(platform.weather),
    cbsLocation: flag(platform.cbsLocation),
    ...addressStageFlags(process.env),
  };
  return (stageKey) => stageFallback(stageKey, tenant, platformFlags);
}

// ── getPipelineConfig ─────────────────────────────────────────────────────────

/**
 * Load the enrichment pipeline config for a tenant.
 *
 * Returns DB rows when present, otherwise returns the default config from
 * PIPELINE_STAGE_REGISTRY.  Each row is enriched with the static metadata
 * (label, description, wave, etc.) from the registry.
 *
 * Stages in the registry that have no DB row get their default values.
 */
export async function getPipelineConfigAction(
  tenantId: string,
): Promise<PipelineConfig> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  const db = makeClient();

  const [{ data, error }, fallback] = await Promise.all([
    db
      .from("tenant_pipeline_stages")
      .select("stage_key, position, enabled")
      .eq("tenant_id", tenantId)
      .in("stage_key", PIPELINE_STAGE_REGISTRY.map((s) => s.key))
      .order("position", { ascending: true }),
    loadStageFallback(tenantId),
  ]);

  // 42P01 = table does not exist (migration not yet applied) — return defaults silently.
  // Only stage rows count; the first-party policy rows are not pipeline stages.
  const fromDb = !error && data !== null && data.length > 0;

  // Build a map of DB values for fast lookup
  const dbMap = new Map(
    fromDb
      ? (data as { stage_key: string; position: number; enabled: boolean }[]).map(
          (r) => [r.stage_key, { position: r.position, enabled: r.enabled }],
        )
      : [],
  );

  // Merge registry metadata with DB values (or defaults)
  const stages: PipelineStageRow[] = PIPELINE_STAGE_REGISTRY.map((def) => {
    const dbRow = dbMap.get(def.key);
    return {
      stageKey: def.key,
      position: dbRow?.position ?? def.defaultPosition,
      // Without a row the stage follows Integrations (or the platform), which is what runs.
      enabled:  dbRow?.enabled  ?? fallback(def.key),
      meta:     def,
    };
  });

  // Sort by wave group first, then position within wave
  const waveOrder: Record<string, number> = { "1": 0, "2": 1, "sequential": 2 };
  stages.sort((a, b) => {
    const wA = waveOrder[String(a.meta.wave)] ?? 0;
    const wB = waveOrder[String(b.meta.wave)] ?? 0;
    if (wA !== wB) return wA - wB;
    return a.position - b.position;
  });

  return { tenantId, stages, fromDb };
}

// ── savePipelineConfig ────────────────────────────────────────────────────────

/**
 * Persist the enrichment pipeline config for a tenant.
 *
 * Keeps a row only for stages that differ from what they do without one (their
 * Integrations switch or platform setting, and the registry position); rows
 * for the others are deleted so those stages keep following Integrations.
 * Stage keys not present in PIPELINE_STAGE_REGISTRY are dropped.
 */
export async function savePipelineConfigAction(
  tenantId: string,
  stages: Array<{ stageKey: string; position: number; enabled: boolean }>,
): Promise<PipelineActionResult> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  if (!tenantId) {
    return { ok: false, error: "tenantId is required." };
  }

  // Validate: only known stage keys are allowed
  const validKeys = new Set(PIPELINE_STAGE_REGISTRY.map((s) => s.key));
  const cleaned = stages
    .filter((s) => validKeys.has(s.stageKey))
    .map((s) => ({ stageKey: s.stageKey, position: Math.max(1, Math.round(s.position)), enabled: Boolean(s.enabled) }));

  if (cleaned.length === 0) {
    return { ok: false, error: "No valid stage keys provided." };
  }

  const fallback = await loadStageFallback(tenantId);
  const defaults = new Map(PIPELINE_STAGE_REGISTRY.map((s) => [s.key, s.defaultPosition]));
  const keep = pipelineRowsToKeep(cleaned, defaults, fallback);
  const keepKeys = new Set(keep.map((s) => s.stageKey));
  const dropKeys = cleaned.map((s) => s.stageKey).filter((k) => !keepKeys.has(k));

  const db = makeClient();

  if (dropKeys.length > 0) {
    const { error: deleteError } = await db
      .from("tenant_pipeline_stages")
      .delete()
      .eq("tenant_id", tenantId)
      .in("stage_key", dropKeys);
    if (deleteError) {
      console.error("[pipeline/actions] savePipelineConfigAction delete error:", deleteError);
      if (deleteError.code === "42P01") {
        return { ok: false, error: "Pipeline stages table not found. Run `supabase db push` to apply migration 090, then reload." };
      }
      return { ok: false, error: deleteError.message };
    }
  }

  const rows = keep.map((s) => ({
    tenant_id:  tenantId,
    stage_key:  s.stageKey,
    position:   s.position,
    enabled:    s.enabled,
    updated_at: new Date().toISOString(),
  }));
  const { error } = rows.length > 0
    ? await db.from("tenant_pipeline_stages").upsert(rows, { onConflict: "tenant_id,stage_key" })
    : { error: null };

  if (error) {
    console.error("[pipeline/actions] savePipelineConfigAction error:", error);
    // 42P01 = table does not exist — migration not applied yet
    if (error.code === "42P01") {
      return {
        ok:    false,
        error: "Pipeline stages table not found. Run `supabase db push` to apply migration 090, then reload.",
      };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath(`/admin/tenants/${tenantId}/integrations/pipeline`);
  return { ok: true };
}

// ── resetPipelineConfig ───────────────────────────────────────────────────────

/**
 * Reset a tenant's pipeline config: delete the stage rows, so every stage
 * follows its Integrations switch (or platform setting) and the registry order
 * again. It used to re-insert registry defaults, which overruled Integrations.
 */
export async function resetPipelineConfigAction(
  tenantId: string,
): Promise<PipelineActionResult> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  if (!tenantId) {
    return { ok: false, error: "tenantId is required." };
  }

  const db = makeClient();

  // Delete existing rows for this tenant — but only the reorderable pipeline
  // stages. The first-party ToS toggles (firstpartyConsume / firstpartyContribute)
  // are policy rows, not pipeline stages: a pipeline-order reset must not silently
  // flip a tenant's data-sharing permissions.
  const { error: deleteError } = await db
    .from("tenant_pipeline_stages")
    .delete()
    .eq("tenant_id", tenantId)
    .in("stage_key", PIPELINE_STAGE_REGISTRY.map((s) => s.key));

  if (deleteError) {
    console.error("[pipeline/actions] resetPipelineConfigAction delete error:", deleteError);
    if (deleteError.code === "42P01") {
      return {
        ok:    false,
        error: "Pipeline stages table not found. Run `supabase db push` to apply migration 090, then reload.",
      };
    }
    return { ok: false, error: deleteError.message };
  }

  revalidatePath(`/admin/tenants/${tenantId}/integrations/pipeline`);
  return { ok: true };
}
