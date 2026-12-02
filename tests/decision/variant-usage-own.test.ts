/**
 * Rule firings → Variant Usage counts the tenant's own content (owner, 2 Dec
 * 2026: statamic's Hero showed 63 / 16 with 38 "dead", almost all platform
 * variants it never meant to use, and its cta_page_* blocks were "dead").
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { computeVariantUsage } from "../../decision/rules/variant-usage.ts";
import { SEED_RULES_CONFIG } from "../../decision/rules/stored-rule.ts";

const e = (key: string, source: "platform" | "cms-tenant") => ({ key, label: key, source });

describe("computeVariantUsage", () => {
  const config = {
    ...SEED_RULES_CONFIG,
    defaultPlan: { ...SEED_RULES_CONFIG.defaultPlan, heroKey: "hero_used_platform", ctaKey: "cta_own_used" },
    rules: [],
  };
  const catalogue = {
    hero: [e("hero_used_platform", "platform"), e("hero_idle_platform", "platform"), e("hero_own_idle", "cms-tenant"), e("hero_page_contact", "cms-tenant")],
    proof: [],
    cta: [e("cta_own_used", "cms-tenant"), e("cta_page_blog", "cms-tenant")],
    feature: [], conversion: [], notification: [],
  };
  const usage = computeVariantUsage(config as never, catalogue as never);

  it("leaves out a platform variant no rule uses, keeps one a rule uses", () => {
    const keys = usage.hero.variants.map((v) => v.key);
    assert.ok(keys.includes("hero_used_platform"));
    assert.ok(!keys.includes("hero_idle_platform"));
    assert.equal(usage.hero.total, 3);
  });

  it("an own variant without rules is dead, a page's own block is not", () => {
    assert.equal(usage.hero.unused, 1);
    assert.equal(usage.hero.variants.find((v) => v.key === "hero_page_contact")?.pageOwned, true);
    assert.equal(usage.hero.variants.find((v) => v.key === "hero_own_idle")?.pageOwned, false);
    assert.equal(usage.cta.unused, 0);
    assert.equal(usage.cta.variants.find((v) => v.key === "cta_page_blog")?.pageOwned, true);
  });
});
