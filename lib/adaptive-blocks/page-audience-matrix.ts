/**
 * Pages against audiences: which page section has its own text for which
 * audience.
 *
 * A page's own blocks (`hero_page_functies`, `feature_page_functies`,
 * `cta_page_functies`) file their variants under the hero key a rule picks for
 * an audience (`hero_role_bureau`). Reading those blocks one at a time hides
 * the picture; this lays them out as one grid per set of pages that share
 * audiences: a row per page, a column per audience, and in each cell the
 * sections of that page with a variant for that audience.
 *
 * The customer pages and the careers pages speak to different audiences, so
 * they come out as separate grids instead of one wide grid that is mostly
 * empty. Pages whose sections have no variants are listed apart. Each
 * audience carries the rules that pick it, so the grid also answers which
 * rules bring a visitor to a text.
 *
 * Pure: no I/O.
 */

import { isPageOwnedSlotKey } from "@/lib/page-hero-key";
import type { AdaptiveVariantEntry } from "@/cms/types";
import type { RuleUsageRef } from "./rules-usage";

interface MatrixBlock {
  key:               string;
  label?:            string | null;
  adaptiveVariants?: readonly AdaptiveVariantEntry[];
}

/** One page section with a variant for one audience. */
export interface MatrixCell {
  slot:     string;
  blockKey: string;
  variant:  AdaptiveVariantEntry;
}

export interface MatrixPage {
  /** The part of the key after `<slot>_page_`, e.g. "hoe_het_werkt". */
  id:     string;
  name:   string;
  /** The page's own sections, in slot order. */
  blocks: Array<{ slot: string; blockKey: string }>;
}

/** A rule that picks an audience. */
export interface MatrixAudienceRule {
  ruleId:  string;
  label:   string;
  /** Fires in the window. Null when there are no counts. */
  picked:  number | null;
  /** False for a rule that is switched off: it never picks the audience. */
  enabled: boolean;
}

export interface MatrixAudience {
  /** The hero key a rule picks for this audience, e.g. "hero_role_bureau". */
  key:           string;
  label:         string;
  /** Fires in the window of the rules that pick it. Null when there are no counts. */
  picked:        number | null;
  inDefaultPlan: boolean;
  /**
   * The rules that pick this audience: those that are on first, the most
   * picked first, then those that are off. The default plan is not a rule and
   * is told by `inDefaultPlan`.
   */
  rules:         MatrixAudienceRule[];
}

/** A block the home page shows for an audience: the rules that pick it name it in their plan. */
export interface HomeCell {
  slot:     string;
  blockKey: string;
}

export interface MatrixGroup {
  pages:     MatrixPage[];
  /**
   * The home page has no page-owned blocks: the rules that pick an audience
   * name its blocks directly (heroKey, ctaKey, ...). home[audienceKey] lists
   * those blocks, in slot order; an audience without any is absent.
   */
  home:      Record<string, HomeCell[]>;
  audiences: MatrixAudience[];
  /** cells[pageId][audienceKey] → the sections with a variant, in slot order. */
  cells:     Record<string, Record<string, MatrixCell[]>>;
  /** Filled cells of all cells. */
  filled:    number;
}

export interface PageAudienceMatrix {
  groups: MatrixGroup[];
  /** Pages with their own sections but no variant in any of them. */
  bare:   MatrixPage[];
}

/** "hoe_het_werkt" → "Hoe het werkt". */
export function pageNameFromId(id: string): string {
  const words = id.replace(/_+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : id;
}

/** The first word of a label groups audiences: "Rol", "Fase", "Drijfveer". */
function family(label: string): string {
  return label.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
}

export function buildPageAudienceMatrix(
  slotOrder: readonly string[],
  blocks:    readonly MatrixBlock[],
  ruleUsage: Readonly<Record<string, readonly RuleUsageRef[]>>,
  fires:     Readonly<Record<string, number>> | null,
): PageAudienceMatrix {
  const slotRank = new Map(slotOrder.map((s, i) => [s, i]));

  // ── Pages and their sections ───────────────────────────────────────────────
  const pages = new Map<string, MatrixPage>();
  const cells: Record<string, Record<string, MatrixCell[]>> = {};
  const labels = new Map<string, Map<string, number>>(); // audience → label → uses

  for (const block of blocks) {
    const slot = slotOrder.find((s) => isPageOwnedSlotKey(s, block.key));
    if (!slot) continue;
    const id = block.key.slice(`${slot}_page_`.length);
    if (!id) continue;

    const page = pages.get(id) ?? { id, name: pageNameFromId(id), blocks: [] };
    page.blocks.push({ slot, blockKey: block.key });
    pages.set(id, page);

    for (const variant of block.adaptiveVariants ?? []) {
      const aud = variant?.variantKey;
      if (!aud) continue;
      const row = (cells[id] ??= {});
      (row[aud] ??= []).push({ slot, blockKey: block.key, variant });
      const label = variant.label?.trim();
      if (label) {
        const counts = labels.get(aud) ?? new Map<string, number>();
        counts.set(label, (counts.get(label) ?? 0) + 1);
        labels.set(aud, counts);
      }
    }
  }

  const bySlot = (a: { slot: string }, b: { slot: string }) =>
    (slotRank.get(a.slot) ?? 99) - (slotRank.get(b.slot) ?? 99);
  for (const page of pages.values()) page.blocks.sort(bySlot);
  for (const row of Object.values(cells)) for (const list of Object.values(row)) list.sort(bySlot);

  // ── Pages that share an audience belong to one grid (union-find) ───────────
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(x, root);
    return root;
  };
  const withVariants = [...pages.keys()].filter((id) => Object.keys(cells[id] ?? {}).length > 0);
  for (const id of withVariants) parent.set(id, id);
  const firstPageOf = new Map<string, string>();
  for (const id of withVariants) {
    for (const aud of Object.keys(cells[id])) {
      const other = firstPageOf.get(aud);
      if (other === undefined) firstPageOf.set(aud, id);
      else parent.set(find(id), find(other));
    }
  }

  const audienceLabel = (aud: string): string => {
    const counts = labels.get(aud);
    if (!counts) return aud;
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  };
  const audienceReach = (aud: string) => {
    const refs = ruleUsage[aud] ?? [];
    const seen = new Set<string>();
    const rules: MatrixAudienceRule[] = [];
    for (const r of refs) {
      if (r.isDefault || seen.has(r.ruleId)) continue;
      seen.add(r.ruleId);
      rules.push({ ruleId: r.ruleId, label: r.label, picked: fires ? fires[r.ruleId] ?? 0 : null, enabled: r.enabled !== false });
    }
    rules.sort((a, b) =>
      Number(b.enabled) - Number(a.enabled)
      || (b.picked ?? 0) - (a.picked ?? 0)
      || a.label.localeCompare(b.label, "nl"),
    );
    return {
      picked:        fires ? rules.reduce((n, r) => n + (r.picked ?? 0), 0) : null,
      inDefaultPlan: refs.some((r) => r.isDefault),
      rules,
    };
  };

  // ── The home page: the blocks the rules for an audience pick themselves ────
  // Only when the home page has no blocks of its own: a home with page-owned
  // blocks (`hero_page_home`) is already a row like any other page, and a
  // second "Home" row repeated it in every grid (frissel, 9 Dec 2026).
  const homeIsPage = pages.has("home");
  const knownBlocks = new Set(blocks.map((b) => b.key));
  const homeFor = (aud: string): HomeCell[] => {
    if (homeIsPage) return [];
    const picking = new Set((ruleUsage[aud] ?? []).filter((r) => !r.isDefault && r.field === "heroKey").map((r) => r.ruleId));
    if (picking.size === 0) return [];
    const out: HomeCell[] = [];
    const seen = new Set<string>();
    for (const [blockKey, refs] of Object.entries(ruleUsage)) {
      if (!knownBlocks.has(blockKey) || seen.has(blockKey)) continue;
      const ref = refs.find((r) => picking.has(r.ruleId) && r.field.endsWith("Key"));
      const slot = ref?.field.slice(0, -"Key".length);
      if (!slot || !slotRank.has(slot)) continue;
      seen.add(blockKey);
      out.push({ slot, blockKey });
    }
    return out.sort(bySlot);
  };

  const byName = (a: MatrixPage, b: MatrixPage) => a.name.localeCompare(b.name, "nl");
  const members = new Map<string, string[]>();
  for (const id of withVariants) {
    const root = find(id);
    members.set(root, [...(members.get(root) ?? []), id]);
  }

  const groups: MatrixGroup[] = [...members.values()].map((ids) => {
    const groupPages = ids.map((id) => pages.get(id)!).sort(byName);
    const groupCells: Record<string, Record<string, MatrixCell[]>> = {};
    const useCount = new Map<string, number>();
    for (const id of ids) {
      groupCells[id] = cells[id];
      for (const aud of Object.keys(cells[id])) useCount.set(aud, (useCount.get(aud) ?? 0) + 1);
    }

    // Audiences side by side per family (all the "Rol" ones, then all the
    // "Fase" ones), the family used most first, within it the audience used most.
    const audiences = [...useCount.keys()].map((key) => ({ key, label: audienceLabel(key), ...audienceReach(key) }));
    const familyUse = new Map<string, number>();
    for (const a of audiences) familyUse.set(family(a.label), (familyUse.get(family(a.label)) ?? 0) + useCount.get(a.key)!);
    audiences.sort((a, b) =>
      (familyUse.get(family(b.label))! - familyUse.get(family(a.label))!)
      || family(a.label).localeCompare(family(b.label))
      || (useCount.get(b.key)! - useCount.get(a.key)!)
      || a.label.localeCompare(b.label, "nl"),
    );

    const home: Record<string, HomeCell[]> = {};
    for (const a of audiences) {
      const list = homeFor(a.key);
      if (list.length > 0) home[a.key] = list;
    }

    return {
      pages:  groupPages,
      home,
      audiences,
      cells:  groupCells,
      filled: [...useCount.values()].reduce((n, c) => n + c, 0),
    };
  });

  // The biggest grid first.
  groups.sort((a, b) => b.pages.length * b.audiences.length - a.pages.length * a.audiences.length);

  const bare = [...pages.values()].filter((p) => !withVariants.includes(p.id)).sort(byName);
  return { groups, bare };
}

/** A page with its own text for one audience, and in which sections. */
export interface AudiencePage {
  name:  string;
  slots: string[];
}

/** Where one audience has its own text. */
export interface AudienceCoverage {
  /** The audience's readable name, e.g. "Rol Bureau". */
  label: string;
  pages: AudiencePage[];
}

/**
 * Per audience key, the pages that have their own text for it (by page name),
 * with the sections that do. The rules editor shows this under a rule: the
 * hero key a rule picks is the audience, so this is what the rule changes on
 * the pages beyond the blocks it picks itself.
 */
export function pagesPerAudience(matrix: PageAudienceMatrix): Record<string, AudienceCoverage> {
  const out: Record<string, AudienceCoverage> = {};
  for (const group of matrix.groups) {
    for (const a of group.audiences) out[a.key] ??= { label: a.label, pages: [] };
    for (const page of group.pages) {
      for (const [aud, cells] of Object.entries(group.cells[page.id] ?? {})) {
        out[aud].pages.push({ name: page.name, slots: cells.map((c) => c.slot) });
      }
    }
  }
  for (const c of Object.values(out)) c.pages.sort((a, b) => a.name.localeCompare(b.name, "nl"));
  return out;
}
