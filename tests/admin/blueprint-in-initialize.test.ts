/**
 * The blueprint choice lives in Setup › Initialize the site (owner, 9 Dec
 * 2026), not in the Content menu. And it now does something: the quick run
 * passed the key, but without intake data the server skipped it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("Initialize site offers an industry setup and applies it without pages or theme", () => {
  const src = read("components/admin/QuickSiteInit.tsx");
  assert.match(src, /data-testid="quick-init-blueprint"/);
  assert.match(src, /applyBlueprint\(\{ tenantId, blueprintKey, applyTheme: false, skipPages: true \}\)/);
  assert.match(src, /setBlueprintKey\(QUICK_KINDS\[k\]\.blueprint \?\? ""\)/, "the kind of site picks its default");
});

test("applyBlueprint can leave pages alone", () => {
  const src = read("blueprints/apply-blueprint.ts");
  assert.match(src, /skipPages = false \} = options/);
  assert.match(src, /if \(skipPages\) \{/);
});

test("Setup passes the blueprints; the Content menu no longer lists them", () => {
  assert.match(read("app/admin/tenants/[tenantId]/setup/page.tsx"), /blueprintChoices = ALL_BLUEPRINTS\.map/);
  assert.doesNotMatch(read("components/admin/TenantSubNav.tsx"), /label: "Blueprints"/);
  assert.match(read("app/admin/tenants/[tenantId]/content/blueprints/page.tsx"), /← Setup/);
});
