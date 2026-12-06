/**
 * A bundle of blocks and rules is checked before import: structure errors stop
 * it, a rule that points at nothing to show is a warning.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import { parseImportBundle } from "@/lib/adaptive-blocks/import-bundle";

const rules = (plans: Array<Record<string, string>>) => ({
  schemaVersion: 1,
  updatedAt:     "2026-12-06T12:00:00.000Z",
  rulesEnabled:  true,
  defaultPlan:   { heroKey: "hero_default", proofKey: "proof_default", ctaKey: "cta_default", reason: "Default" },
  rules: plans.map((plan, i) => ({
    id: `t.r${i}`, label: `Rule ${i}`, reason: "r", priority: 10 + i, enabled: true, source: "tenant",
    condition: { type: "field", field: "utmTerm", operator: "contains", value: "storing" },
    plan: { proofKey: "proof_default", ctaKey: "cta_default", reason: "r", ...plan },
  })),
});

const heroBlock = {
  key: "hero_page_home", label: "Home hero",
  defaultVariant: { title: "Default", subtitle: "" },
  adaptiveVariants: [{ variantKey: "hero_spoed", label: "Spoed", content: { title: "Storing?", subtitle: "" } }],
};
const notification = { key: "notification_urgency", defaultVariant: { title: "Bel nu" } };

describe("import bundle: a good bundle", () => {
  it("passes, with blocks and rules as given", () => {
    const res = parseImportBundle(JSON.stringify({
      blocks: [heroBlock, notification],
      rules:  rules([{ heroKey: "hero_spoed", notificationKey: "notification_urgency" }]),
    }));
    assert.ok(res.ok, JSON.stringify(res));
    if (!res.ok) return;
    assert.deepEqual(res.bundle.blocks.map((b) => b.key), ["hero_page_home", "notification_urgency"]);
    assert.equal(res.bundle.blocks[0]!.isActive, true);
    assert.equal(res.bundle.blocks[1]!.adaptiveVariants.length, 0);
    assert.equal(res.bundle.rules?.rules.length, 1);
    assert.deepEqual(res.warnings, []);
  });

  it("takes blocks alone, or rules alone", () => {
    assert.ok(parseImportBundle(JSON.stringify({ blocks: [heroBlock] })).ok);
    const onlyRules = parseImportBundle(JSON.stringify({ rules: rules([]) }));
    assert.ok(onlyRules.ok);
  });
});

describe("import bundle: what stops an import", () => {
  const errorsOf = (bundle: unknown) => {
    const res = parseImportBundle(typeof bundle === "string" ? bundle : JSON.stringify(bundle));
    assert.equal(res.ok, false);
    return res.ok ? [] : res.errors;
  };

  it("invalid JSON, or neither part", () => {
    assert.match(errorsOf("{ not json")[0]!, /Not valid JSON/);
    assert.match(errorsOf({})[0]!, /neither "blocks" nor "rules"/);
    assert.match(errorsOf([])[0]!, /must be a JSON object/);
  });

  it("a bad or repeated block key, a missing default", () => {
    assert.match(errorsOf({ blocks: [{ ...heroBlock, key: "Hero Home" }] })[0]!, /"key" must be lower case/);
    assert.match(errorsOf({ blocks: [heroBlock, heroBlock] })[0]!, /appears twice/);
    assert.match(errorsOf({ blocks: [{ key: "hero_x" }] })[0]!, /"defaultVariant" must be an object/);
  });

  it("a bad or repeated variant", () => {
    const twice = { ...heroBlock, adaptiveVariants: [heroBlock.adaptiveVariants[0], heroBlock.adaptiveVariants[0]] };
    assert.match(errorsOf({ blocks: [twice] })[0]!, /variant "hero_spoed" appears twice/);
    const noContent = { ...heroBlock, adaptiveVariants: [{ variantKey: "hero_spoed" }] };
    assert.match(errorsOf({ blocks: [noContent] })[0]!, /"content" must be an object/);
  });

  it("rules that fail the rules validator", () => {
    const broken = rules([{ heroKey: "hero_spoed" }]);
    (broken.rules[0] as Record<string, unknown>).priority = "high";
    assert.ok(errorsOf({ rules: broken }).some((e) => e.startsWith("rules [t.r0]")));
  });
});

describe("import bundle: warnings", () => {
  it("names a plan key the bundle has no block or variant for", () => {
    const res = parseImportBundle(JSON.stringify({
      blocks: [heroBlock],
      rules:  rules([{ heroKey: "hero_beheer", notificationKey: "notification_offer" }]),
    }));
    assert.ok(res.ok);
    assert.equal(res.warnings.length, 2);
    assert.match(res.warnings[0]!, /\[t\.r0\] heroKey "hero_beheer"/);
    assert.match(res.warnings[1]!, /notificationKey "notification_offer"/);
  });

  it("does not warn about the platform defaults", () => {
    const res = parseImportBundle(JSON.stringify({ rules: rules([]) }));
    assert.ok(res.ok);
    assert.deepEqual(res.warnings, []);
  });
});

describe("import action", () => {
  const strip  = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const action = strip(readFileSync("app/admin/tenants/[tenantId]/personalization/blocks/import-actions.ts", "utf8"));
  const rulesActions = strip(readFileSync("app/admin/tenants/[tenantId]/rules/actions.ts", "utf8"));

  it("checks tenant access first, and a check writes nothing", () => {
    const body = action.slice(action.indexOf("export async function importTenantBundleAction"));
    const guard = body.indexOf("await requireTenantAction(tenantId)");
    assert.ok(guard > 0 && guard < body.indexOf("parseImportBundle("));
    assert.ok(body.indexOf('if (mode === "check") return') < body.indexOf("upsertAdaptiveBlock("));
  });

  it("writes blocks for this tenant and rules through the shared writer", () => {
    assert.match(action, /upsertAdaptiveBlock\(\{ \.\.\.block, tenantId \}\)/);
    assert.match(action, /writeTenantRulesConfig\(tenantId, bundle\.rules\)/);
    assert.match(rulesActions, /writeTenantRulesConfig\(tenantId, config as StoredRulesConfig\)/);
  });
});
