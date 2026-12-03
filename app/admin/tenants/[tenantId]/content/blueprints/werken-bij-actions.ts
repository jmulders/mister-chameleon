"use server";

/**
 * Publish the werken-bij motivation pages of misterchameleon.nl.
 *
 * Super-admin only, and only for the tenant that serves misterchameleon.nl
 * (WERKEN_BIJ_TENANT). Safe to run again: everything is an upsert of our own
 * keys, existing rules and pages of the site are kept.
 *
 *   1. Page heroes (hero_page_*) and cards (proof_page_*) with their
 *      illustrations, and this site's versions of the motivation variants
 *      used by the rules, as the tenant's own adaptive blocks.
 *   2. The pages themselves in Statamic, through the platform's write route
 *      (the key stays on the server): overview, five motivation pages and
 *      /solliciteren with the application form.
 *   3. Two buttons on the existing /werken-bij hero ("Solliciteer", "Wat telt
 *      voor jou?"), added only when missing. The /werken-bij page itself in
 *      Statamic is not rewritten.
 *   4. The five motivation rules, added next to the site's own rules at free
 *      priorities from 25 (buildBlueprintRulesConfig keeps existing rules).
 */

import { revalidatePath, revalidateTag } from "next/cache";
import { getDb } from "@/data/db";
import { getRequiredAdminSession, isSuperAdmin } from "@/lib/admin-auth/authorization";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { getTenantById } from "@/tenant/server";
import { getStatamicWriteClient } from "@/blueprints/write-cms-pages";
import { STATAMIC_CACHE_TAG } from "@/cms/providers/statamic-client";
import { buildBlueprintRulesConfig } from "@/blueprints/build-rules-config";
import { loadTenantRulesConfig, tenantRulesConfigKey, tenantRulesCacheTag } from "@/decision/rules/load-tenant-rules";
import { MOTIVATION_RULES } from "@/blueprints/definitions/careers-motivation";
import { WERKEN_BIJ_PAGES, motivationOverrides, buildWerkenBijPageBlocks, WERKEN_BIJ_HERO_CTAS } from "@/cms/seed/mc-werken-bij";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

/** The tenant that serves misterchameleon.nl. */
const WERKEN_BIJ_TENANT = "statamic";

export interface PublishWerkenBijResult {
  ok:            boolean;
  error?:        string;
  blocksWritten: number;
  pagesWritten:  string[];
  heroButtons:   "added" | "present" | "skipped";
  rulesAdded:    number;
  warnings:      string[];
}

export async function publishWerkenBijMotivationAction(tenantId: string): Promise<PublishWerkenBijResult> {
  await requireTenantAction(tenantId);
  const session = await getRequiredAdminSession();
  const result: PublishWerkenBijResult = { ok: false, blocksWritten: 0, pagesWritten: [], heroButtons: "skipped", rulesAdded: 0, warnings: [] };
  if (!isSuperAdmin(session)) return { ...result, error: "Only platform admins can publish these pages." };
  if (tenantId !== WERKEN_BIJ_TENANT) return { ...result, error: "These pages belong to the Mister Chameleon site only." };

  const tenant = await getTenantById(tenantId);
  if (!tenant) return { ...result, error: "Tenant not found." };

  // ── 1. Adaptive blocks (own keys) ─────────────────────────────────────────
  const blocks = [
    ...WERKEN_BIJ_PAGES.flatMap((p) => [
      { key: p.hero.key, label: `Pagina ${p.title}`, content: p.hero.content },
      ...(p.proof ? [{ key: p.proof.key, label: `Pagina ${p.title}, kaarten`, content: p.proof.content }] : []),
    ]),
    ...motivationOverrides(),
  ];
  const now = new Date().toISOString();
  const { error: blocksError } = await db().from("adaptive_blocks").upsert(
    blocks.map((b) => ({ key: b.key, tenant_id: tenantId, label: b.label, is_active: true, default_variant: b.content, updated_at: now })),
    { onConflict: "key,tenant_id" },
  );
  if (blocksError) return { ...result, error: `Blocks not written: ${blocksError.message}` };
  result.blocksWritten = blocks.length;

  // ── 2. Pages in Statamic ──────────────────────────────────────────────────
  const client = await getStatamicWriteClient(tenant);
  if (!client) return { ...result, error: "No Statamic address configured for this tenant." };
  for (const page of WERKEN_BIJ_PAGES) {
    try {
      await client.upsertEntry("pages", page.slug, {
        title:           page.title,
        blueprint:       "pages",
        template:        "default",
        seo_title:       `${page.title} | Werken bij Mister Chameleon`,
        seo_description: page.seoDescription,
        meta_keywords:   page.metaKeywords.join(", "),
        page_blocks:     buildWerkenBijPageBlocks(page),
      });
      result.pagesWritten.push(`/${page.slug}`);
    } catch (err) {
      result.warnings.push(`/${page.slug}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // ── 3. Buttons on the existing /werken-bij hero ───────────────────────────
  const { data: heroRow } = await db().from("adaptive_blocks")
    .select("default_variant").eq("key", "hero_page_werken_bij").eq("tenant_id", tenantId).maybeSingle();
  const hero = (heroRow?.default_variant ?? null) as { ctas?: { href?: string }[] } | null;
  if (hero) {
    const ctas = Array.isArray(hero.ctas) ? hero.ctas : [];
    const missing = WERKEN_BIJ_HERO_CTAS.filter((c) => !ctas.some((x) => x?.href === c.href));
    if (missing.length === 0) {
      result.heroButtons = "present";
    } else {
      const { error } = await db().from("adaptive_blocks")
        .update({ default_variant: { ...hero, ctas: [...ctas, ...missing] }, updated_at: now })
        .eq("key", "hero_page_werken_bij").eq("tenant_id", tenantId);
      if (error) result.warnings.push(`Werken-bij buttons not added: ${error.message}`);
      else result.heroButtons = "added";
    }
  } else {
    result.warnings.push("The /werken-bij hero block was not found; no buttons added.");
  }

  // ── 4. Motivation rules next to the site's own rules ──────────────────────
  try {
    const existing = await loadTenantRulesConfig(tenantId, undefined, { allowUnknownVariantKeys: true });
    const built = buildBlueprintRulesConfig(existing, { key: "careers_motivation", rules: MOTIVATION_RULES }, false, now);
    if (built.errors.length > 0) {
      result.warnings.push(`Rules not written: ${built.errors.slice(0, 3).join("; ")}`);
    } else if (built.rulesCreated > 0) {
      const { error } = await db().from("rules_config")
        .upsert({ key: tenantRulesConfigKey(tenantId), config: built.config, updated_at: built.config.updatedAt });
      if (error) result.warnings.push(`Rules not written: ${error.message}`);
      else { result.rulesAdded = built.rulesCreated; revalidateTag(tenantRulesCacheTag(tenantId), {}); }
    }
  } catch (err) {
    result.warnings.push(`Rules error: ${err instanceof Error ? err.message : String(err)}`);
  }

  revalidateTag(STATAMIC_CACHE_TAG, {});
  for (const p of WERKEN_BIJ_PAGES) revalidatePath(`/${p.slug}`);
  revalidatePath("/werken-bij");
  revalidatePath(`/admin/tenants/${tenantId}/content/blueprints`);

  result.ok = result.pagesWritten.length === WERKEN_BIJ_PAGES.length;
  if (!result.ok && !result.error) result.error = "Not every page was written. See the warnings.";
  return result;
}
