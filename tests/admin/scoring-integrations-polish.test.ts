/**
 * Owner feedback 9 Dec 2026: a saved scoring rule did not show up until a
 * reload, the preset card crammed its text to the left, the Integrations page
 * asked for the CMS again, and the calendar card did not say what is connected.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const scoring = read("app/admin/tenants/[tenantId]/audience/scoring/_components/BehaviorAdminClient.tsx");

test("saving a scoring rule or a sequence refreshes the list", () => {
  assert.match(scoring, /setRules\(await getScoringRulesAction\(tenantId\)\);\s*setEditing\(null\);/);
  assert.match(scoring, /setPatterns\(await getSequencePatternsAction\(tenantId\)\);\s*setEditing\(null\);/);
});

test("the preset card uses the full width", () => {
  assert.doesNotMatch(scoring, /mb-4 max-w-lg/);
  assert.match(scoring, /lg:grid-cols-3 xl:grid-cols-4/);
});

test("Integrations shows the CMS as a summary that opens on Change", () => {
  const src = read("app/admin/tenants/[tenantId]/integrations/_components/TenantIntegrationsClient.tsx");
  assert.match(src, /useState\(false\)/);
  assert.match(src, /\{!cmsOpen \? \(/);
  assert.match(src, /data-testid="integrations-cms-summary"/);
  assert.match(src, /Chosen in\{" "\}/);
});

test("the calendar card says what is connected", () => {
  const page = read("app/admin/tenants/[tenantId]/integrations/page.tsx");
  assert.match(page, /data-testid="integrations-calendar-status"/);
  assert.match(page, /calendarOn = Boolean\(rawTenant\.calendar\?\.enabled && rawTenant\.calendar\?\.calendarId\?\.trim\(\)\)/);
  assert.match(page, /bookings use the platform calendar/);
});
