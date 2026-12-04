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

  it("takes the audience keys inside page sections, once (owner, 4 Dec 2026)", () => {
    // werkenbij.dichtbij picks hero_werkenbij_dichtbij, which exists only as a
    // variant of the werken-bij heroes. Without it the editor showed the seed.
    const out = groupAdaptiveBlockRows([
      { key: "hero_page_werken_bij", isActive: true, adaptiveVariants: [
        { variantKey: "hero_werkenbij_dichtbij", label: "Locatie Dichtbij" },
        { variantKey: "hero_role_bureau", label: "Rol Bureau" },
      ] },
      { key: "hero_page_vacatures", isActive: true, adaptiveVariants: [{ variantKey: "hero_werkenbij_dichtbij", label: "Locatie Dichtbij" }] },
      { key: "hero_role_bureau", isActive: true, defaultVariant: { title: "Al je klanten" } },
      // Not a page section: its variants are not audiences.
      { key: "hero_default", isActive: true, adaptiveVariants: [{ variantKey: "hero_secret", label: "x" }] },
      // Inactive page section: left out.
      { key: "cta_page_old", isActive: false, adaptiveVariants: [{ variantKey: "hero_gone", label: "x" }] },
    ], "statamic");
    const keys = out.hero.map((r) => r.key);
    assert.ok(keys.includes("hero_werkenbij_dichtbij"));
    assert.equal(keys.filter((k) => k === "hero_werkenbij_dichtbij").length, 1);
    assert.equal(keys.filter((k) => k === "hero_role_bureau").length, 1);
    assert.equal(out.hero.find((r) => r.key === "hero_role_bureau")!.label, "Al je klanten");
    assert.equal(out.hero.find((r) => r.key === "hero_werkenbij_dichtbij")!.label, "Locatie Dichtbij");
    assert.ok(!keys.includes("hero_secret"));
    assert.ok(!keys.includes("hero_gone"));
  });

  it("marks inherited platform blocks as shared, not the tenant's own (owner, 4 Dec 2026)", () => {
    // Since #639 the platform's blocks are in the catalogue; as the tenant's own
    // they showed six "Unused proof variant proof_careers_motivation_*" warnings.
    const out = groupAdaptiveBlockRows([
      { key: "proof_careers_motivation_starter", tenantId: null, isActive: true },
      { key: "hero_role_bureau", tenantId: null, isActive: true, defaultVariant: { title: "Platform" } },
      { key: "hero_role_bureau", tenantId: "statamic", isActive: true, defaultVariant: { title: "Eigen" } },
      { key: "hero_page_werken_bij", tenantId: "statamic", isActive: true, adaptiveVariants: [{ variantKey: "hero_werkenbij_dichtbij", label: "Dichtbij" }] },
    ], "statamic");
    assert.equal(out.proof.find((r) => r.key === "proof_careers_motivation_starter")!.tenantId, null);
    const bureau = out.hero.filter((r) => r.key === "hero_role_bureau");
    assert.equal(bureau.length, 1);
    assert.equal(bureau[0].tenantId, "statamic");
    assert.equal(bureau[0].label, "Eigen");
    assert.equal(out.hero.find((r) => r.key === "hero_werkenbij_dichtbij")!.tenantId, "statamic");
  });

  it("the rules editor flags only the tenant's own variants as unused", () => {
    const editor = read("app/dashboard/rules/_components/RulesEditor.tsx");
    assert.match(editor, /proof: catalogue\.proof\.filter\(\(e\) => e\.source === "cms-tenant"\)/);
  });

  it("merges both sources without duplicates, the first source winning", () => {
    const a = { hero: [{ key: "hero_x", label: "A", tenantId: "t" }], proof: [], cta: [] };
    const b = { hero: [{ key: "hero_x", label: "B", tenantId: "t" }, { key: "hero_y", label: "Y", tenantId: "t" }], proof: [], cta: [] };
    assert.deepEqual(mergeTenantVariantRows(a, b).hero.map((r) => r.label), ["A", "Y"]);
  });

  it("the catalogue loads both", () => {
    const src = read("decision/rules/platform-tenant-variants.ts");
    // With the platform's blocks too: the tenant inherits them (owner, 4 Dec 2026).
    assert.match(src, /listAdaptiveBlocks\(tenantId, true\)/);
    assert.match(read("decision/rules/fetch-variant-catalogue.ts"), /fetchTenantOwnVariants\(tenantId \?\? null\)/);
  });
});
