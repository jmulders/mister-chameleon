/**
 * Step 4 of the guided setup is done when the chosen pages are in the CMS,
 * not when Initialize site merely ran (owner, 6 Dec 2026: on frissel the CMS
 * refused every write and step 4 still said Done).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { expectedPageSlugs, missingPageSlugs } from "../../lib/site-builder/expected-pages.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("expectedPageSlugs", () => {
  it("turns frissel's templates into the pages provisionSite writes, without detail templates", () => {
    const slugs = expectedPageSlugs(
      ["home", "about", "contact", "news-listing", "news-detail", "vacancies-listing", "vacancy-detail"],
      "corporate",
    );
    assert.deepEqual(slugs, ["home", "about", "contact", "news", "jobs"]);
  });

  it("is empty without templates", () => {
    assert.deepEqual(expectedPageSlugs([], "corporate"), []);
  });
});

describe("missingPageSlugs", () => {
  it("lists what the CMS does not serve, ignoring case", () => {
    assert.deepEqual(missingPageSlugs(["home", "about", "news"], ["Home", "contact"]), ["about", "news"]);
    assert.deepEqual(missingPageSlugs(["home"], ["home"]), []);
  });
});

describe("the route", () => {
  it("is done only without missing pages, and says which are missing", () => {
    const flow = read("components/admin/TenantSetupFlow.tsx");
    // After Initialize site: done only without missing pages. A site set up
    // another way (rollout seed, Sync CMS) counts too, see setup-existing-site.
    assert.match(flow, /const siteReady = \(Boolean\(siteInitializedAt\) && pagesMissing\.length === 0\) \|\| setUpElsewhere;/);
    assert.match(flow, /pages are not in Statamic: \{pagesMissing\.join\(", "\)\}/);
  });

  it("checks the CMS on the Setup page, past Statamic's API cache", () => {
    const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");
    assert.match(page, /const present  = await listStatamicPageSlugs\(cmsBase\);/);
    const lister = read("lib/statamic/list-page-slugs.ts");
    assert.match(lister, /&_=\$\{Date\.now\(\)\}/);
    assert.match(lister, /cache: "no-store"/);
  });
});
