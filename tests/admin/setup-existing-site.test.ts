/**
 * The guided Setup route on a tenant that already has a live site (the Mister
 * Chameleon site itself, tenant `statamic`): step 2 must not rebuild its CMS,
 * step 3 must check its own domain, and step 4 counts content set up earlier.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rolloutReuseConflict, demoNaming } from "@/lib/provisioning/cms-provisioner";

const read = (p: string) => readFileSync(p, "utf8");

describe("rolloutReuseConflict", () => {
  const appName = demoNaming("statamic", "mister-chameleon-cms").appName;

  it("refuses a CMS that runs outside the app the button builds", () => {
    const reason = rolloutReuseConflict({ appName, statamicBaseUrl: "https://cms.misterchameleon.nl" });
    assert.ok(reason);
    assert.match(reason!, /cms\.misterchameleon\.nl/);
    assert.match(reason!, /mc-cms-statamic/);
  });

  it("allows the app's own Ploi host, so Run again keeps working", () => {
    const frissel = demoNaming("frissel", "mister-chameleon-cms").appName;
    assert.equal(rolloutReuseConflict({ appName: frissel, statamicBaseUrl: "https://mc-cms-frissel-5fmdwgbk.ams1-t.preview.ploi.it/" }), null);
  });

  it("allows a tenant without a CMS yet", () => {
    assert.equal(rolloutReuseConflict({ appName, statamicBaseUrl: null }), null);
    assert.equal(rolloutReuseConflict({ appName, statamicBaseUrl: "  " }), null);
  });

  it("does not let a longer app name pass as a prefix match", () => {
    // mc-cms-statamic must not accept mc-cms-statamic2-… as its own host.
    assert.ok(rolloutReuseConflict({ appName, statamicBaseUrl: "https://mc-cms-statamicx.example.com" }));
  });
});

describe("the rollout action checks before it creates anything", () => {
  it("returns the conflict right after loading an existing tenant", () => {
    const src = read("app/admin/tenants/[tenantId]/actions.ts");
    const start = src.indexOf("let tenant = await getTenantById(tenantId);");
    const repo = src.indexOf("generateRepoFromTemplate({", start);
    const guard = src.indexOf("if (conflict) return { ok: false, error: conflict };", start);
    assert.ok(start > 0 && guard > start && guard < repo, "guard must sit between loading the tenant and making the repo");
  });
});

describe("Setup page on an existing site", () => {
  const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");
  const flow = read("components/admin/TenantSetupFlow.tsx");

  it("falls back to the tenant's own domain, www first, before the demo host", () => {
    assert.match(page, /initialDomains\.find\(\(d\) => d\.is_primary\) \?\?\s*(\/\/[^\n]*\n\s*)*initialDomains\.find\(\(d\) => d\.hostname\.startsWith\("www\."\)\) \?\?\s*initialDomains\[0\] \?\?/);
  });

  it("hides Run again when the rollout is blocked", () => {
    assert.match(page, /rolloutBlocked=\{rolloutBlocked\}/);
    assert.match(flow, /\{rolloutBlocked \? \(/);
  });

  it("counts content set up by the rollout or Sync CMS as done", () => {
    assert.match(page, /cmsProvisionedAt=\{tenant\.cmsProvisionedAt \?\? null\}/);
    assert.match(flow, /const setUpElsewhere = !siteInitializedAt && Boolean\(cmsProvisionedAt\);/);
    assert.match(flow, /\|\| setUpElsewhere;/);
  });
});
