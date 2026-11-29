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

/** The slot types the rule plan can point at by key. */
export const PLATFORM_VARIANT_SLOTS = ["hero", "proof", "cta"] as const;
export type PlatformVariantSlot = (typeof PLATFORM_VARIANT_SLOTS)[number];

/** Same shape as the Sanity rows, so both go through one merge. */
export interface TenantVariantRow {
  key:      string;
  label:    string;
  tenantId: string;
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
