/**
 * Setting up a new site follows one route (owner, 6 Dec 2026: "de volgorde
 * waarin je een site aanmaakt en deployed voelt niet als logisch").
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("the rollout for an existing tenant", () => {
  const actions = read("app/admin/tenants/[tenantId]/actions.ts");

  it("has an action that rolls out for this tenant, starting from the neutral starter", () => {
    assert.match(actions, /export async function rolloutTenantSiteAction\(\s*tenantId: string,/);
    assert.match(actions, /provisionTenantSiteAction\("", \{ tenantId, mode: opts\?\.mode \?\? "vanilla" \}\)/);
  });

  it("never creates a tenant when given an id", () => {
    assert.match(actions, /const tenantId = existingId \|\| provisioningSlug\(trimmed\);/);
    assert.match(actions, /\} else if \(existingId\) \{\s*return \{ ok: false, error: `Tenant "\$\{existingId\}" not found\.` \};/);
  });
});

describe("the Setup page", () => {
  const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");

  it("puts the guided route first on a Statamic tenant, with the wizard inside it", () => {
    assert.match(page, /\{showDeployPanel && \(\s*<TenantSetupFlow/);
    // Step 4: the quick choice, with the full wizard folded below it (6 Dec 2026).
    const flowStart = page.indexOf("<TenantSetupFlow");
    const flowEnd   = page.indexOf("</TenantSetupFlow>");
    const inside    = page.slice(flowStart, flowEnd);
    assert.match(inside, /<QuickSiteInit tenantId=\{tenantId\}/);
    assert.match(inside, /<CreateSitePanel tenantId=\{tenantId\} siteInitializedAt=\{tenant\.siteInitializedAt\} \/>/);
  });

  it("folds everything else away and drops the old repo + Ploi button", () => {
    assert.match(page, /<OtherSettings folded=\{showDeployPanel \|\| embed\} embed=\{embed\}>/);
    assert.doesNotMatch(page, /TenantProvisionCard/);
  });
});

describe("the route", () => {
  const flow = read("components/admin/TenantSetupFlow.tsx");

  it("has the five steps in order", () => {
    const titles = ["Tenant created", "Statamic environment", "DNS", "Initialize the site", "Open the site"];
    const at = titles.map((t) => flow.indexOf(`title="${t}"`));
    assert.ok(at.every((i) => i > 0), "every step is there");
    assert.deepEqual([...at].sort((a, b) => a - b), at, "in this order");
  });

  it("opens DNS and the wizard only once the environment is ready", () => {
    // DNS only needs the environment to exist; the wizard needs a CMS that can take pages.
    assert.match(flow, /title="DNS"\s+state=\{state\(dnsReady, envExists\)\}/);
    assert.match(flow, /title="Initialize the site"\s+state=\{state\(siteReady, envReady\)\}/);
  });
});

describe("onboarding", () => {
  const form = read("app/admin/onboarding/OnboardingForm.tsx");

  it("offers only the design presets, not the older themes", () => {
    assert.doesNotMatch(form, /Other starting themes/);
    assert.doesNotMatch(form, /The older curated themes and the platform defaults/);
  });

  it("sends a new Statamic tenant on to the route", () => {
    assert.match(form, /isStatamic \? `\/admin\/tenants\/\$\{tenantId\}\/setup`/);
    assert.match(form, /"Set up the site →"/);
  });
});
