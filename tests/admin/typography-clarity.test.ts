/**
 * Typography asked people to pick three base families and then map them to
 * four roles, in "CSS font stack" wording, behind a switch "Override
 * typography" (owner, 8 and 9 Dec 2026). Now: theme fonts or my own fonts,
 * then Headings and Text, the rest under Advanced.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page   = readFileSync("app/admin/tenants/[tenantId]/design/_components/DesignPageClient.tsx", "utf8");
const editor = readFileSync("components/admin/DesignTokenEditor.tsx", "utf8");

describe("typography: the choice", () => {
  it("is a two-way choice that saves at once, not a switch", () => {
    assert.match(page, /role="radiogroup" aria-label="Fonts"/);
    assert.match(page, /\[\[false, "Theme fonts"\], \[true, "My own fonts"\]\]/);
    assert.match(page, /onClick=\{\(\) => \{ if \(!active\) handleToggle\(\); \}\}/);
    assert.doesNotMatch(page, /Override typography/);
  });
});

describe("typography: the editor", () => {
  const section = editor.slice(editor.indexOf('{show("typography") && <div>'), editor.indexOf("{/* ── Radius"));

  it("puts Headings, then Text, then the sizes, and folds the rest", () => {
    const h = section.indexOf('label="Headings"'), t = section.indexOf('label="Text: paragraphs, buttons and menus"');
    const size = section.indexOf('label="Text size"'), adv = section.indexOf('data-testid="typography-advanced"');
    const serif = section.indexOf('label="Font serif');
    assert.ok(h > 0 && t > h && size > t && adv > size && serif > adv);
  });

  it("offers sans fonts for headings too", () => {
    assert.match(section, /fonts=\{\[\.\.\.SANS_SERIF_FONTS, \.\.\.SERIF_FONTS, \.\.\.DISPLAY_FONTS\]\}/);
  });

  it("speaks plainly and saves as Save fonts on this tab", () => {
    assert.doesNotMatch(section, /Font role mapping|CSS font stack|semantic role|woff2\/woff/);
    assert.match(editor, /visibleSections\[0\] === "typography" \? "Save fonts" : "Save tokens"/);
  });
});
