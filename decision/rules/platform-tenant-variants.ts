/**
 * Variants a tenant authored in its own Platform CMS store
 * (Content > Platform CMS Variants, table platform_cms_content), turned into
 * rule-editor catalogue rows.
 *
 * Before this the rule editor only offered the built-in platform keys and
 * Sanity documents, so a variant created under Content (e.g. `hero_linkedin`)
 * could not be picked in a rule and a hand-typed key failed validation.
 */

import "server-only";

import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { listAdaptiveBlocks } from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { isPageOwnedSlotKey } from "@/lib/page-hero-key";

/** The slot types the rule plan can point at by key. */
export const PLATFORM_VARIANT_SLOTS = ["hero", "proof", "cta"] as const;
export type PlatformVariantSlot = (typeof PLATFORM_VARIANT_SLOTS)[number];

/** Same shape as the Sanity rows, so both go through one merge. */
export interface TenantVariantRow {
  key:      string;
  label:    string;
  /** The tenant's own row, or null for a platform block the tenant inherits (catalogue source "cms-shared"). */
  tenantId: string | null;
}

export type TenantVariantRows = Record<PlatformVariantSlot, TenantVariantRow[]>;

interface ContentRow {
  variant_type: string;
  variant_key:  string;
  content:      Record<string, unknown> | null;
}

const LABEL_MAX = 60;

/** A short, readable label: the variant's own title or headline, else the key. */
export function labelForVariant(key: string, content: Record<string, unknown> | null): string {
  const raw = [content?.title, content?.headline, content?.label]
    .find((v): v is string => typeof v === "string" && v.trim() !== "");
  if (!raw) return key;
  const text = raw.replace(/\s+/g, " ").trim();
  return text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text;
}

/** Group platform_cms_content rows by slot; unknown slot types are ignored. */
export function groupTenantVariantRows(rows: ContentRow[], tenantId: string): TenantVariantRows {
  const out: TenantVariantRows = { hero: [], proof: [], cta: [] };
  for (const row of rows) {
    const slot = row.variant_type as PlatformVariantSlot;
    if (!PLATFORM_VARIANT_SLOTS.includes(slot) || !row.variant_key) continue;
    out[slot].push({ key: row.variant_key, label: labelForVariant(row.variant_key, row.content), tenantId });
  }
  for (const slot of PLATFORM_VARIANT_SLOTS) out[slot].sort((a, b) => a.key.localeCompare(b.key));
  return out;
}

/**
 * The tenant's own adaptive blocks (adaptive_blocks) whose key names a hero,
 * proof or CTA variant. Rules on statamic point at such keys
 * (hero_company_recognised, hero_plaats_veenendaal, hero_after_hours); without
 * them in the catalogue the editor rejected the whole saved config and showed
 * the seed instead.
 *
 * Two more kinds of key count, for the same reason (owner, 4 Dec 2026: the
 * editor showed the seed again because werken-bij rules point at them):
 *
 *   - an audience key that exists only inside page sections. A page's own
 *     block files its variants under the hero key a rule picks for an audience
 *     (lib/page-hero-key.ts), and that key need not be a block of its own:
 *     `hero_werkenbij_dichtbij` is only a variant of the werken-bij heroes.
 *   - the platform's adaptive blocks (`hero_careers_motivation_*`), which every
 *     tenant inherits; pass them in with the tenant's own.
 */
export function groupAdaptiveBlockRows(
  blocks:   { key: string; tenantId?: string | null; isActive?: boolean; defaultVariant?: unknown; adaptiveVariants?: readonly { variantKey?: string; label?: string }[] }[],
  tenantId: string,
): TenantVariantRows {
  const out: TenantVariantRows = { hero: [], proof: [], cta: [] };
  const seen: Record<PlatformVariantSlot, Set<string>> = { hero: new Set(), proof: new Set(), cta: new Set() };
  const add = (slot: PlatformVariantSlot, key: string, label: string, owner: string | null) => {
    if (seen[slot].has(key)) return;
    seen[slot].add(key);
    out[slot].push({ key, label, tenantId: owner });
  };
  // A platform block (no tenant) is inherited, not the tenant's own: it is
  // allowed in a rule, but not flagged as an unused variant of this tenant.
  const ownerOf = (b: { tenantId?: string | null }) => (b.tenantId === undefined || b.tenantId === tenantId ? tenantId : null);
  // The tenant's own blocks first, so a tenant row wins over the platform row of the same key.
  const ordered = [...blocks].sort((a, b) => Number(ownerOf(b) !== null) - Number(ownerOf(a) !== null));
  for (const b of ordered) {
    if (b.isActive === false || typeof b.key !== "string") continue;
    const slot = b.key.split("_")[0] as PlatformVariantSlot;
    if (!PLATFORM_VARIANT_SLOTS.includes(slot)) continue;
    const content = (b.defaultVariant && typeof b.defaultVariant === "object") ? b.defaultVariant as Record<string, unknown> : null;
    add(slot, b.key, labelForVariant(b.key, content), ownerOf(b));
  }
  // Audience keys from the variants of page sections, in any slot.
  for (const b of ordered) {
    if (b.isActive === false || typeof b.key !== "string") continue;
    const blockSlot = b.key.split("_")[0];
    if (!isPageOwnedSlotKey(blockSlot, b.key)) continue;
    for (const v of b.adaptiveVariants ?? []) {
      const key = v?.variantKey;
      if (typeof key !== "string" || !key) continue;
      const slot = key.split("_")[0] as PlatformVariantSlot;
      if (!PLATFORM_VARIANT_SLOTS.includes(slot)) continue;
      add(slot, key, v.label?.trim() || key, ownerOf(b));
    }
  }
  for (const slot of PLATFORM_VARIANT_SLOTS) out[slot].sort((a, b) => a.key.localeCompare(b.key));
  return out;
}

/** Both sources of the tenant's own variants; the first source wins on a duplicate key. */
export function mergeTenantVariantRows(...sources: TenantVariantRows[]): TenantVariantRows {
  const out: TenantVariantRows = { hero: [], proof: [], cta: [] };
  for (const slot of PLATFORM_VARIANT_SLOTS) {
    const seen = new Set<string>();
    for (const src of sources) {
      for (const row of src[slot]) {
        if (seen.has(row.key)) continue;
        seen.add(row.key);
        out[slot].push(row);
      }
    }
  }
  return out;
}

/** Platform CMS variants plus adaptive blocks. Never throws. */
export async function fetchTenantOwnVariants(tenantId: string | null): Promise<TenantVariantRows> {
  if (!tenantId) return { hero: [], proof: [], cta: [] };
  const [pcc, blocks] = await Promise.all([
    fetchPlatformTenantVariants(tenantId),
    // With the platform's blocks: the tenant inherits them, and its rules may name them.
    listAdaptiveBlocks(tenantId, true).catch(() => []),
  ]);
  return mergeTenantVariantRows(pcc, groupAdaptiveBlockRows(blocks, tenantId));
}

/** Never throws: on any failure the editor keeps the platform + Sanity entries. */
export async function fetchPlatformTenantVariants(tenantId: string | null): Promise<TenantVariantRows> {
  const empty: TenantVariantRows = { hero: [], proof: [], cta: [] };
  if (!tenantId) return empty;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (getDb() as any)
      .from("platform_cms_content")
      .select("variant_type, variant_key, content")
      .eq("tenant_id", tenantId)
      .in("variant_type", [...PLATFORM_VARIANT_SLOTS]);
    if (error || !Array.isArray(data)) return empty;
    return groupTenantVariantRows(data as ContentRow[], tenantId);
  } catch (err) {
    logger.warn("[fetchVariantCatalogue] platform tenant variants failed; omitted.", { tenantId, error: String(err) });
    return empty;
  }
}
