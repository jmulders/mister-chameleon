/**
 * "Soft shapes": the operator's own decoration, in the tenant's own colours.
 * Unlike a preset's shapes it suits any look and survives a change of look.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brandLayerFor, keptBrandLayer } from "@/lib/brand/brand-layer";
import { buildCompleteLookDesign } from "@/lib/design/complete-look";
import { getDesignPreset } from "@/tenant/design-presets-gallery";

describe("soft-shapes brand layer", () => {
  it("counts whatever the theme is", () => {
    assert.equal(brandLayerFor({ theme: "custom", brandLayer: "soft-shapes" }), "soft-shapes");
    assert.equal(brandLayerFor({ theme: "modern-saas", brandLayer: "soft-shapes" }), "soft-shapes");
  });

  it("stays when a new look is built; a preset's own shapes do not", () => {
    const other = getDesignPreset("aurora-purple-gold")!;
    const next = buildCompleteLookDesign({ theme: "custom", brandLayer: "soft-shapes" }, other.tokenOverrides, other.baseTheme);
    assert.equal(next.brandLayer, "soft-shapes");
    assert.equal(keptBrandLayer({ brandLayer: "mister-chameleon" }), undefined);
  });

  it("is kept by the import and the curated-style save in the admin", () => {
    const actions = readFileSync("app/admin/tenants/[tenantId]/actions.ts", "utf8");
    assert.match(actions, /brandLayer:\s+keptBrandLayer\(current\.design\)/);
    assert.match(actions, /clearTokenOverrides \? \{ brandLayer: keptBrandLayer\(current\.design\) \}/);
  });
});

describe("app/brand/soft-shapes.css", () => {
  const css = readFileSync("app/brand/soft-shapes.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("scopes every rule to the brand attribute", () => {
    const selectors = [...css.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((m) => m[2]!.trim()).filter(Boolean);
    assert.ok(selectors.length > 5);
    for (const sel of selectors) {
      for (const part of sel.split(",")) {
        assert.match(part.trim(), /^\[data-brand="soft-shapes"\]/, part);
      }
    }
  });

  it("uses theme colours, never a fixed brand palette", () => {
    assert.match(css, /var\(--primary\)/);
    assert.doesNotMatch(css, /#[0-9a-f]{6}\b/i);
  });

  it("is loaded by the root layout, and the heroes carry the hook", () => {
    assert.match(readFileSync("app/layout.tsx", "utf8"), /import "\.\/brand\/soft-shapes\.css";/);
    const hero = readFileSync("components/blocks/HeroBlock.tsx", "utf8");
    assert.ok((hero.match(/part="hero"/g) ?? []).length >= 9);
  });
});

describe("soft-shapes stays clear of the Mister Chameleon house style", () => {
  const css = readFileSync("app/brand/soft-shapes.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("draws no circles or dots", () => {
    assert.doesNotMatch(css, /border-radius:\s*9999px/);
    assert.doesNotMatch(css, /radial-gradient/);
  });
});
