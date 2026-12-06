/**
 * "Refresh CMS cache" expires every shared layer that holds a tenant's CMS
 * content, so a CMS deploy shows up without waiting out each cache in turn.
 *
 * Reads the source: the action needs an admin session and the Next.js cache.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const action   = strip(readFileSync("app/admin/tenants/[tenantId]/content/status/cache-actions.ts", "utf8"));
const provider = strip(readFileSync("cms/providers/cached-cms-provider.ts", "utf8"));
const client   = strip(readFileSync("cms/providers/statamic-client.ts", "utf8"));
const rules    = strip(readFileSync("decision/rules/load-tenant-rules.ts", "utf8"));
const page     = strip(readFileSync("app/admin/tenants/[tenantId]/content/status/page.tsx", "utf8"));

describe("admin: refresh CMS cache", () => {
  it("checks tenant access before anything else", () => {
    const body = action.slice(action.indexOf("export async function refreshTenantCmsCacheAction"));
    assert.ok(body.indexOf("await requireTenantAction(tenantId)") > 0);
    assert.ok(body.indexOf("await requireTenantAction(tenantId)") < body.indexOf("updateTag("));
  });

  it("expires the CMS fetches, the site settings and the tenant's rules at once", () => {
    assert.match(action, /\[STATAMIC_CACHE_TAG, SITE_SETTINGS_CACHE_TAG, tenantRulesCacheTag\(tenantId\)\]/);
    // updateTag, not revalidateTag: revalidateTag lets the next request still
    // get the stale value while it refetches.
    assert.match(action, /updateTag\(tag\)/);
    assert.doesNotMatch(action, /revalidateTag\(/);
  });

  it("uses the same tags as the caches it clears", () => {
    assert.match(provider, /tags: \[SITE_SETTINGS_CACHE_TAG\]/);
    assert.match(client,   /tags:\s+\[STATAMIC_CACHE_TAG\]/);
    assert.match(rules,    /tags: \[tenantRulesCacheTag\(tenantId\)\]/);
  });

  it("clears this server's in-memory copy too", () => {
    assert.match(action, /handleInvalidation\(\{ type: "tenant-config-changed", tenantId \}\)/);
  });

  it("is on the content status page", () => {
    assert.match(page, /<RefreshCmsCacheButton tenantId=\{tenantId\} \/>/);
  });
});
