/**
 * Setup step 4 said "3 of 5 pages are not in Statamic: about, news, jobs" on
 * frissel (8-12-2026). The list came from the templates of an earlier
 * Initialize run, while the site's Dutch pages were built in the CMS repo.
 * Step 4 now checks the pages the last build actually wrote, and for a site
 * built another way only that the CMS has pages.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sitemapSlugs, missingPageSlugs } from "../../lib/site-builder/expected-pages.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("sitemap slugs", () => {
  it("takes the last path segment and maps / to home", () => {
    assert.deepEqual(sitemapSlugs(["/", "/diensten", "/diensten/installatie", "/over-ons"]), ["home", "diensten", "installatie", "over-ons"]);
  });
  it("lists a slug once", () => {
    assert.deepEqual(sitemapSlugs(["/a/x", "/b/x"]), ["x"]);
  });
  it("feeds the missing-page check", () => {
    assert.deepEqual(missingPageSlugs(sitemapSlugs(["/", "/over-ons"]), ["home", "over-ons", "contact"]), []);
  });
});

describe("step 4 checks what was written", () => {
  it("both builds record their slugs", () => {
    assert.match(read("app/admin/tenants/[tenantId]/actions.ts"), /siteInitializedSlugs: \(await import\("@\/lib\/site-builder\/expected-pages"\)\)\.expectedPageSlugs\(/);
    assert.match(read("app/admin/tenants/[tenantId]/setup/sitemap-actions.ts"), /siteInitializedSlugs: sitemapSlugs\(sitemap\.pages\.map\(\(p\) => p\.path\)\)/);
  });
  it("the setup page uses the recorded list, not the templates", () => {
    const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");
    assert.match(page, /const recorded = tenant\.siteInitializedSlugs;/);
    assert.doesNotMatch(page, /expectedPageSlugs\(tenant\.selectedTemplates/);
  });
});
