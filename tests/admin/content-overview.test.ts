/**
 * Content was mostly "the pages are in Statamic" and a lone button to the
 * adaptive blocks (owner, 8 Dec 2026: "wat geeft deze pagina nou voor
 * extra's"). Now an overview: one card per kind of content with how much
 * there is, and the CMS in one status line.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page    = readFileSync("app/admin/tenants/[tenantId]/content/page.tsx", "utf8");
const counter = readFileSync("lib/admin/content-overview.ts", "utf8");

describe("Content overview", () => {
  it("has a card for pages, forms, e-mails, letters, files and adaptive blocks", () => {
    for (const t of ["Forms", "E-mails", "Letters", "Files", "Adaptive blocks"]) assert.match(page, new RegExp(`title: "${t}"`));
    assert.match(page, /const cards: OverviewCard\[\] = \[\s*pagesCard,/);
    assert.match(page, /data-testid="content-overview"/);
  });

  it("counts Statamic pages from the CMS, and says so for a customer's own site", () => {
    assert.match(page, /!embed && cmsProvider === "statamic" && tenantStatamicUrl \? listStatamicPageSlugs\(tenantStatamicUrl\)/);
  });

  it("shows the CMS in one status line and drops the moved-blocks card and footer", () => {
    assert.match(page, /data-testid="content-cms-status"/);
    assert.doesNotMatch(page, /is now managed on its own page|Footer note|Your content editing environment/);
  });

  it("counts letter campaigns, letters and scans for the tenant, best-effort", () => {
    assert.match(page, /href: `\$\{base\}\/content\/letters`/);
    assert.match(page, /value: fmt\(counts\.letterCampaigns\)/);
    assert.match(counter, /from\("abm_campaigns"\)\.select\("id", \{ count: "exact", head: true \}\)\.eq\("tenant_id", tenantId\)/);
    assert.match(counter, /from\("abm_campaign_recipients"\)[^\n]*\.not\("first_scan_at", "is", null\)/);
    assert.match(counter, /r\.error \? null : r\.count \?\? 0/);
  });

  it("shows no number for a count that could not be read", () => {
    assert.match(page, /n === null \? "–"/);
    assert.match(counter, /\.then\(\(r\) => \(r\.ok \? r\.data\.total : null\)\)/);
    assert.match(counter, /\.then\(\(r\) => \(r\.error \? null : r\.count \?\? 0\)\)/);
  });
});
