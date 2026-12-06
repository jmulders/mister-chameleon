/**
 * A tenant's adaptive blocks and rules as one JSON bundle, checked before import.
 *
 * Setting up a tenant meant handing hand-written SQL to the owner to run on
 * production (Frissel demo, 6 Dec 2026: 25 blocks and 10 rules). The bundle
 * goes through the admin instead (personalization/blocks), and this module is
 * the check in front of it. Pure: no I/O, so the admin can show the result of a
 * check without writing anything.
 *
 * Shape:
 *   {
 *     "blocks": [{ "key", "label"?, "isActive"?, "defaultVariant", "adaptiveVariants"? }],
 *     "rules":  { StoredRulesConfig }
 *   }
 * Either part may be left out. A block's variants are
 * { "variantKey", "label"?, "content" }, as adaptive_blocks stores them.
 */

import { validateStoredConfig, type StoredRulesConfig } from "@/decision/rules/stored-rule";
import type { AdaptiveVariantContent, AdaptiveVariantEntry } from "@/cms/types";

export interface ImportBlock {
  key:              string;
  label?:           string;
  isActive:         boolean;
  defaultVariant:   AdaptiveVariantContent;
  adaptiveVariants: AdaptiveVariantEntry[];
}

export interface ImportBundle {
  blocks: ImportBlock[];
  rules:  StoredRulesConfig | null;
}

export type ParseImportResult =
  | { ok: true;  bundle: ImportBundle; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] };

const KEY = /^[a-z][a-z0-9_]*$/;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Plan keys that name a block or a variant the tenant needs for the plan to show. */
const PLAN_SLOT_KEYS = ["heroKey", "proofKey", "ctaKey", "featureKey", "conversionKey", "notificationKey", "highlightKey"] as const;

/** Keys every tenant has from the platform catalogue, never worth a warning. */
const ALWAYS_PRESENT = new Set(["hero_default", "proof_default", "cta_default"]);

export function parseImportBundle(json: string): ParseImportResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (err) {
    return { ok: false, errors: [`Not valid JSON: ${err instanceof Error ? err.message : String(err)}`], warnings };
  }
  if (!isObject(raw)) return { ok: false, errors: ["The bundle must be a JSON object with \"blocks\" and/or \"rules\"."], warnings };
  if (raw.blocks === undefined && raw.rules === undefined) {
    return { ok: false, errors: ["The bundle has neither \"blocks\" nor \"rules\"."], warnings };
  }

  // ── Blocks ────────────────────────────────────────────────────────────────
  const blocks: ImportBlock[] = [];
  if (raw.blocks !== undefined) {
    if (!Array.isArray(raw.blocks)) {
      errors.push("\"blocks\" must be a list.");
    } else {
      const seen = new Set<string>();
      raw.blocks.forEach((b: unknown, i: number) => {
        const where = `blocks[${i}]`;
        if (!isObject(b)) { errors.push(`${where}: must be an object.`); return; }
        const key = b.key;
        if (typeof key !== "string" || !KEY.test(key)) {
          errors.push(`${where}: "key" must be lower case letters, digits and underscores, starting with a letter.`);
          return;
        }
        if (seen.has(key)) { errors.push(`${where}: block "${key}" appears twice.`); return; }
        seen.add(key);
        if (!isObject(b.defaultVariant)) { errors.push(`${key}: "defaultVariant" must be an object.`); return; }
        if (b.label !== undefined && typeof b.label !== "string") errors.push(`${key}: "label" must be text.`);
        if (b.isActive !== undefined && typeof b.isActive !== "boolean") errors.push(`${key}: "isActive" must be true or false.`);

        const variants: AdaptiveVariantEntry[] = [];
        const variantKeys = new Set<string>();
        const rawVariants = b.adaptiveVariants ?? [];
        if (!Array.isArray(rawVariants)) {
          errors.push(`${key}: "adaptiveVariants" must be a list.`);
        } else {
          rawVariants.forEach((v: unknown, j: number) => {
            const vWhere = `${key}.adaptiveVariants[${j}]`;
            if (!isObject(v)) { errors.push(`${vWhere}: must be an object.`); return; }
            if (typeof v.variantKey !== "string" || !KEY.test(v.variantKey)) {
              errors.push(`${vWhere}: "variantKey" must be lower case letters, digits and underscores.`);
              return;
            }
            if (variantKeys.has(v.variantKey)) { errors.push(`${vWhere}: variant "${v.variantKey}" appears twice.`); return; }
            variantKeys.add(v.variantKey);
            if (!isObject(v.content)) { errors.push(`${vWhere}: "content" must be an object.`); return; }
            variants.push({
              variantKey: v.variantKey,
              ...(typeof v.label === "string" ? { label: v.label } : {}),
              content:    v.content as unknown as AdaptiveVariantContent,
            });
          });
        }

        blocks.push({
          key,
          ...(typeof b.label === "string" ? { label: b.label } : {}),
          isActive:         b.isActive !== false,
          defaultVariant:   b.defaultVariant as unknown as AdaptiveVariantContent,
          adaptiveVariants: variants,
        });
      });
    }
  }

  // ── Rules ─────────────────────────────────────────────────────────────────
  let rules: StoredRulesConfig | null = null;
  if (raw.rules !== undefined) {
    // Plan keys may be variant keys of the tenant's own blocks, which the
    // platform allow-list does not know; their presence is checked below.
    const ruleErrors = validateStoredConfig(raw.rules, {}, { allowUnknownVariantKeys: true });
    for (const e of ruleErrors) errors.push(`rules${e.ruleId ? ` [${e.ruleId}]` : ""} ${e.field}: ${e.message}`);
    if (ruleErrors.length === 0) rules = raw.rules as StoredRulesConfig;
  }

  // ── Does every plan key have something to show? ───────────────────────────
  if (rules) {
    const known = new Set<string>(ALWAYS_PRESENT);
    for (const b of blocks) {
      known.add(b.key);
      for (const v of b.adaptiveVariants) known.add(v.variantKey);
    }
    const plans = [
      { id: "defaultPlan", plan: rules.defaultPlan as unknown as Record<string, unknown> },
      ...rules.rules.map((r) => ({ id: r.id, plan: r.plan as unknown as Record<string, unknown> })),
    ];
    for (const { id, plan } of plans) {
      for (const slot of PLAN_SLOT_KEYS) {
        const value = plan?.[slot];
        if (typeof value === "string" && value !== "" && !known.has(value)) {
          warnings.push(`[${id}] ${slot} "${value}" is no block or variant in this bundle. Unless the tenant already has it, the page shows its default for this audience.`);
        }
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors, warnings };
  return { ok: true, bundle: { blocks, rules }, warnings };
}
