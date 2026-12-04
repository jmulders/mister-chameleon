/**
 * How the admin "Adaptive blocks" list sorts and annotates a slot's blocks.
 *
 * A slot holds two kinds of block that used to sit in one long list:
 *
 *   - page sections: a block that belongs to one page (`hero_page_functies`,
 *     `cta_page_kennisbank`). The page keeps it whatever the rules decide; its
 *     variants are filed under the hero key a rule picks for an audience, so
 *     "Rol Bureau" inside a page block is the variant for `hero_role_bureau`.
 *   - blocks a rule picks: `hero_role_bureau`, `cta_demo`, a platform key.
 *
 * And it tells, per block, how often the last 30 days put it in front of a
 * visitor, from the daily rule-fire counters: the sum of the fires of the
 * rules that pick it. A page section's variants are counted per audience: a
 * variant is in use when a rule that picks its audience fired. The default
 * plan is not counted (it is what a visitor gets when no rule fires), so a
 * block in the default plan is never reported as unused.
 *
 * Pure: no I/O.
 */

import { isPageOwnedSlotKey } from "@/lib/page-hero-key";
import type { RuleUsageRef } from "./rules-usage";

export type BlockGroup = "page" | "rules";

export function blockGroup(slotId: string, key: string): BlockGroup {
  return isPageOwnedSlotKey(slotId, key) ? "page" : "rules";
}

/**
 * A readable name for a block: its label when it has one, else for a page
 * section the page's name from its key (`hero_page_hoe_het_werkt` gives
 * "Hoe het werkt"). Null for a rule-picked block without a label: its key is
 * then the clearest name there is.
 */
export function blockDisplayName(slotId: string, key: string, label?: string | null): string | null {
  const trimmed = label?.trim();
  if (trimmed) return trimmed;
  if (blockGroup(slotId, key) !== "page") return null;
  const rest = key.slice(`${slotId}_page_`.length).replace(/_+/g, " ").trim();
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : null;
}

export interface BlockReach {
  /** Fires of the rules that pick this block (or one of its variants) in the window. */
  picked:          number;
  /** The default plan uses it, so visitors no rule matched get it. */
  inDefaultPlan:   boolean;
  /** Page sections only: variants whose audience a fired rule picked, of all variants. */
  variantsInUse?:  number;
  variantsTotal?:  number;
  /** Nothing in the window put this block in front of anyone. */
  quiet:           boolean;
}

/**
 * @param group        the block's group
 * @param rules        the rules that reference the block or one of its variants (deduped)
 * @param variantKeys  the block's adaptive variant keys (page sections)
 * @param ruleUsage    variant key → rules that reference it (the whole config)
 * @param fires        rule id → fires in the window
 */
export function blockReach(
  group:       BlockGroup,
  rules:       readonly RuleUsageRef[],
  variantKeys: readonly string[],
  ruleUsage:   Readonly<Record<string, readonly RuleUsageRef[]>>,
  fires:       Readonly<Record<string, number>>,
): BlockReach {
  const inDefaultPlan = rules.some((r) => r.isDefault);
  const picked = rules.reduce((sum, r) => sum + (r.isDefault ? 0 : fires[r.ruleId] ?? 0), 0);

  if (group === "page") {
    // A page section is on its page for everyone; what can go unused is a
    // variant, when no rule that picks its audience fired.
    const keys = [...new Set(variantKeys.filter(Boolean))];
    const inUse = keys.filter((k) =>
      (ruleUsage[k] ?? []).some((r) => r.isDefault || (fires[r.ruleId] ?? 0) > 0),
    ).length;
    return {
      picked,
      inDefaultPlan,
      variantsInUse: inUse,
      variantsTotal: keys.length,
      quiet:         keys.length > 0 && inUse === 0,
    };
  }

  return { picked, inDefaultPlan, quiet: picked === 0 && !inDefaultPlan };
}
