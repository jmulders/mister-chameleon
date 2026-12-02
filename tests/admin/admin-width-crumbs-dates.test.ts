/**
 * Admin walk-through of tenant statamic (owner, 2 Dec 2026):
 * - pages use the available width instead of stopping at max-w-4xl / 6xl,
 * - the Personalization and Audience crumbs no longer link to a 404,
 * - three pages failed hydration (React #418) on dates formatted in the
 *   server's UTC and the browser's local time.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { crumbHref, crumbHasNoPage } from "../../lib/admin/breadcrumbs.ts";

function* pages(dir: string): Generator<string> {
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) yield* pages(p);
    else if (e === "page.tsx") yield p;
  }
}

describe("admin pages use the available width", () => {
  it("no page wrapper is capped at max-w-4xl or max-w-6xl (docs keep a reading column)", () => {
    const capped = [...pages("app/admin")]
      .filter((f) => !f.includes(`${path.sep}platform${path.sep}docs`))
      .filter((f) => /className="p-4 sm:p-8 max-w-(4xl|6xl)/.test(readFileSync(f, "utf8")));
    assert.deepEqual(capped, []);
  });
});

describe("breadcrumbs", () => {
  const parts = (p: string) => p.split("/").filter(Boolean);
  it("tenant sections without a page point at their first sub-tab", () => {
    assert.equal(crumbHref(parts("/admin/tenants/statamic/personalization/blocks"), 3), "/admin/tenants/statamic/personalization/blocks");
    assert.equal(crumbHref(parts("/admin/tenants/statamic/audience/segments"), 3), "/admin/tenants/statamic/audience/interests");
  });
  it("other crumbs are the plain path", () => {
    assert.equal(crumbHref(parts("/admin/tenants/statamic/rules/attributes"), 3), "/admin/tenants/statamic/rules");
    assert.equal(crumbHref(parts("/admin/platform/integrations"), 1), "/admin/platform");
  });
  it("/admin/platform has no page, so its crumb is plain text (owner, 2 Dec 2026: it linked to a 404)", () => {
    assert.equal(crumbHasNoPage(parts("/admin/platform/integrations"), 1), true);
    assert.equal(crumbHasNoPage(parts("/admin/platform/integrations"), 2), false);
    assert.equal(crumbHasNoPage(parts("/admin/tenants/statamic/rules"), 1), false);
  });
});

describe("dates render the same on server and browser", () => {
  for (const f of [
    "app/admin/tenants/[tenantId]/snippet/_components/SnippetPageClient.tsx",
    "app/admin/tenants/[tenantId]/audience/retargeting/_components/AdSyncClient.tsx",
    "app/admin/tenants/[tenantId]/content/forms/submissions/_components/SubmissionsClient.tsx",
  ]) {
    it(path.basename(f), () => assert.match(readFileSync(f, "utf8"), /timeZone: ADMIN_TIME_ZONE/));
  }
});
