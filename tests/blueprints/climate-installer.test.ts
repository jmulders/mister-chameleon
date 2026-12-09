/**
 * The sector starter Koel- en klimaattechniek (owner, 9 Dec 2026), built from
 * the Frissel demo: blocks with variants, rules, segments, interests, scoring.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { climateInstallerBlueprint as bp } from "@/blueprints/definitions/climate-installer";
import { findBlueprintByKey } from "@/blueprints/blueprint-registry";
import { buildBlueprintRulesConfig } from "@/blueprints/build-rules-config";
import { parseImportBundle } from "@/lib/adaptive-blocks/import-bundle";

test("it is registered and carries what the rebuild needs", () => {
  assert.equal(findBlueprintByKey("climate_installer")?.name, "Koel- en klimaattechniek");
  assert.equal(bp.adaptiveBlocks?.length, 25);
  assert.equal(bp.rules.length, 10);
  assert.equal(bp.segments?.length, 7);
  assert.equal(bp.interests?.length, 6);
  assert.ok(bp.scoringRules.length >= 5);
});

test("the blocks and rules pass the same check as an import bundle", () => {
  const rules = buildBlueprintRulesConfig(null, bp, false, "2026-12-09T00:00:00.000Z");
  assert.deepEqual(rules.errors, []);
  const parsed = parseImportBundle(JSON.stringify({ blocks: bp.adaptiveBlocks, rules: rules.config }));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.errors.join("; "));
});

test("no block points at the demo's CMS host: images use {{cms}}", () => {
  const json = JSON.stringify(bp.adaptiveBlocks);
  assert.doesNotMatch(json, /ploi\.it|frissel\.demo/);
  assert.match(json, /\{\{cms\}\}\/assets\/frissel-installatie-v1\.jpg/);
});

test("segments reuse the rules' conditions", () => {
  const food = bp.segments!.find((s) => s.key === "foodklant")!;
  assert.match(JSON.stringify(food.criteria), /leadinfoBranchCode/);
});

test("apply writes blocks (with the tenant's CMS host), segments and interests, keeping what exists", () => {
  const src = readFileSync(new URL("../../blueprints/apply-blueprint.ts", import.meta.url), "utf8");
  assert.match(src, /JSON\.stringify\(value\)\.split\("\{\{cms\}\}"\)\.join\(cmsBase\)/);
  assert.match(src, /if \(have\.has\(block\.key\) && !force\) continue;/);
  assert.match(src, /createAudienceSegment\(/);
  assert.match(src, /createInterestProfile\(/);
});

test("a sequence row carries its key (NOT NULL in the table)", () => {
  const src = readFileSync(new URL("../../blueprints/apply-blueprint.ts", import.meta.url), "utf8");
  const row = src.slice(src.indexOf("function buildSequenceRow"), src.indexOf("function buildSequenceRow") + 600);
  assert.match(row, /key:\s+p\.slug,/);
});
