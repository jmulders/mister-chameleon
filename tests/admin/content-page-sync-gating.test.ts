/**
 * Content → CMS offers Sync / repair and the seed only for Sanity and
 * Storyblok. On a Statamic tenant the old sync rewrote the home page with
 * empty anchors; mock has nothing to sync and platform CMS cannot provision.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("app/admin/tenants/[tenantId]/content/page.tsx", "utf8");

describe("content page sync", () => {
  it("is offered for Sanity and Storyblok only", () => {
    assert.match(page, /const syncAvailable = cmsProvider === "sanity" \|\| cmsProvider === "storyblok";/);
    assert.match(page, /\{syncAvailable && \(\s*<a\s+href="#cms-sync"/);
    assert.match(page, /\{syncAvailable \? \(\s*<div id="cms-sync"/);
  });
  it("points a Statamic tenant to Setup and Refresh CMS cache instead", () => {
    assert.match(page, /cmsProvider === "statamic" && !embed \? \(/);
    assert.match(page, /press <span className="font-medium">Refresh CMS cache<\/span>/);
  });
});
