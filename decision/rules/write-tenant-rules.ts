/**
 * Write a tenant's rules configuration (rules_config, key homepage_<tenant>).
 *
 * The one write path for an already validated config: the rules editor's save
 * and the bundle import both use it. Callers validate first and check access.
 *
 *   - rulesEnabled is kept from the stored config when the incoming one leaves
 *     it out (the master switch is managed on its own).
 *   - updatedAt is stamped here. It is also the version the compiled-rules
 *     cache is keyed on, so a write is picked up at once.
 *   - The tenant's rules cache tag is expired.
 */

import "server-only";

import { revalidateTag } from "next/cache";
import { getDb } from "@/data/db";
import { loadTenantRulesConfig, tenantRulesConfigKey, tenantRulesCacheTag } from "./load-tenant-rules";
import type { StoredRulesConfig } from "./stored-rule";

export async function writeTenantRulesConfig(
  tenantId: string,
  config:   StoredRulesConfig,
): Promise<{ ok: true; updatedAt: string } | { ok: false; error: string }> {
  let rulesEnabled: boolean | undefined = config.rulesEnabled;
  if (rulesEnabled === undefined) {
    const existing = await loadTenantRulesConfig(tenantId, undefined, { allowUnknownVariantKeys: true });
    if (existing?.rulesEnabled !== undefined) rulesEnabled = existing.rulesEnabled;
  }

  const toWrite: StoredRulesConfig = {
    ...config,
    ...(rulesEnabled !== undefined ? { rulesEnabled } : {}),
    updatedAt: new Date().toISOString(),
  };

  // The hand-authored Database type resolves the Insert row to `never`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (getDb() as any)
    .from("rules_config")
    .upsert(
      { key: tenantRulesConfigKey(tenantId), config: toWrite as unknown as Record<string, unknown>, updated_at: toWrite.updatedAt },
      { onConflict: "key" },
    ) as { error: { message: string } | null };

  if (error) {
    console.error(`[write-tenant-rules] Failed to write rules for "${tenantId}":`, error.message);
    return { ok: false, error: `Failed to save rules: ${error.message}` };
  }

  revalidateTag(tenantRulesCacheTag(tenantId), {});
  return { ok: true, updatedAt: toWrite.updatedAt };
}
