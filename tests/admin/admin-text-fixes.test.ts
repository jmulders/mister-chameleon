/**
 * Admin texts found in the 2 Dec 2026 walkthrough of statamic's tabs.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { EMPTY_STATES } from "../../billing/copy.ts";

describe("admin text fixes", () => {
  it("usage shows 'no credits used' when enrichments ran without cost, not 'no enrichments have run'", () => {
    assert.ok(EMPTY_STATES.no_credits_used);
    const dash = readFileSync("app/admin/tenants/[tenantId]/billing/_components/BillingDashboard.tsx", "utf8");
    assert.match(dash, /enrichmentUsageSummary\.some\(\(r\) => r\.call_count > 0\) \? EMPTY_STATES\.no_credits_used : EMPTY_STATES\.no_usage/);
  });

  it("the HubSpot test button and its message are in English, like the rest of the admin", () => {
    const src = readFileSync("app/admin/tenants/[tenantId]/audience/leads/_components/LeadCrmSettings.tsx", "utf8");
    assert.doesNotMatch(src, /Test verbinding|Verbonden|aangemaakt/);
    assert.match(src, /Test connection/);
  });

  it("rule firings shows the last day in the admin locale and zone, without the stray comma", () => {
    const src = readFileSync("app/admin/tenants/[tenantId]/rules/_components/RuleFireStatsPanel.tsx", "utf8");
    assert.doesNotMatch(src, /"en-US"/);
    assert.doesNotMatch(src, /\.split\(" "\)\[0\]/);
    assert.match(src, /timeZone: ADMIN_TIME_ZONE/);
  });

  it("the allowed-origins example is a neutral domain, not a customer's", () => {
    const src = readFileSync("app/admin/tenants/[tenantId]/snippet/_components/SnippetOriginsEditor.tsx", "utf8");
    assert.doesNotMatch(src, /nascita/i);
    assert.match(src, /placeholder="example\.com"/);
  });
});
