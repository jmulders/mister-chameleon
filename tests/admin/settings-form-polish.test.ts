/**
 * Admin form polish (owner, 2 Dec 2026): Statamic shows only the field it uses,
 * select arrows have room, and option labels lost their dash-sweep leftovers.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("tenant settings: Statamic", () => {
  const form = read("app/admin/tenants/[tenantId]/TenantSettingsForm.tsx");
  it("does not show the Sanity project/dataset pair for Statamic", () => {
    assert.match(form, /form\.cms\.provider !== "statamic" && \(\s*<div className="grid gap-4 sm:grid-cols-2">/);
  });
  it("asks for the Base URL when it is empty", () => {
    assert.match(form, /Fill in the Base URL of this tenant's CMS below/);
  });
});

describe("admin selects", () => {
  const css = read("app/globals.css");
  it("get a chevron with room, inside the admin only", () => {
    assert.match(css, /\[data-admin\] select:not\(\[multiple\]\):not\(\[size\]\) \{[^}]*appearance: none;[^}]*padding-right: 2\.5rem;/);
    assert.match(read("app/admin/layout.tsx"), /data-admin=""/);
  });
});

describe("option labels", () => {
  it("have no ': … ,' leftovers", () => {
    for (const f of [
      "app/admin/tenants/[tenantId]/ads/_components/AdsClient.tsx",
      "app/admin/tenants/[tenantId]/integrations/_components/TenantIntegrationsClient.tsx",
      "components/scenario/ScenarioControlPanel.tsx",
      "app/admin/tenants/[tenantId]/TenantSettingsForm.tsx",
      "app/admin/pages/[pageId]/ContextSlotsEditor.tsx",
      "app/admin/pages/[pageId]/ContentFlowEditor.tsx",
    ]) {
      assert.doesNotMatch(read(f), /<option value="">: /, f);
    }
  });
});
