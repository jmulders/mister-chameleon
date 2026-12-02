/**
 * "Oranje speelt" gets an orange hero (owner's request, 29 Nov 2026), with a
 * white first button: an orange button on an orange hero would vanish.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEAMNL_PRESET_CARDS } from "@/tenant/design-presets-teamnl";
import { blockTokensFromOverrides } from "@/design-system/theme/preset-to-block-tokens";

const oranje = TEAMNL_PRESET_CARDS.find((p) => p.id === "teamnl-oranje")!;
const color  = (oranje.tokenOverrides as { color: Record<string, string> }).color;

describe("the Oranje hero", () => {
  it("is orange from edge to edge, no navy", () => {
    assert.match(color.gradientHero!, /#b83d00.*#e05a00.*#ff8c00/);
    assert.doesNotMatch(color.gradientHero!, /#16202e|#193153/);
  });

  it("keeps white text: the platform reads the gradient as dark", () => {
    const t = blockTokensFromOverrides(oranje.tokenOverrides as never) as Record<string, string>;
    assert.equal(t.heroTitleColor, "#ffffff");
  });

  it("has a white first button with black text, and white text on the second", () => {
    const t = blockTokensFromOverrides(oranje.tokenOverrides as never) as Record<string, string>;
    assert.equal(t.heroCtaBg, "#ffffff");
    assert.equal(t.heroCtaText, "#16202e");
    assert.equal(t.heroCtaHoverBg, "#fff1e0");
    assert.equal(t.heroCtaSecondaryText, "#ffffff");
  });
});

describe("the hero button colours", () => {
  it("fall back to exactly the normal button when a preset sets none", () => {
    const hero = readFileSync("components/blocks/HeroBlock.tsx", "utf8");
    assert.match(hero, /"!bg-\[var\(--hero-cta-bg,var\(--btn-bg,var\(--primary\)\)\)\]"/);
    assert.match(hero, /"!text-\[var\(--hero-cta-text,var\(--btn-text,var\(--primary-text,#fff\)\)\)\]"/);
    assert.match(hero, /"hover:!bg-\[var\(--hero-cta-hover-bg,var\(--btn-hover-bg,var\(--primary-hover\)\)\)\]"/);
    assert.match(hero, /"!text-\[var\(--hero-cta-secondary-text,var\(--btn-secondary-text,var\(--primary,#4338ca\)\)\)\]"/);
  });

  it("are allowed in a preset and reach the page as variables", () => {
    assert.match(readFileSync("tenant/design-token-validator.ts", "utf8"), /"heroCtaBg", "heroCtaText", "heroCtaHoverBg"/);
    const theme = readFileSync("tenant/resolve-theme.ts", "utf8");
    assert.match(theme, /heroCtaBg:\s+\["--hero-cta-bg"\]/);
  });

  it("leave a preset without them alone", () => {
    const t = blockTokensFromOverrides({ color: { primary: "#ff9b00" } } as never) as Record<string, string>;
    assert.equal(t.heroCtaBg, undefined);
  });
});
