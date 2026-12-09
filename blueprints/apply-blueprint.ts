/**
 * Apply Blueprint — Server Action
 *
 * Idempotent, non-destructive blueprint activation for a tenant.
 *
 * ─── What gets created/updated ───────────────────────────────────────────────
 *
 *   1. Behavioral rules  → upserted into rules_config (key: "homepage_<tid>")
 *   2. Scoring rules     → inserted into behavior_scoring_rules
 *   3. Sequence patterns → inserted into behavior_sequence_patterns
 *   4. Theme preset      → written to tenant_settings (when applyTheme=true)
 *   5. Pages             → for Statamic tenants, real page entries are written to
 *                          the CMS (writeBlueprintPagesToStatamic) so they render
 *                          on the live site: one commit on the tenant's CMS repo,
 *                          or the CMS write route for a tenant without its own
 *                          repo. For other tenants they are scaffolded
 *                          into the platform page-store (getPagesByTenant/savePage).
 *                          Non-destructive by slug (unless force).
 *
 * ─── Safety model ────────────────────────────────────────────────────────────
 *
 *   By default (force=false):
 *     • Scoring rules with an existing `key` for this tenant are skipped.
 *     • Sequence patterns with an existing `slug` for this tenant are skipped.
 *     • Behavioral rules are REPLACED (rules_config is a single JSON blob).
 *
 *   With force=true:
 *     • Everything is overwritten.
 *
 * ─── Idempotency ─────────────────────────────────────────────────────────────
 *
 *   Applying the same blueprint twice is safe.  Existing customizations are
 *   preserved by default.  The operation is additive, not destructive.
 *
 * ─── Server-only ─────────────────────────────────────────────────────────────
 *
 *   Uses service-role DB client.  Do NOT import in Client Components.
 */

"use server";

import { getDb }                                 from "@/data/db";
import type { Database }                         from "@/data/database.types";
import { loadTenantRulesConfig, tenantRulesConfigKey, tenantRulesCacheTag } from "@/decision/rules/load-tenant-rules";
import { buildBlueprintRulesConfig }             from "./build-rules-config";
import { requireTenantAction }                   from "@/lib/admin-auth/action-guard";
import { savePage, getPagesByTenant }            from "@/page-store";
import type { EditablePage, EditableContentBlock } from "@/page-store";
import { REGISTERED_CONTENT_BLOCK_TYPES }        from "@/page-config";
import type { ContentBlockKey }                  from "@/tenant/types";
import { getTenantById, saveTenant }             from "@/tenant/server";
import { findBlueprintByKey }                    from "./blueprint-registry";
import { listAdaptiveBlocks, upsertAdaptiveBlock } from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { contextTypeOfKey }                      from "@/lib/adaptive-blocks/context-types";
import { isUntouchedScaffold }                   from "@/lib/adaptive-blocks/scaffold";
import { ensureContextTypes }                    from "@/lib/adaptive-blocks/ensure-context-types";
import { createAudienceSegment, listAudienceSegments } from "@/audience-segments/repository";
import { createInterestProfile, listAllInterestProfilesForTenant } from "@/interest-profiles/repository";
import { writeBlueprintPagesToStatamic }         from "./write-cms-pages";
import type {
  Blueprint,
  ApplyBlueprintOptions,
  ApplyBlueprintResult,
  BlueprintScoringRule,
  BlueprintSequencePattern,
} from "./blueprint-types";
import { revalidatePath, revalidateTag } from "next/cache";

// ── DB type cast helpers (mirrors pattern used in behavior/actions.ts) ────────

/* eslint-disable @typescript-eslint/no-explicit-any */
function dbAny(): any { return getDb() as any; }
function asRows<T>(res: any): { data: T[] | null; error: any } { return res as any; }
function asVoid(res: any): { error: any } { return res as any; }

// ── Main apply function ───────────────────────────────────────────────────────

export async function applyBlueprint(
  options: ApplyBlueprintOptions,
): Promise<ApplyBlueprintResult> {
  // A server action is a public endpoint: without this anyone could overwrite a
  // tenant's rules, scoring, pages and theme.
  await requireTenantAction(options?.tenantId);

  const { tenantId, blueprintKey, force = false, applyTheme = true, skipPages = false } = options;

  // The blueprint is looked up here, by key. The page used to send a summary
  // of it (rules without condition or plan), so every activation failed
  // validation; and a client must not be able to send a blueprint of its own.
  const blueprint = findBlueprintByKey(blueprintKey);
  if (!blueprint) {
    return {
      ok: false, error: `Unknown blueprint "${blueprintKey}".`,
      pagesCreated: 0, rulesCreated: 0, rulesSkipped: 0, scoringRulesCreated: 0, sequencesCreated: 0, themeApplied: false,
    };
  }

  let rulesCreated        = 0;
  let rulesSkipped        = 0;
  let scoringRulesCreated = 0;
  let sequencesCreated    = 0;
  let pagesCreated        = 0;
  let adaptiveBlocksCreated = 0;
  let segmentsCreated       = 0;
  let interestsCreated      = 0;
  let themeApplied        = false;

  const db = dbAny();

  // ── Step 1: Upsert behavioral rules ──────────────────────────────────────

  try {
    // Load what the tenant has now. The lenient read, like the engine's own:
    // a strict read returns null for a tenant whose rules use CMS variant
    // keys, and null here meant "no rules yet", so every existing rule was
    // replaced even without force.
    const existing = await loadTenantRulesConfig(tenantId, undefined, { allowUnknownVariantKeys: true });

    const built = buildBlueprintRulesConfig(existing, blueprint, force, new Date().toISOString());
    if (built.errors.length > 0) {
      return {
        ok:                  false,
        error:               `The blueprint's rules are not valid, nothing was written: ${built.errors.slice(0, 3).join("; ")}`,
        pagesCreated:        0,
        rulesCreated:        0,
        rulesSkipped:        0,
        scoringRulesCreated: 0,
        sequencesCreated:    0,
        themeApplied:        false,
      };
    }
    rulesCreated = built.rulesCreated;
    rulesSkipped = built.rulesSkipped;

    // The object itself, not JSON.stringify of it: the column is jsonb, and a
    // string in it is read back as a string, which the engine rejects.
    const upsertRes = asVoid(
      await db
        .from("rules_config")
        .upsert({ key: tenantRulesConfigKey(tenantId), config: built.config, updated_at: built.config.updatedAt }),
    );

    if (upsertRes.error) {
      return {
        ok:                  false,
        error:               `Failed to write rules: ${upsertRes.error.message}`,
        pagesCreated:        0,
        rulesCreated:        0,
        rulesSkipped:        0,
        scoringRulesCreated: 0,
        sequencesCreated:    0,
        themeApplied:        false,
      };
    }

    // The engine caches the config per tenant; without this the new rules only
    // took effect after the cache expired.
    revalidateTag(tenantRulesCacheTag(tenantId), {});
  } catch (err) {
    return {
      ok:                  false,
      error:               `Rules error: ${err instanceof Error ? err.message : String(err)}`,
      pagesCreated:        0,
      rulesCreated:        0,
      rulesSkipped:        0,
      scoringRulesCreated: 0,
      sequencesCreated:    0,
      themeApplied:        false,
    };
  }

  // ── Step 2: Insert scoring rules (skip existing by key unless force) ──────

  try {
    if (!force) {
      // Load existing scoring rule keys for this tenant.
      const existingRes = asRows<{ key: string }>(
        await db
          .from("behavior_scoring_rules")
          .select("key")
          .eq("tenant_id", tenantId),
      );
      const existingKeys = new Set(
        (existingRes.data ?? []).map((r) => r.key).filter(Boolean),
      );

      const toInsert = blueprint.scoringRules.filter(
        (r) => !existingKeys.has(r.key),
      );

      if (toInsert.length > 0) {
        const rows = toInsert.map((r) => buildScoringRuleRow(tenantId, r));
        const insertRes = asVoid(await db.from("behavior_scoring_rules").insert(rows));
        if (insertRes.error) {
          // Log but don't fail the whole operation.
          console.warn("[apply-blueprint] scoring rules insert partial error:", insertRes.error.message);
        } else {
          scoringRulesCreated = rows.length;
        }
      }
    } else {
      // Force: delete existing, re-insert all.
      await db.from("behavior_scoring_rules").delete().eq("tenant_id", tenantId);
      const rows = blueprint.scoringRules.map((r) => buildScoringRuleRow(tenantId, r));
      const insertRes = asVoid(await db.from("behavior_scoring_rules").insert(rows));
      if (!insertRes.error) scoringRulesCreated = rows.length;
    }
  } catch (err) {
    // Non-fatal — log and continue.
    console.warn("[apply-blueprint] scoring rules error:", err);
  }

  // ── Step 3: Insert sequence patterns (skip existing by slug unless force) ──

  try {
    if (!force) {
      const existingRes = asRows<{ slug: string }>(
        await db
          .from("behavior_sequence_patterns")
          .select("slug")
          .eq("tenant_id", tenantId),
      );
      const existingSlugs = new Set((existingRes.data ?? []).map((r) => r.slug));

      const toInsert = blueprint.sequencePatterns.filter(
        (p) => !existingSlugs.has(p.slug),
      );

      if (toInsert.length > 0) {
        const rows = toInsert.map((p) => buildSequenceRow(tenantId, p));
        const insertRes = asVoid(await db.from("behavior_sequence_patterns").insert(rows));
        if (insertRes.error) console.warn("[apply-blueprint] sequences insert error:", insertRes.error.message);
        else sequencesCreated = rows.length;
      }
    } else {
      await db.from("behavior_sequence_patterns").delete().eq("tenant_id", tenantId);
      const rows = blueprint.sequencePatterns.map((p) => buildSequenceRow(tenantId, p));
      const insertRes = asVoid(await db.from("behavior_sequence_patterns").insert(rows));
      if (insertRes.error) console.warn("[apply-blueprint] sequences insert error:", insertRes.error.message);
      else sequencesCreated = rows.length;
    }
  } catch (err) {
    console.warn("[apply-blueprint] sequences error:", err);
  }

  // ── Step 4: Apply theme preset ────────────────────────────────────────────

  if (applyTheme && blueprint.recommendedThemePreset) {
    try {
      // Through the tenant store, so the settings are validated and the
      // tenant cache follows (a direct table write did neither).
      const current = await getTenantById(tenantId);
      if (current) {
        const saved = await saveTenant({
          ...current,
          design: { ...current.design, theme: blueprint.recommendedThemePreset as typeof current.design.theme },
        });
        themeApplied = saved.ok;
      }
    } catch (err) {
      console.warn("[apply-blueprint] theme error:", err);
    }
  }

  // ── Step 5: Scaffold pages into the platform page-store ──────────────────────
  //
  // Non-destructive by slug: a page whose slug already exists is kept as-is
  // (unless force=true, which overwrites it in place, preserving its id). Blocks
  // are filtered to live registered types; the block content itself is left empty
  // for the operator to fill in via the page editor. Homepage ("/") is stored
  // with the empty slug, matching the store's homepage convention.
  //
  // For Platform-CMS tenants these pages render live. For external-CMS tenants
  // (Statamic/Sanity/Storyblok) they are real, editable page records in the
  // platform, but the public site continues to render from that external CMS.
  try {
    const tenant = skipPages ? null : await getTenantById(tenantId);

    if (skipPages) {
      // Initialize site wrote the pages; the blueprint adds personalisation only.
    } else if (tenant && tenant.cms?.provider === "statamic") {
      // External Statamic CMS: write real page entries so they render on the
      // live site. Non-destructive: a page file already in the repo (or, without
      // an own repo, a page in the CMS) is kept unless force.
      const res = await writeBlueprintPagesToStatamic(tenant, blueprint, force);
      pagesCreated = res.created;
      if (res.warnings.length > 0) {
        console.warn("[apply-blueprint] Statamic page warnings:", res.warnings);
      }
    } else {
      // Platform-CMS (or unknown provider): scaffold into the platform page-store.
      const existingPages = await getPagesByTenant(tenantId);
      const bySlug = new Map(existingPages.map((p) => [p.slug, p]));
      const allowedBlocks = new Set<string>(REGISTERED_CONTENT_BLOCK_TYPES);
      const now = new Date().toISOString();

      for (const bp of blueprint.pages) {
        if (bp.slug.includes("[")) continue;              // skip dynamic route templates
        const slug = bp.slug.replace(/^\//, "").trim();   // "/" → "" (homepage)
        const existing = bySlug.get(slug);
        if (existing && !force) continue;                 // preserve customised page

        const contentBlocks: EditableContentBlock[] = bp.blocks
          .filter((b) => allowedBlocks.has(b.type))
          .map((b) => ({
            id:        crypto.randomUUID(),
            blockType: b.type as ContentBlockKey,
            variant:   "default",
            data:      {},
          }));

        const page: EditablePage = {
          id:           existing?.id ?? crypto.randomUUID(),
          tenantId,
          slug,
          title:        bp.title,
          templateKey:  "marketing-page",
          contextSlots: existing?.contextSlots ?? [],
          contentBlocks,
          seo:          existing?.seo ?? {},
          createdAt:    existing?.createdAt ?? now,
          updatedAt:    now,
        };
        await savePage(page);
        pagesCreated++;
      }
    }
  } catch (err) {
    console.warn("[apply-blueprint] pages error:", err);
  }

  // ── Step 5b: Sector starter: adaptive blocks, segments, interests ──────────
  //
  // A starter such as Koel- en klimaattechniek brings the blocks its rules
  // show, plus segments and interests for the same audiences. Non-destructive:
  // an existing block, segment or interest key is kept unless force. The one
  // exception is a hero the sitemap put down as a placeholder and nobody edited.
  try {
    const extra = await applyStarterExtras(tenantId, blueprint, force);
    adaptiveBlocksCreated = extra.blocks;
    segmentsCreated       = extra.segments;
    interestsCreated      = extra.interests;
  } catch (err) {
    console.warn("[apply-blueprint] starter extras error:", err);
  }

  // ── Step 6: Revalidate admin pages ────────────────────────────────────────

  revalidatePath(`/admin/tenants/${tenantId}/content/blueprints`);
  revalidatePath(`/admin/tenants/${tenantId}/behavior`);
  revalidatePath(`/admin/tenants/${tenantId}/rules`);
  revalidatePath(`/admin/tenants/${tenantId}/content/pages`);
  revalidatePath(`/admin/tenants/${tenantId}/content`);

  return {
    ok:                  true,
    pagesCreated,
    rulesCreated,
    rulesSkipped,
    scoringRulesCreated,
    sequencesCreated,
    themeApplied,
    adaptiveBlocksCreated,
    segmentsCreated,
    interestsCreated,
  };
}

// ── Sector starter extras ─────────────────────────────────────────────────────

/** Put the tenant's CMS host where a starter's block says {{cms}}. */
function fillCmsHost<T>(value: T, cmsBase: string): T {
  return JSON.parse(JSON.stringify(value).split("{{cms}}").join(cmsBase)) as T;
}

async function applyStarterExtras(
  tenantId:  string,
  blueprint: Blueprint,
  force:     boolean,
): Promise<{ blocks: number; segments: number; interests: number }> {
  const out = { blocks: 0, segments: 0, interests: 0 };
  if (!blueprint.adaptiveBlocks?.length && !blueprint.segments?.length && !blueprint.interests?.length) return out;

  const tenant  = await getTenantById(tenantId);
  const cmsBase = (tenant?.cms?.statamicBaseUrl ?? "").trim().replace(/\/+$/, "");

  if (blueprint.adaptiveBlocks?.length) {
    const have = new Map((await listAdaptiveBlocks(tenantId, false)).map((b) => [b.key, b]));
    // A hero the sitemap put down as a placeholder, unedited since, gives way to
    // the starter's real one (lib/adaptive-blocks/scaffold.ts).
    const scaffolds: Record<string, string> = { ...(tenant?.sitemapHeroScaffolds ?? {}) };
    let replacedScaffold = false;
    for (const block of blueprint.adaptiveBlocks) {
      const current = have.get(block.key);
      if (current && !force && !isUntouchedScaffold(current, scaffolds[block.key])) continue;
      const res = await upsertAdaptiveBlock({ ...fillCmsHost(block, cmsBase), tenantId });
      if (res.ok) {
        out.blocks++;
        if (block.key in scaffolds) { delete scaffolds[block.key]; replacedScaffold = true; }
      }
    }
    if (replacedScaffold) {
      const fresh = await getTenantById(tenantId);
      if (fresh) await saveTenant({ ...fresh, sitemapHeroScaffolds: scaffolds });
    }
    // The block types must be switched on, or the features, quotes and
    // notifications never render (frissel-test: "feature" was off).
    const types = await ensureContextTypes(tenantId, blueprint.adaptiveBlocks.map((b) => contextTypeOfKey(b.key)));
    if (types.notInPackage.length) console.warn(`[apply-blueprint] ${tenantId}: package lacks context types ${types.notInPackage.join(", ")}`);
  }

  if (blueprint.segments?.length) {
    const existing = await listAudienceSegments(tenantId);
    const have = new Set(existing.ok ? existing.data.map((s) => s.key) : []);
    for (const s of blueprint.segments) {
      if (have.has(s.key)) continue;
      const res = await createAudienceSegment({
        tenantId, key: s.key, label: s.label, description: s.description ?? null,
        criteria: s.criteria as never, isActive: true,
      });
      if (res.ok) out.segments++;
    }
  }

  if (blueprint.interests?.length) {
    const existing = await listAllInterestProfilesForTenant(tenantId);
    const have = new Set(existing.ok ? existing.data.filter((p) => p.tenantId === tenantId).map((p) => p.key) : []);
    for (const i of blueprint.interests) {
      if (have.has(i.key)) continue;
      const res = await createInterestProfile({
        tenant_id: tenantId, key: i.key, name: i.name, description: i.description ?? null, tags: i.tags, is_active: true,
      });
      if (res.ok) out.interests++;
    }
  }

  revalidatePath(`/admin/tenants/${tenantId}/personalization/blocks`);
  revalidatePath(`/admin/tenants/${tenantId}/audience/segments`);
  revalidatePath(`/admin/tenants/${tenantId}/audience/interests`);
  return out;
}

// ── Row builders ──────────────────────────────────────────────────────────────

function buildScoringRuleRow(
  tenantId: string,
  r: BlueprintScoringRule,
): Record<string, unknown> {
  return {
    tenant_id:     tenantId,
    key:           r.key,
    label:         r.label,
    description:   r.description ?? null,
    event_type:    r.event_type,
    event_value:   r.event_value ?? null,
    page_category: r.page_category ?? null,
    score:         r.score,
    decay_profile: r.decay_profile,
    is_active:     true,
    priority:      r.priority,
  };
}

/** Typed by the generated table, so a NOT NULL column it lacks fails the build. */
type SequenceInsert = Database["public"]["Tables"]["behavior_sequence_patterns"]["Insert"];

function buildSequenceRow(
  tenantId: string,
  p: BlueprintSequencePattern,
): SequenceInsert {
  return {
    tenant_id:        tenantId,
    // `key` and `name` are NOT NULL (migration 034, mirrors of slug and
    // label); without them every insert failed with a 400 and no blueprint
    // ever added its sequences (seen 9 Dec 2026).
    key:              p.slug,
    name:             p.label,
    slug:             p.slug,
    label:            p.label,
    // jsonb: the array itself. A stringified array is stored as a JSON string,
    // and detect-sequences reads pattern.sequence as the steps.
    sequence:         p.sequence as unknown as SequenceInsert["sequence"],
    max_gap_minutes:  p.max_gap_minutes,
    score:            p.score,
  };
}
