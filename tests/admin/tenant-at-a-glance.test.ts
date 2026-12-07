/**
 * The tenant overview's "At a glance" rows say what is true for the tenant.
 *
 * On Frissel (7 Dec 2026) the old snapshot said "Statamic ⚠ Not configured"
 * for a connected CMS (it looked for a Sanity project id) and "6 of 3 active"
 * adaptive slots (the 3 was hard-coded from when there were three).
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  describeAdaptiveSlots, describeAi, describeCms, describePersonalization, themeLabel,
} from "@/components/admin/tenant-status";
import type { TenantSettings } from "@/tenant";

function tenant(over: Record<string, unknown>): TenantSettings {
  return { tenantId: "t", packageKey: "pro", ...over } as unknown as TenantSettings;
}

describe("admin: tenant at a glance", () => {
  it("a Statamic tenant with its own instance is connected, not 'Not configured'", () => {
    const row = describeCms(tenant({ cms: { provider: "statamic", statamicBaseUrl: "https://mc-cms-x.example.it" } }));
    assert.equal(row.badge?.text, "Own instance");
    assert.equal(row.badge?.variant, "success");
    assert.equal(row.sub, "mc-cms-x.example.it");
  });

  it("a Statamic tenant without its own URL reads the shared platform CMS", () => {
    const row = describeCms(tenant({ cms: { provider: "statamic" } }));
    assert.equal(row.badge?.text, "Shared platform CMS");
    assert.notEqual(row.badge?.variant, "warning");
  });

  it("Sanity still keys on the project id", () => {
    assert.equal(describeCms(tenant({ cms: { provider: "sanity", projectId: "abc" } })).badge?.text, "Own project");
  });

  it("counts adaptive slots against what the package allows", () => {
    const six = ["hero", "proof", "cta", "feature", "conversion", "notification"];
    const row = describeAdaptiveSlots(tenant({ blocks: { context: six, content: [] } }));
    assert.equal(row.value, "6 of 6");
    assert.match(row.sub ?? "", /^Hero, Proof, Call to action, Feature, Conversion, Notification$/);
  });

  it("shows AI as one row: off unless the switch and a mode are both on", () => {
    assert.equal(describeAi(tenant({ features: { ai: false }, ai: { mode: "live", liveProvider: { name: "x" } } })).value, "Off");
    assert.equal(describeAi(tenant({ features: { ai: true }, ai: { mode: "disabled" } })).value, "Off");
    const live = describeAi(tenant({ features: { ai: true }, ai: { mode: "live", liveProvider: { name: "anthropic", model: "m" } } }));
    assert.equal(live.value, "Live");
    assert.equal(live.badge?.text, "anthropic / m");
    assert.equal(describeAi(tenant({ packageKey: "starter" })).value, "Not in this package");
  });

  it("personalization: blocks, rules and the master switch", () => {
    assert.equal(
      describePersonalization({ blockCount: 25, activeRules: 10, totalRules: 10, rulesEnabled: true, hasRulesConfig: true }).value,
      "25 blocks, 10 rules",
    );
    const off = describePersonalization({ blockCount: 1, activeRules: 2, totalRules: 3, rulesEnabled: false, hasRulesConfig: true });
    assert.equal(off.value, "1 block, 2 of 3 rules on");
    assert.equal(off.badge?.text, "Rules off");
    assert.equal(
      describePersonalization({ blockCount: 0, activeRules: 0, totalRules: 0, rulesEnabled: true, hasRulesConfig: false }).badge?.text,
      "Platform rules",
    );
  });

  it("names every theme without a hand-kept list", () => {
    assert.equal(themeLabel("modern-saas" as never), "Modern SaaS");
    assert.equal(themeLabel("corporate-b2b-blueprint" as never), "Corporate B2B Blueprint");
    assert.equal(themeLabel(undefined), "Default");
  });

  it("the package reference is folded away, the platform matrix is gone", () => {
    const src = readFileSync("components/admin/TenantStatusPanel.tsx", "utf8");
    assert.match(src, /<details/);
    assert.doesNotMatch(src, /Platform capabilities|of 3 active|Theme presets<\/CapSection>/);
  });
});
