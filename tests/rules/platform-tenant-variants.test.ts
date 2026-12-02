/**
 * The rule editor must offer variants a tenant authored in its own Platform CMS
 * store (platform_cms_content), and say when it shows unsaved default rules.
 * Found on tenant uitwerkplek: a hero made under Content could not be picked in
 * a rule, and the rules page showed defaults that decide did not use.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  groupAdaptiveBlockRows,
  groupTenantVariantRows,
  labelForVariant,
  mergeTenantVariantRows,
} from "../../decision/rules/platform-tenant-variants.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("groupTenantVariantRows", () => {
  it("groups hero, proof and cta rows and drops other slot types", () => {
    const out = groupTenantVariantRows([
      { variant_type: "hero",    variant_key: "hero_linkedin", content: { title: "Geef je team een werkdag met uitzicht" } },
      { variant_type: "cta",     variant_key: "cta_offerte",   content: { label: "Offerte" } },
      { variant_type: "proof",   variant_key: "proof_klanten", content: null },
      { variant_type: "feature", variant_key: "feature_x",     content: { title: "x" } },
    ], "uitwerkplek");
    assert.deepEqual(out.hero,  [{ key: "hero_linkedin", label: "Geef je team een werkdag met uitzicht", tenantId: "uitwerkplek" }]);
    assert.deepEqual(out.cta,   [{ key: "cta_offerte",   label: "Offerte",       tenantId: "uitwerkplek" }]);
    assert.deepEqual(out.proof, [{ key: "proof_klanten", label: "proof_klanten", tenantId: "uitwerkplek" }]);
  });

  it("sorts keys within a slot", () => {
    const out = groupTenantVariantRows([
      { variant_type: "hero", variant_key: "hero_b", content: null },
      { variant_type: "hero", variant_key: "hero_a", content: null },
    ], "t");
    assert.deepEqual(out.hero.map((r) => r.key), ["hero_a", "hero_b"]);
  });
});

describe("labelForVariant", () => {
  it("falls back to the key and shortens long titles", () => {
    assert.equal(labelForVariant("hero_x", {}), "hero_x");
    const long = labelForVariant("hero_x", { title: "a".repeat(80) });
    assert.equal(long.length, 60);
    assert.ok(long.endsWith("…"));
  });
});

describe("fetchVariantCatalogue wiring", () => {
  const src = read("decision/rules/fetch-variant-catalogue.ts");

  it("loads the tenant's Platform CMS variants", () => {
    assert.match(src, /fetchTenantOwnVariants\(tenantId \?\? null\)/);
  });

  it("merges them in with and without Sanity", () => {
    assert.match(src, /mergeEntries\(platform\.hero,\s+own\.hero/);
    assert.match(src, /\[\.\.\.own\.hero,\s+\.\.\.heroRows\]/);
    // The no-Sanity and Sanity-failure paths both go through withOwn().
    assert.equal((src.match(/return withOwn\(\);/g) ?? []).length, 2);
  });
});

describe("unsaved default rules", () => {
  it("getTenantRulesAction flags the seed", () => {
    const src = read("app/admin/tenants/[tenantId]/rules/actions.ts");
    assert.match(src, /config: SEED_RULES_CONFIG, seed: "none"/);
    assert.match(src, /config: SEED_RULES_CONFIG, seed: "invalid"/);
  });

  it("the page passes the flag and the editor shows it and allows saving", () => {
    assert.match(read("app/admin/tenants/[tenantId]/rules/page.tsx"), /unsavedSeed=\{result\.seed\}/);
    const editor = read("app/dashboard/rules/_components/RulesEditor.tsx");
    assert.match(editor, /const canSave = isDirty \|\| seedPending !== undefined;/);
    assert.match(editor, /data-testid="rules-unsaved-seed"/);
    assert.match(editor, /These rules are not active yet\./);
    assert.match(editor, /setSeedPending\(undefined\)/);
    // The leave-page guard stays on real edits only.
    assert.match(editor, /if \(!isDirty\) return;/);
  });
});

describe("adaptive blocks as the tenant's own variants", () => {
  it("takes active hero/proof/cta blocks, skips inactive ones and other keys", () => {
    const out = groupAdaptiveBlockRows([
      { key: "hero_company_recognised", isActive: true, defaultVariant: { title: "Welkom terug" } },
      { key: "hero_after_hours", isActive: true },
      { key: "hero_old", isActive: false },
      { key: "cta_meeting_nl", isActive: true },
      { key: "form:contact", isActive: true },
      { key: "highlight_ict", isActive: true },
    ], "statamic");
    assert.deepEqual(out.hero.map((r) => r.key), ["hero_after_hours", "hero_company_recognised"]);
    assert.equal(out.hero.find((r) => r.key === "hero_company_recognised")!.label, "Welkom terug");
    assert.deepEqual(out.cta.map((r) => r.key), ["cta_meeting_nl"]);
    assert.deepEqual(out.proof, []);
  });

  it("merges both sources without duplicates, the first source winning", () => {
    const a = { hero: [{ key: "hero_x", label: "A", tenantId: "t" }], proof: [], cta: [] };
    const b = { hero: [{ key: "hero_x", label: "B", tenantId: "t" }, { key: "hero_y", label: "Y", tenantId: "t" }], proof: [], cta: [] };
    assert.deepEqual(mergeTenantVariantRows(a, b).hero.map((r) => r.label), ["A", "Y"]);
  });

  it("the catalogue loads both", () => {
    const src = read("decision/rules/platform-tenant-variants.ts");
    assert.match(src, /listAdaptiveBlocks\(tenantId, false\)/);
    assert.match(read("decision/rules/fetch-variant-catalogue.ts"), /fetchTenantOwnVariants\(tenantId \?\? null\)/);
  });
});
