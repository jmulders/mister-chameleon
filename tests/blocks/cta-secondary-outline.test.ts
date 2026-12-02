/**
 * On a coloured call to action the second button is outlined, so it reads as a
 * button on every preset's gradient. Bare ghost text faded into a light
 * gradient (29 Nov 2026). Source checks: the test loader cannot load .tsx.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync("components/molecules/CTAGroup.tsx", "utf8");
const inverted = src.slice(src.indexOf("if (inverted) {"), src.indexOf("// Standard: resolve variant"));

describe("the second button on a coloured call to action", () => {
  it("is outlined unless it asks for ghost or link", () => {
    assert.match(inverted, /const bare\s+= cta\.variant === "ghost" \|\| cta\.variant === "link";/);
    assert.match(inverted, /styleVariant \?\? \(isPrimary \? "primary" : bare \? "ghost" : "outline"\)/);
  });

  it("takes text and border from the section's body colour, inline", () => {
    const outline = inverted.slice(inverted.indexOf('invVariant === "outline"'));
    assert.match(outline, /color:\s+"var\(--section-cta-body\)"/);
    assert.match(outline, /borderColor:\s+"var\(--section-cta-body\)"/);
    assert.match(outline, /backgroundColor: "transparent"/);
  });

  it("leaves the first button as it was", () => {
    assert.match(inverted, /backgroundColor: "var\(--cta-button-bg, var\(--card-bg\)\)"/);
  });
});
