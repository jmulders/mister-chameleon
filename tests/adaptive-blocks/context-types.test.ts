/**
 * Placing an adaptive block switches its context type on (frissel-test,
 * 9 Dec 2026: the features block from the starter and the sitemap stayed
 * hidden until "feature" was switched on by hand).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contextTypeOfKey, planContextTypes } from "../../lib/adaptive-blocks/context-types.ts";

describe("contextTypeOfKey", () => {
  it("reads the type from the key prefix", () => {
    assert.equal(contextTypeOfKey("feature_page_home"), "feature");
    assert.equal(contextTypeOfKey("proof_page_werken_bij"), "proof");
    assert.equal(contextTypeOfKey("notification_urgency"), "notification");
    assert.equal(contextTypeOfKey("hero_page_home"), "hero");
    assert.equal(contextTypeOfKey("something_else"), null);
  });
});

describe("planContextTypes", () => {
  it("adds what is needed and allowed, keeps the order", () => {
    const plan = planContextTypes(["hero", "feature", "feature", "proof", null], ["hero", "cta"], ["hero", "proof", "cta", "feature"]);
    assert.deepEqual(plan.next, ["hero", "cta", "feature", "proof"]);
    assert.deepEqual(plan.added, ["feature", "proof"]);
    assert.deepEqual(plan.notInPackage, []);
  });

  it("never goes past the package", () => {
    const plan = planContextTypes(["notification"], ["hero"], ["hero", "proof", "cta"]);
    assert.deepEqual(plan.next, ["hero"]);
    assert.deepEqual(plan.notInPackage, ["notification"]);
  });

  it("changes nothing when all are on", () => {
    assert.deepEqual(planContextTypes(["hero"], ["hero"], ["hero"]).added, []);
  });
});

describe("wiring", () => {
  it("the starter switches on the types of its blocks", () => {
    const src = readFileSync("blueprints/apply-blueprint.ts", "utf8");
    assert.match(src, /ensureContextTypes\(tenantId, blueprint\.adaptiveBlocks\.map\(\(b\) => contextTypeOfKey\(b\.key\)\)\)/);
  });
  it("the sitemap switches on the types of its adaptive places", () => {
    const src = readFileSync("app/admin/tenants/[tenantId]/setup/sitemap-actions.ts", "utf8");
    assert.match(src, /b\.type === "context_slot"[\s\S]{0,120}ensureContextTypes\(tenantId, slotTypes\)/);
    // The modules save afterwards must not undo it with a stale tenant.
    assert.match(src, /const fresh = \(await getTenantById\(tenantId\)\) \?\? tenant;[\s\S]{0,200}\.\.\.fresh,/);
  });
});
