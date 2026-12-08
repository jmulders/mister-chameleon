/**
 * The platform sends its Statamic key to the tenant's CMS address (renders,
 * search, Initialize site). A tenant admin could point that address at a
 * server of their own and receive the key, which writes to every tenant's CMS.
 * Only a platform admin can change the CMS provider or address, or run the
 * Forge deploy that re-points it. (Admin walkthrough, 8 Dec 2026.)
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("CMS address is a platform admin setting", () => {
  it("is refused in the Integrations save for a tenant admin", () => {
    const src = read("app/admin/tenants/[tenantId]/integrations/actions.ts");
    assert.match(src, /Only a platform admin can change the CMS provider or its address\./);
    assert.match(src, /const superAdmin = isSuperAdmin\(session\);/);
  });
  it("keeps the stored provider and address in a tenant admin's Settings save", () => {
    assert.match(read("app/admin/tenants/[tenantId]/actions.ts"), /cms: \{ \.\.\.incoming\.cms, provider: stored\.cms\.provider, statamicBaseUrl: stored\.cms\.statamicBaseUrl \}/);
  });
  it("makes the Forge deploy superadmin-only and checks the deploy hook URL", () => {
    const src = read("app/admin/tenants/[tenantId]/actions.ts");
    const deploy = src.slice(src.indexOf("export async function deployStatamicSiteAction("), src.indexOf("export async function deployStatamicSiteAction(") + 600);
    assert.match(deploy, /await requireSuperAdminAction\(\);/);
    assert.match(src, /if \(url && !isSafeWebhookUrl\(url\)\)/);
    assert.match(read("app/admin/tenants/[tenantId]/setup/page.tsx"), /forgeIsConfigured && adminIsSuper &&/);
  });
});
