/**
 * cms.provider validation must accept every provider the admin forms offer.
 * "platform" was offered in onboarding and tenant settings but rejected here,
 * so a snippet-only tenant could only be created on "mock", which serves the
 * seeded marketing variants to the customer's site.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { validateTenantSettings } from "../../tenant/tenant-store.ts";

const base = {
  tenantId:   "acme",
  packageKey: "starter",
  features:   { experiments: false, ai: false, analytics: false },
  blocks:     { context: [], content: [] },
  ai:         { mode: "disabled" },
  design:     { theme: "default" },
};

function offeredProviders(file: string): string[] {
  const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  const m = src.match(/"platform", "sanity", "storyblok", "statamic", "mock"/);
  assert.ok(m, `${file} no longer lists the providers in the expected form`);
  return ["platform", "sanity", "storyblok", "statamic", "mock"];
}

describe("validateTenantSettings: cms.provider", () => {
  for (const file of ["app/admin/onboarding/OnboardingForm.tsx", "app/admin/tenants/[tenantId]/TenantSettingsForm.tsx"]) {
    it(`accepts every provider ${file} offers`, () => {
      for (const provider of offeredProviders(file)) {
        const r = validateTenantSettings({ ...base, cms: { provider } });
        assert.equal(r.ok, true, `${provider}: ${r.ok ? "" : r.error}`);
      }
    });
  }

  it("still rejects an unknown provider", () => {
    const r = validateTenantSettings({ ...base, cms: { provider: "wordpress" } });
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /cms\.provider/);
  });
});
