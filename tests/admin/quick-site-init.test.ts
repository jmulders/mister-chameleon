/**
 * Step 4 of the guided setup in one choice (owner, 6 Dec 2026: the Initialize
 * site wizard "is vrij uitgebreid ook. Kan dat makkelijker?"), and copy
 * buttons that also work where the Clipboard API is refused.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { quickPlan } from "../../lib/site-builder/quick-plan.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("quickPlan", () => {
  it("sets up a company site for requests, without an events calendar", () => {
    const p = quickPlan("company", false);
    assert.equal(p.siteType, "corporate");
    assert.equal(p.blueprint, "clean_corporate_saas");
    assert.ok(p.pages.includes("home") && p.pages.includes("contact"));
    assert.ok(!p.pages.some((k) => k.startsWith("event-")));
    assert.deepEqual(p.modules, ["contact_forms", "appointment_booking", "google_maps", "lead_capture"]);
  });

  it("adds the vacancy pages and module for a company site with careers", () => {
    const p = quickPlan("company", true);
    assert.ok(p.pages.includes("vacancies-listing") && p.pages.includes("vacancy-detail"));
    assert.ok(p.modules.includes("vacancy_apply"));
    assert.equal(new Set(p.pages).size, p.pages.length, "no page twice");
  });

  it("sets up a careers site and a blank one", () => {
    const careers = quickPlan("careers", false);
    assert.equal(careers.siteType, "recruitment");
    assert.ok(careers.modules.includes("vacancy_apply"));
    const blank = quickPlan("blank", false);
    assert.equal(blank.blueprint, undefined);
    assert.deepEqual(blank.modules, ["contact_forms"]);
    assert.ok(blank.pages.every((k) => ["home", "about", "contact"].includes(k)));
  });
});

describe("the quick choice in the route", () => {
  it("keeps the design chosen at onboarding: no theme is passed", () => {
    const src = read("components/admin/QuickSiteInit.tsx");
    assert.match(src, /undefined,\s+\/\/ keep the design chosen at onboarding/);
  });

  it("comes first in step 4, with the full wizard folded below it", () => {
    const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");
    const quick = page.indexOf("<QuickSiteInit tenantId={tenantId}");
    const wizard = page.indexOf("Choose the pages and modules yourself");
    assert.ok(quick > 0 && wizard > quick);
  });
});

describe("copy buttons", () => {
  it("fall back to execCommand and select the text when copying is refused", () => {
    const lib = read("lib/client/copy-text.ts");
    assert.match(lib, /document\.execCommand\("copy"\)/);
    const flow = read("components/admin/TenantSetupFlow.tsx");
    assert.match(flow, /const ok = await copyText\(value\);/);
    assert.match(flow, /if \(!ok\) selectText\(codeRef\.current\);/);
    assert.doesNotMatch(flow, /navigator\.clipboard/);
  });
});

describe("one run at a time (owner, 6 Dec 2026: pages created three times)", () => {
  it("ignores a second click while a run is going", () => {
    const quick = read("components/admin/QuickSiteInit.tsx");
    assert.match(quick, /if \(running\.current\) return;\s+running\.current = true;/);
    assert.match(quick, /\} finally \{\s+running\.current = false;/);
  });
});
