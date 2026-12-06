/**
 * Import a bundle of adaptive blocks and rules into one tenant.
 *
 * Replaces the hand-written production SQL a tenant setup needed (Frissel demo,
 * 6 Dec 2026). The bundle is checked by parseImportBundle first; "check" stops
 * there, "import" then writes:
 *   - every block, upserted on (key, tenant): a block with the same key is
 *     replaced, other blocks of the tenant are left alone;
 *   - the rules, replacing the tenant's rules configuration as a whole, the
 *     same as a save in the rules editor.
 */

"use server";

import { revalidatePath }         from "next/cache";
import { requireTenantAction }    from "@/lib/admin-auth/action-guard";
import { rethrowNextInternal }    from "@/lib/server-action-guard";
import { parseImportBundle }      from "@/lib/adaptive-blocks/import-bundle";
import { upsertAdaptiveBlock }    from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { writeTenantRulesConfig } from "@/decision/rules/write-tenant-rules";

export type ImportBundleResult =
  | {
      ok:        true;
      imported:  boolean;          // false for a check
      blocks:    string[];         // block keys in the bundle
      rules:     number | null;    // number of rules, null without rules
      warnings:  string[];
      failed:    string[];         // blocks that could not be written
    }
  | { ok: false; errors: string[]; warnings: string[] };

export async function importTenantBundleAction(
  tenantId: string,
  json:     string,
  mode:     "check" | "import",
): Promise<ImportBundleResult> {
  await requireTenantAction(tenantId);
  try {
    const parsed = parseImportBundle(json);
    if (!parsed.ok) return parsed;
    const { bundle, warnings } = parsed;
    const summary = {
      blocks: bundle.blocks.map((b) => b.key),
      rules:  bundle.rules ? bundle.rules.rules.length : null,
      warnings,
    };
    if (mode === "check") return { ok: true, imported: false, failed: [], ...summary };

    const failed: string[] = [];
    for (const block of bundle.blocks) {
      const res = await upsertAdaptiveBlock({ ...block, tenantId });
      if (!res.ok) failed.push(`${block.key}: ${res.error}`);
    }

    if (bundle.rules) {
      const written = await writeTenantRulesConfig(tenantId, bundle.rules);
      if (!written.ok) {
        return { ok: false, errors: [...failed, written.error], warnings };
      }
    }

    revalidatePath(`/admin/tenants/${tenantId}/personalization/blocks`);
    revalidatePath(`/admin/tenants/${tenantId}/rules`);
    return { ok: true, imported: true, failed, ...summary };
  } catch (err) {
    rethrowNextInternal(err);
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)], warnings: [] };
  }
}
