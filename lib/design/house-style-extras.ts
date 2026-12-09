/**
 * The two parts of a house style a token file cannot express as tokens: the
 * decoration (`brandLayer`, e.g. soft rounded tiles) and the default effect
 * per block type (`blockTypeEffects`, e.g. stats count up).
 *
 * A token file may carry them as top-level keys next to the token groups:
 *
 *   { "meta": {…}, "color": {…}, …,
 *     "brandLayer": "soft-shapes",
 *     "blockTypeEffects": { "stats": [{ "effect": "count-up" }] } }
 *
 * The token validator refuses unknown top-level keys, so they are split off
 * first, then applied after the tokens (applying a look drops a preset's
 * decoration). The Frissel rebuild missed both (frissel-test, 9 Dec 2026).
 * Pure: the block type check comes in, so the tests need no registry.
 */

import { sanitizeEffectConfigs, type BlockEffectConfig } from "@/design-system/effects/effect-ref";

export const BRAND_LAYERS = ["soft-shapes", "mister-chameleon"] as const;
export type BrandLayer = (typeof BRAND_LAYERS)[number];

export interface HouseStyleExtras {
  brandLayer?:       BrandLayer;
  blockTypeEffects?: Record<string, BlockEffectConfig[]>;
}

export function splitHouseStyleExtras(
  obj: Record<string, unknown>,
  isEffectBlockType: (type: string) => boolean,
): { tokens: Record<string, unknown>; extras: HouseStyleExtras; warnings: string[] } {
  const { brandLayer, blockTypeEffects, ...tokens } = obj;
  const extras: HouseStyleExtras = {};
  const warnings: string[] = [];

  if (brandLayer !== undefined) {
    if (typeof brandLayer === "string" && (BRAND_LAYERS as readonly string[]).includes(brandLayer)) extras.brandLayer = brandLayer as BrandLayer;
    else warnings.push(`brandLayer "${String(brandLayer)}" is not known; use ${BRAND_LAYERS.join(" or ")}.`);
  }

  if (blockTypeEffects !== undefined) {
    if (!blockTypeEffects || typeof blockTypeEffects !== "object" || Array.isArray(blockTypeEffects)) {
      warnings.push("blockTypeEffects must be an object of block type → effects.");
    } else {
      const out: Record<string, BlockEffectConfig[]> = {};
      for (const [type, list] of Object.entries(blockTypeEffects as Record<string, unknown>)) {
        if (!isEffectBlockType(type)) { warnings.push(`blockTypeEffects: unknown block type "${type}".`); continue; }
        const clean = sanitizeEffectConfigs(list);
        if (clean.length) out[type] = clean;
        else warnings.push(`blockTypeEffects.${type}: no valid effect.`);
      }
      if (Object.keys(out).length) extras.blockTypeEffects = out;
    }
  }
  return { tokens, extras, warnings };
}
