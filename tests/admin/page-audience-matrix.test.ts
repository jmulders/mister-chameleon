/**
 * The "Pages × audiences" view of the Adaptive blocks page (owner, 4 Dec 2026:
 * step 3 of keeping the 191 variants overseeable).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildPageAudienceMatrix, pageNameFromId, pagesPerAudience } from "../../lib/adaptive-blocks/page-audience-matrix.ts";
import type { RuleUsageRef } from "../../lib/adaptive-blocks/rules-usage.ts";

const SLOTS = ["hero", "proof", "cta", "feature", "conversion", "notification"];
const v = (variantKey: string, label: string) => ({ variantKey, label, content: { title: label, subtitle: "" } });
const ref = (ruleId: string, isDefault = false): RuleUsageRef => ({ ruleId, label: ruleId, field: "heroKey", isDefault });

const blocks = [
  // Customer pages: roles and phases.
  { key: "hero_page_functies",    adaptiveVariants: [v("hero_role_bureau", "Rol Bureau"), v("hero_consideration", "Fase Vergelijkt")] },
  { key: "cta_page_functies",     adaptiveVariants: [v("hero_role_bureau", "Rol Bureau")] },
  { key: "feature_page_functies", adaptiveVariants: [v("hero_role_bureau", "Rol Bureau"), v("hero_role_technisch", "Rol Technisch")] },
  { key: "hero_page_hoe_het_werkt", adaptiveVariants: [v("hero_consideration", "Fase Vergelijkt"), v("hero_role_technisch", "Rol Technisch")] },
  // Careers pages: their own audiences, no overlap with the customer pages.
  { key: "hero_page_werken_bij",  adaptiveVariants: [v("hero_careers_motivation_starter", "Drijfveer Starter")] },
  { key: "hero_page_starters",    adaptiveVariants: [v("hero_careers_motivation_starter", "Drijfveer Starter")] },
  // A page whose section has no variants.
  { key: "hero_page_team",        adaptiveVariants: [] },
  // Not a page section: left out.
  { key: "hero_role_bureau",      adaptiveVariants: [] },
  { key: "hero_page_banner_awareness", adaptiveVariants: [v("hero_role_bureau", "Rol Bureau")] },
];

const usage: Record<string, RuleUsageRef[]> = {
  hero_role_bureau:    [ref("r-bureau")],
  hero_consideration:  [ref("r-compare"), ref("r-compare-2")],
  hero_role_technisch: [ref("r-tech")],
  hero_careers_motivation_starter: [ref("__default__", true)],
};
const fires = { "r-bureau": 7, "r-compare": 3, "r-compare-2": 2 };

describe("buildPageAudienceMatrix", () => {
  const m = buildPageAudienceMatrix(SLOTS, blocks, usage, fires);

  it("makes one grid per set of pages that share audiences, the biggest first", () => {
    assert.equal(m.groups.length, 2);
    assert.deepEqual(m.groups[0].pages.map((p) => p.id), ["functies", "hoe_het_werkt"]);
    assert.deepEqual(m.groups[1].pages.map((p) => p.id), ["starters", "werken_bij"]);
  });

  it("leaves out the rule-picked heroes and banners", () => {
    const ids = [...m.groups.flatMap((g) => g.pages), ...m.bare].map((p) => p.id);
    assert.ok(!ids.includes("banner_awareness"));
    assert.ok(!ids.some((id) => id.startsWith("role")));
  });

  it("lists pages without variants apart", () => {
    assert.deepEqual(m.bare.map((p) => p.id), ["team"]);
    assert.equal(m.bare[0].name, "Team");
  });

  it("puts the sections of a page in slot order", () => {
    const functies = m.groups[0].pages.find((p) => p.id === "functies")!;
    assert.deepEqual(functies.blocks.map((b) => b.slot), ["hero", "cta", "feature"]);
    assert.deepEqual(m.groups[0].cells.functies.hero_role_bureau.map((c) => c.slot), ["hero", "cta", "feature"]);
  });

  it("keeps an audience's family together, the family used most first", () => {
    // Rol: 3 pages in all, Fase: 2. Within Rol, Technisch is on 2 pages, Bureau on 1.
    assert.deepEqual(m.groups[0].audiences.map((a) => a.label), ["Rol Technisch", "Rol Bureau", "Fase Vergelijkt"]);
  });

  it("counts how often a rule picked each audience, and the default plan apart", () => {
    const byKey = Object.fromEntries(m.groups.flatMap((g) => g.audiences).map((a) => [a.key, a]));
    assert.equal(byKey.hero_role_bureau.picked, 7);
    assert.equal(byKey.hero_consideration.picked, 5);
    assert.equal(byKey.hero_role_technisch.picked, 0);
    assert.equal(byKey.hero_careers_motivation_starter.inDefaultPlan, true);
  });

  it("counts filled cells per page and audience", () => {
    // Functies has 3 audiences, Hoe het werkt 2: a cell counts once, however many sections it holds.
    assert.equal(m.groups[0].filled, 5);
  });

  it("lists the rules that pick an audience: on first, most picked first, then off", () => {
    const withOff = { ...usage, hero_consideration: [ref("r-compare"), ref("r-compare-2"), { ...ref("r-old"), enabled: false }, ref("r-compare")] };
    const mm = buildPageAudienceMatrix(SLOTS, blocks, withOff, fires);
    const aud = mm.groups[0].audiences.find((a) => a.key === "hero_consideration")!;
    assert.deepEqual(aud.rules.map((r) => [r.ruleId, r.picked, r.enabled]), [
      ["r-compare", 3, true], ["r-compare-2", 2, true], ["r-old", 0, false],
    ]);
    assert.equal(aud.picked, 5);
  });

  it("keeps the default plan out of the rule list", () => {
    const starter = m.groups[1].audiences.find((a) => a.key === "hero_careers_motivation_starter")!;
    assert.deepEqual(starter.rules, []);
    assert.equal(starter.inDefaultPlan, true);
  });

  it("leaves the counts out when there are none", () => {
    const none = buildPageAudienceMatrix(SLOTS, blocks, usage, null);
    assert.ok(none.groups.flatMap((g) => g.audiences).every((a) => a.picked === null));
  });

  it("keeps the variant itself in the cell, for the preview", () => {
    const cell = m.groups[0].cells.hoe_het_werkt.hero_consideration[0];
    assert.equal(cell.blockKey, "hero_page_hoe_het_werkt");
    assert.equal(cell.variant.content.title, "Fase Vergelijkt");
  });
});

describe("pageNameFromId", () => {
  it("turns a key part into a page name", () => {
    assert.equal(pageNameFromId("hoe_het_werkt"), "Hoe het werkt");
    assert.equal(pageNameFromId("blog"), "Blog");
  });
});

describe("the blocks page", () => {
  it("offers the grid as a second view next to the slot tabs", () => {
    const client = readFileSync(new URL("../../app/admin/tenants/[tenantId]/personalization/blocks/_components/TenantBlocksClient.tsx", import.meta.url), "utf8");
    assert.match(client, /"Pages × audiences"/);
    assert.match(client, /<PageAudienceMatrix/);
  });

  it("opens the rules of an audience from its heading", () => {
    const grid = readFileSync(new URL("../../app/admin/tenants/[tenantId]/personalization/blocks/_components/PageAudienceMatrix.tsx", import.meta.url), "utf8");
    assert.match(grid, /setRuleAudience\(\(cur\) => \(cur === a\.key \? null : a\.key\)\)/);
    assert.match(grid, /<AudienceRules/);
  });
});

describe("pagesPerAudience (the line under a rule in the editor)", () => {
  const m = buildPageAudienceMatrix(SLOTS, blocks, usage, fires);
  const cov = pagesPerAudience(m);

  it("lists per audience the pages with their own text, by name, with the sections", () => {
    assert.equal(cov.hero_role_bureau.label, "Rol Bureau");
    assert.deepEqual(cov.hero_role_bureau.pages, [{ name: "Functies", slots: ["hero", "cta", "feature"] }]);
    assert.deepEqual(cov.hero_role_technisch.pages.map((p) => p.name), ["Functies", "Hoe het werkt"]);
    assert.deepEqual(cov.hero_careers_motivation_starter.pages.map((p) => p.name), ["Starters", "Werken bij"]);
  });

  it("has nothing for an audience without own text", () => {
    assert.equal(cov.hero_returning, undefined);
  });
});

describe("the rules editor and the link back", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

  it("shows under a variant-setting rule what its audience changes, with a link to the column", () => {
    const editor = read("app/dashboard/rules/_components/RulesEditor.tsx");
    assert.match(editor, /<AudiencePagesLine heroKey=\{rule\.plan\?\.heroKey\} \/>/);
    assert.match(editor, /&audience=\$\{encodeURIComponent\(heroKey\)\}/);
    const page = read("app/admin/tenants/[tenantId]/rules/page.tsx");
    assert.match(page, /personalization\/blocks\?view=matrix/);
  });

  it("opens Pages × audiences on that column from the link", () => {
    const page = read("app/admin/tenants/[tenantId]/personalization/blocks/page.tsx");
    assert.match(page, /query\.view === "matrix"/);
    assert.match(page, /\/\^\[a-z0-9_\]\+\$\/\.test\(query\.audience\)/);
    const grid = read("app/admin/tenants/[tenantId]/personalization/blocks/_components/PageAudienceMatrix.tsx");
    assert.match(grid, /useState<string \| null>\(startsOpen \? initialAudience! : null\)/);
    // The sticky page column stays under the sticky breadcrumb bar (z-10).
    assert.doesNotMatch(grid, /sticky left-0 z-10/);
    assert.match(grid, /sticky left-0 z-\[1\]/);
    // Scrolls after the router's scroll to the top, not on mount.
    assert.match(grid, /window\.setTimeout\(\(\) => sectionRef\.current\?\.scrollIntoView/);
  });
});

describe("a rule in the audience panel links to that rule", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

  it("links each rule to ?rule=<id>, and the rules page outlines and scrolls to it", () => {
    const grid = read("app/admin/tenants/[tenantId]/personalization/blocks/_components/PageAudienceMatrix.tsx");
    assert.match(grid, /href=\{`\$\{rulesHref\}\?rule=\$\{encodeURIComponent\(r\.ruleId\)\}`\}/);
    const page = read("app/admin/tenants/[tenantId]/rules/page.tsx");
    assert.match(page, /\/\^\[A-Za-z0-9_\.:-\]\{1,120\}\$\/\.test\(ruleParam\)/);
    assert.match(page, /focusRuleId=\{focusRuleId\}/);
    const editor = read("app/dashboard/rules/_components/RulesEditor.tsx");
    assert.match(editor, /isFocused=\{focusedId === rule\.id\}/);
    assert.match(editor, /cardRefs\.current\.get\(focusedId\)\?\.scrollIntoView/);
  });
});
