/**
 * A house style token file carries the decoration and the effects per block
 * type too (frissel-test, 9 Dec 2026: soft-shapes and the count-up on stats
 * were missing after the token step).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitHouseStyleExtras } from "../../lib/design/house-style-extras.ts";

const isType = (t: string) => ["stats", "hero", "feature"].includes(t);

describe("splitHouseStyleExtras", () => {
  it("takes brandLayer and blockTypeEffects off the tokens", () => {
    const r = splitHouseStyleExtras({
      meta: { name: "Frissel" }, color: { primary: "#0a6" },
      brandLayer: "soft-shapes",
      blockTypeEffects: { stats: [{ effect: "count-up" }] },
    }, isType);
    assert.deepEqual(Object.keys(r.tokens), ["meta", "color"]);
    assert.equal(r.extras.brandLayer, "soft-shapes");
    assert.deepEqual(r.extras.blockTypeEffects, { stats: [{ effect: "count-up" }] });
    assert.deepEqual(r.warnings, []);
  });

  it("leaves a plain token file alone", () => {
    const r = splitHouseStyleExtras({ color: { primary: "#000" } }, isType);
    assert.deepEqual(r.extras, {});
    assert.deepEqual(r.tokens, { color: { primary: "#000" } });
  });

  it("warns about what it cannot use, and drops it", () => {
    const r = splitHouseStyleExtras({
      brandLayer: "glitter",
      blockTypeEffects: { nope: [{ effect: "count-up" }], hero: [{ effect: "made-up" }] },
    }, isType);
    assert.equal(r.extras.brandLayer, undefined);
    assert.equal(r.extras.blockTypeEffects, undefined);
    assert.equal(r.warnings.length, 3);
  });
});

describe("Setup house style uses it", () => {
  const src = readFileSync("app/admin/tenants/[tenantId]/setup/house-style-actions.ts", "utf8");
  it("imports only the tokens, then saves the extras", () => {
    assert.match(src, /importDesignPresetAction\(tenantId, JSON\.stringify\(tokens\)\)[\s\S]{0,400}brandLayer: extras\.brandLayer/);
  });
});
