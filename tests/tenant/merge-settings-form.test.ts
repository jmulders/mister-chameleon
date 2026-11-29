/**
 * A settings-form save must not wipe design fields the form does not show.
 * Regression: saving tenant settings dropped inheritHostStyle, brandLayer,
 * defaultTokens, defaultEffects and typographyOverrideEnabled.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { mergeFormDesign, keepStoredTopLevel } from "../../tenant/merge-settings-form.ts";

const stored = {
  theme:                     "custom",
  primaryColor:              "#ff6600",
  tokenOverrides:            { primary: "#ff6600" },
  inheritHostStyle:          true,
  typographyOverrideEnabled: true,
  brandLayer:                { name: "x" },
  defaultTokens:             { a: "1" },
  defaultEffects:            { hero: "fade-in" },
} as never;

describe("mergeFormDesign", () => {
  it("keeps every design key the form does not own", () => {
    const out = mergeFormDesign({ theme: "custom" } as never, stored) as unknown as Record<string, unknown>;
    for (const key of ["tokenOverrides", "inheritHostStyle", "typographyOverrideEnabled", "brandLayer", "defaultTokens", "defaultEffects"]) {
      assert.deepEqual(out[key], (stored as Record<string, unknown>)[key], key);
    }
  });

  it("lets the form change and clear its own keys", () => {
    const out = mergeFormDesign({ theme: "bold" } as never, stored) as unknown as Record<string, unknown>;
    assert.equal(out.theme, "bold");
    assert.equal("primaryColor" in out, false, "a cleared colour must stay cleared");
  });

  it("prefers tokenOverrides the payload carries itself", () => {
    const out = mergeFormDesign({ theme: "custom", tokenOverrides: { primary: "#000" } } as never, stored) as unknown as Record<string, unknown>;
    assert.deepEqual(out.tokenOverrides, { primary: "#000" });
  });

  it("passes the payload through when nothing is stored", () => {
    const incoming = { theme: "default" } as never;
    assert.equal(mergeFormDesign(incoming, undefined), incoming);
  });

  it("is what saveTenantAction uses", () => {
    const src = readFileSync(new URL("../../app/admin/tenants/[tenantId]/actions.ts", import.meta.url), "utf8");
    assert.match(src, /design:\s*mergeFormDesign\(incoming\.design, stored\.design\)/);
  });
});

describe("keepStoredTopLevel", () => {
  const storedTenant = {
    tenantId: "acme", name: "Acme", timezone: "Europe/Amsterdam",
    snippet:  { siteKey: "sk_live_x", enabled: true, allowedOrigins: ["acme.nl"] },
    ga4:      { measurementId: "G-X" },
    cms:      { provider: "mock" },
  };

  it("keeps every top-level key the form does not send", () => {
    const out = keepStoredTopLevel({ tenantId: "acme", cms: { provider: "platform" } } as Record<string, unknown>, storedTenant) as Record<string, unknown>;
    assert.deepEqual(out.snippet, storedTenant.snippet);
    assert.deepEqual(out.ga4, storedTenant.ga4);
    assert.deepEqual(out.cms, { provider: "platform" });
  });

  it("treats an omitted form-owned key as cleared", () => {
    const out = keepStoredTopLevel({ tenantId: "acme" } as Record<string, unknown>, storedTenant) as Record<string, unknown>;
    assert.equal("name" in out, false);
    assert.equal("timezone" in out, false);
  });

  it("is applied in saveTenantAction", () => {
    const src = readFileSync(new URL("../../app/admin/tenants/[tenantId]/actions.ts", import.meta.url), "utf8");
    assert.match(src, /\.\.\.keepStoredTopLevel\(incoming, stored\)/);
  });
});
