/**
 * The Content tab's page list and "Missing required pages" warning are about
 * pages kept on the platform. A tenant on an external CMS (statamic) keeps its
 * pages there, so the warning was always shown and pointed at Sync CMS on a
 * live site (owner, 2 Dec 2026).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("app/admin/tenants/[tenantId]/content/page.tsx", "utf8");

describe("content tab: pages only for platform-managed content", () => {
  it("shows the missing-pages warning only for the platform CMS", () => {
    assert.match(page, /\{isPlatformCms && missingRequired\.length > 0 && \(/);
  });

  it("shows the page inventory only for the platform CMS; the Pages card says where pages live", () => {
    assert.match(page, /\{isPlatformCms \? \(\s*<div id="page-inventory"/);
    assert.match(page, /sub:\s+`Written and published in \$\{PROVIDER_LABEL\[cmsProvider\]\}\.`/);
    assert.match(page, /value: "Own site"/);
  });
});
