/**
 * The CMS credentials card on Setup and Content shows the state in plain words
 * (owner, 2 Dec 2026: the Statamic text explained the mechanism, not what to
 * do), and admin placeholders use a neutral example domain.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("Statamic connection card", () => {
  const panel = read("components/admin/CmsCredentialsPanel.tsx");

  it("says whether the tenant is connected, and to which address", () => {
    assert.match(panel, /data-state="connected"/);
    assert.match(panel, /Connected to its own CMS/);
    assert.match(panel, /data-state="missing"/);
    assert.match(panel, /No CMS address yet/);
  });

  it("keeps the mechanism behind Technical details", () => {
    assert.match(panel, /<summary[^>]*>Technical details<\/summary>/);
    assert.doesNotMatch(panel, /Ploi host/);
  });

  it("both pages pass the stored address", () => {
    assert.match(read("app/admin/tenants/[tenantId]/setup/page.tsx"), /statamicBaseUrl=\{tenant\.cms\?\.statamicBaseUrl \?\? null\}/);
    assert.match(read("app/admin/tenants/[tenantId]/content/page.tsx"), /statamicBaseUrl=\{safeTenant\.cms\?\.statamicBaseUrl \?\? null\}/);
  });
});

describe("no customer domain as an example in the admin", () => {
  it("finalize uses example.com", () => {
    assert.match(read("components/admin/TenantFinalizeCard.tsx"), /placeholder="example\.com"/);
    assert.doesNotMatch(read("components/admin/TenantFinalizeCard.tsx"), /steunles/);
    assert.match(read("app/admin/tenants/[tenantId]/actions.ts"), /e\.g\. example\.com\./);
  });
});
