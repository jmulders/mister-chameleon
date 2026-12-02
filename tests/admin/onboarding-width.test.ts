/** The New Tenant theme step uses the page width instead of a 896px column. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("onboarding theme step uses the page width", () => {
  const src = readFileSync("app/admin/onboarding/OnboardingForm.tsx", "utf8");
  assert.doesNotMatch(src, /max-w-4xl/);
  assert.match(src, /lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6/);
});
