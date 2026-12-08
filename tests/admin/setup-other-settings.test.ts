/**
 * Other settings on a Statamic tenant's Setup page, tidied (owner, 6 Dec 2026):
 * no readiness lists or Finalize next to the guided route, Forge only when it
 * is set up, the manual guide folded, and its key masked on screen.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");

describe("Other settings on a Statamic tenant", () => {
  it("drops the readiness lists and Finalize, which the route covers", () => {
    assert.match(page, /\{!showDeployPanel && !embed && \(\s*<div data-tour="setup-readiness">/);
    assert.match(page, /\{!showDeployPanel && \(\s*<div data-tour="setup-site-builder">/);
    assert.doesNotMatch(page, /<TenantFinalizeCard/);
  });

  it("shows Forge only when Forge is set up", () => {
    assert.match(page, /\{showDeployPanel && forgeIsConfigured && adminIsSuper && \(\s*<StatamicDeployPanel/);
  });

  it("folds the manual guide under Manual setup (fallback)", () => {
    const at = page.indexOf("Manual setup (fallback)");
    const guide = page.indexOf("<StatamicSetupGuide");
    assert.ok(at > 0 && guide > at);
  });
});

describe("the manual guide", () => {
  const guide = read("components/admin/StatamicSetupGuide.tsx");

  it("masks the key on screen, copies the real one", () => {
    assert.match(guide, /const shown    = buildEnv\(siteKey && !revealed \? maskKey\(siteKey\) : realKey\);/);
    assert.match(guide, /if \(await copyText\(envBlock\)\)/);
    assert.match(guide, /\{revealed \? "Hide key" : "Show key"\}/);
  });
});
