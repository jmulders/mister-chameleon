/**
 * The sector starter Maakindustrie: precisie-onderdelen (owner, 9 Dec 2026),
 * built for the Korvex demo: blocks with 3 to 6 variants, rules on profile,
 * events and time, segments, interests, scoring and sequences.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { manufacturingPartsBlueprint as bp } from "@/blueprints/definitions/manufacturing-parts";
import { findBlueprintByKey } from "@/blueprints/blueprint-registry";
import { buildBlueprintRulesConfig } from "@/blueprints/build-rules-config";
import { parseImportBundle } from "@/lib/adaptive-blocks/import-bundle";

test("it is registered and carries the demo's blocks, rules and audiences", () => {
  assert.equal(findBlueprintByKey("manufacturing_parts")?.name, "Maakindustrie: precisie-onderdelen");
  assert.equal(bp.adaptiveBlocks?.length, 28);
  assert.equal(bp.rules.length, 16);
  assert.equal(bp.segments?.length, 8);
  assert.equal(bp.interests?.length, 6);
  assert.ok(bp.scoringRules.length >= 6);
  assert.equal(bp.sequencePatterns.length, 2);
});

test("the blocks and rules pass the same check as an import bundle, with no plan key left over", () => {
  const rules = buildBlueprintRulesConfig(null, bp, false, "2026-12-09T00:00:00.000Z");
  assert.deepEqual(rules.errors, []);
  const parsed = parseImportBundle(JSON.stringify({ blocks: bp.adaptiveBlocks, rules: rules.config }));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.errors.join("; "));
  if (parsed.ok) assert.deepEqual(parsed.warnings.filter((w) => /is no block or variant/.test(w)), []);
});

test("every adaptive block on home and Werken bij has a default plus 3 to 6 variants", () => {
  const adaptive = ["hero_page_home", "feature_page_home", "proof_page_home", "cta_page_home",
    "hero_page_werken_bij", "proof_page_werken_bij", "cta_page_werken_bij"];
  for (const key of adaptive) {
    const b = bp.adaptiveBlocks!.find((x) => x.key === key)!;
    assert.ok(b.defaultVariant, `${key} has a default`);
    assert.ok(b.adaptiveVariants.length >= 3 && b.adaptiveVariants.length <= 6, `${key}: ${b.adaptiveVariants.length} variants`);
  }
});

test("the rules cover profile, events and time", () => {
  const fields = JSON.stringify(bp.rules.map((r) => r.condition));
  for (const f of ["crmIsCustomer", "countryCode", "companyIndustry", "utmTerm", "entryPath", "isHotLead", "isWorkHours"]) {
    assert.match(fields, new RegExp(`"field":"${f}"`), f);
  }
});

test("no block points at a demo CMS host: images use {{cms}}", () => {
  const json = JSON.stringify(bp.adaptiveBlocks);
  assert.doesNotMatch(json, /ploi\.it|korvex\.demo/);
  assert.match(json, /\{\{cms\}\}\/assets\/korvex-cnc-detail-v1\.jpg/);
});

test("segments reuse the rules' conditions", () => {
  const klant = bp.segments!.find((s) => s.key === "bestaande-klant")!;
  assert.match(JSON.stringify(klant.criteria), /crmIsCustomer/);
});
