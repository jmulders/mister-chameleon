/**
 * billing/category-gate.ts
 *
 * The cost-control switches on the billing page (Recognition, Adaptation,
 * Brainpower). A category that is switched off stops its paid enrichments.
 * The switches were saved to platform_settings (`credit_settings:<tenant>`)
 * but nothing read them, so switching one off changed nothing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CreditCategory } from "./credits";
import { ENRICHMENT_TYPE_CONFIG, STAGE_LABEL_TO_EVENT_TYPE } from "./enrichment-pricing";

/**
 * Paid stages the generic tracker does not bill (they are billed elsewhere or
 * per call), with the category they belong to, so a switch stops them too.
 */
const EXTRA_STAGE_CATEGORY: Readonly<Record<string, CreditCategory>> = {
  "Leadinfo":                     "recognition",
  "MaxMind GeoIP (web)":          "recognition",
  "KvK Zoeken (officieel kvk.nl)": "recognition",
};

/** The category of a pipeline stage, or null for a free stage. */
export function categoryOfStage(label: string): CreditCategory | null {
  const type = STAGE_LABEL_TO_EVENT_TYPE[label];
  if (type) return ENRICHMENT_TYPE_CONFIG[type]?.category ?? null;
  return EXTRA_STAGE_CATEGORY[label] ?? null;
}

/** The stages left when the given categories are off, and the ones removed. */
export function filterStagesByCategory<T extends { label: string }>(
  stages: readonly T[],
  disabled: ReadonlySet<CreditCategory>,
): { kept: T[]; removed: string[] } {
  if (disabled.size === 0) return { kept: [...stages], removed: [] };
  const kept: T[] = [];
  const removed: string[] = [];
  for (const s of stages) {
    const cat = categoryOfStage(s.label);
    if (cat && disabled.has(cat)) removed.push(s.label);
    else kept.push(s);
  }
  return { kept, removed };
}

/** The categories in stored credit settings that are switched off. */
export function disabledCategories(value: unknown): Set<CreditCategory> {
  const enabled = (value as { enabledCategories?: Record<string, unknown> } | null)?.enabledCategories;
  const out = new Set<CreditCategory>();
  if (!enabled || typeof enabled !== "object") return out;
  for (const cat of ["recognition", "adaptation", "brainpower"] as const) {
    if (enabled[cat] === false) out.add(cat);
  }
  return out;
}

// Read on every pipeline run, so remembered per tenant for a minute.
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; value: Set<CreditCategory> }>();

/** The tenant's switched-off categories. Fails open: an error means none are off. */
export async function loadDisabledCategories(client: SupabaseClient, tenantId: string): Promise<Set<CreditCategory>> {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  try {
    const { data, error } = await client
      .from("platform_settings")
      .select("value")
      .eq("key", `credit_settings:${tenantId}`)
      .maybeSingle();
    const value = error ? new Set<CreditCategory>() : disabledCategories((data as { value?: unknown } | null)?.value);
    cache.set(tenantId, { at: Date.now(), value });
    return value;
  } catch {
    return new Set();
  }
}

/** Forget a tenant's cached switches (after a save). */
export function forgetDisabledCategories(tenantId: string): void {
  cache.delete(tenantId);
}
