/** The New Tenant theme step uses the page width instead of a 896px column. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("onboarding theme step uses the page width", () => {
  const src = readFileSync("app/admin/onboarding/OnboardingForm.tsx", "utf8");
  assert.doesNotMatch(src, /max-w-4xl/);
  // The wide card grid belonged to the older themes, removed on 6 Dec 2026;
  // the theme step is the full-width preset gallery now.
  assert.match(src, /<PresetGallery onSelect=\{selectGalleryPreset\}/);
});
