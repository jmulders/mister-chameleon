/**
 * A mega panel hangs straight under the header bar, at the width of the
 * header's content, without a frame (Frissel feedback, 8 Dec 2026). Before, it
 * dropped from the item with a border round it and hairlines between the
 * columns, and ran off to the right.
 *
 * The component is a .tsx file, which this test runner cannot import, so the
 * checks read the source.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync("components/layout/nav/NavMegaRich.tsx", "utf8");
const panel = (name: string) => src.slice(src.indexOf(`function ${name}(`), src.indexOf("\n}\n", src.indexOf(`function ${name}(`)));

describe("mega panel under the header bar", () => {
  it("is placed by useUnderHeader in both mega panels", () => {
    assert.match(panel("MegaPanel"), /useUnderHeader\(panelRef\)/);
    assert.match(panel("LegacyChildrenPanel"), /useUnderHeader\(panelRef\)/);
  });
  it("spans the header container, centred, from the bottom of the bar, and follows a resize", () => {
    const hook = panel("useUnderHeader");
    assert.match(hook, /closest\("\.mx-auto"\)/);
    assert.match(hook, /box\.left \+ \(box\.width - width\) \/ 2/);
    assert.match(hook, /header\.getBoundingClientRect\(\)\.bottom - rect\.top/);
    assert.match(hook, /addEventListener\("resize", place\)/);
    assert.match(hook, /removeEventListener\("resize", place\)/);
  });
  it("has no frame and no hairlines, and a strip that keeps it open on the way down", () => {
    assert.match(src, /const UNDER_HEADER = cn\(\s*"!border-0 rounded-b-xl rounded-t-none/);
    assert.match(src, /before:h-\[var\(--mega-bridge,0px\)\]/);
    assert.doesNotMatch(panel("LegacyChildrenPanel"), /divide-x/);
  });
});
