/**
 * The one-click Statamic rollout seeds the site's content itself, so it must
 * record that as the CMS provisioning. Without cmsProvisionedAt the CMS tab
 * says "Not yet provisioned, sync below", and Sync CMS would overwrite the
 * seeded home page with the platform's slim starter page.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const actions = readFileSync("app/admin/tenants/[tenantId]/actions.ts", "utf8");

function rolloutSource(): string {
  const start = actions.indexOf("export async function provisionTenantSiteAction(");
  assert.ok(start > 0, "provisionTenantSiteAction not found");
  const next = actions.indexOf("\nexport async function ", start + 1);
  return actions.slice(start, next === -1 ? undefined : next);
}

describe("one-click rollout marks the CMS as provisioned", () => {
  it("stamps only after a successful seed", () => {
    const src = rolloutSource();
    assert.match(src, /if \(seeded\.ok\) cmsProvisionedAt = new Date\(\)\.toISOString\(\);/);
  });

  it("saves the stamp with the CMS URL", () => {
    const src = rolloutSource();
    assert.match(src, /statamicBaseUrl: cmsBaseUrl[\s\S]{0,200}\.\.\.\(cmsProvisionedAt \? \{ cmsProvisionedAt \} : \{\}\)/);
  });

  it("saves the stamp when Ploi has not assigned a host yet", () => {
    const src = rolloutSource();
    const pending = src.indexOf('status: "host-pending"');
    assert.ok(pending > 0);
    const before = src.slice(Math.max(0, pending - 1200), pending);
    assert.match(before, /if \(cmsProvisionedAt \|\| applied\.applicationId\) await saveTenant\(\{ \.\.\.tenant, \.\.\.\(cmsProvisionedAt \? \{ cmsProvisionedAt \} : \{\}\), \.\.\.deployId \}\);/);
  });
});
