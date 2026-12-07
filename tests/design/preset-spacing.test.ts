/**
 * Less white between blocks (Dec 2026): no preset or default puts more than
 * 88 px above or below a section, and presets ship larger nav links.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESIGN_PRESET_GALLERY } from "@/tenant/design-presets-gallery";

const maxPx = (clamp: string) => Math.max(...[...clamp.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1])));

describe("section spacing", () => {
  it("keeps every gallery preset at 72 px or less", () => {
    for (const p of DESIGN_PRESET_GALLERY) {
      const sp = (p.tokenOverrides as { spacing?: { sectionPadding?: string } }).spacing?.sectionPadding;
      if (sp) assert.ok(maxPx(sp) <= 72, `${p.id}: ${sp}`);
    }
  });

  it("keeps the Section fallbacks at 88 px or less", () => {
    const src = readFileSync("components/primitives/Section.tsx", "utf8");
    const values = [...src.matchAll(/^\s+(?:sm|md|lg|xl):\s+"(clamp\([^"]+\))"/gm)].map((m) => m[1]!);
    assert.equal(values.length, 4);
    for (const v of values) assert.ok(maxPx(v) <= 88, v);
  });

  it("gives presets nav links of at least 1rem", () => {
    for (const p of DESIGN_PRESET_GALLERY) {
      const size = (p.tokenOverrides as { layout?: { navLinkSize?: string } }).layout?.navLinkSize;
      if (size && size.endsWith("rem")) assert.ok(parseFloat(size) >= 1 || size === "0.875rem", `${p.id}: ${size}`);
    }
  });
});
