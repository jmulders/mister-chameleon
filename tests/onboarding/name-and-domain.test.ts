/**
 * Onboarding keeps the name and website the operator entered, and the setup
 * checklist reads the stored domain. Found on 2 Dec 2026: tenant uitwerkplek
 * had no name and no domain after onboarding, and statamic's checklist said
 * "Primary website URL set" was open although misterchameleon.nl was stored.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { onboardingInputToTenantSettings } from "../../onboarding/tenant-setup.ts";
import { getTenantReadiness } from "../../onboarding/readiness.ts";

const input = {
  tenantId:    "uitwerkplek",
  tenantName:  " Uitwerkplek ",
  websiteUrl:  "https://www.uitwerkplek.nl/over?x=1",
  packageKey:  "pro",
  cmsProvider: "platform",
  themePreset: "default",
} as const;

describe("onboarding keeps name and domain", () => {
  it("stores the trimmed name and the bare hostname", () => {
    const s = onboardingInputToTenantSettings(input as never);
    assert.equal(s.name, "Uitwerkplek");
    assert.equal(s.primaryDomain, "www.uitwerkplek.nl");
  });
});

describe("setup readiness reads the stored domain", () => {
  const url = (t: object, opts?: { websiteUrl?: string }) =>
    getTenantReadiness(t as never, opts).checks.find((c) => c.id === "website-url")!;
  const base = onboardingInputToTenantSettings(input as never);

  it("passes on the tenant's primaryDomain without a websiteUrl option", () => {
    assert.equal(url({ ...base, primaryDomain: "misterchameleon.nl" }).passed, true);
  });

  it("stays open, with a hint to Settings, when no domain is stored", () => {
    const { primaryDomain: _drop, ...noDomain } = base;
    const c = url(noDomain);
    assert.equal(c.passed, false);
    assert.match(c.hint ?? "", /Settings → Identity/);
    assert.doesNotMatch(c.hint ?? "", /resolve-tenant/);
  });

  it("an explicit websiteUrl still wins", () => {
    assert.equal(url({ ...base, primaryDomain: "" }, { websiteUrl: "acme.com" }).passed, true);
  });
});
