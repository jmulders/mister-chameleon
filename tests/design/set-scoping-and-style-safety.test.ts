/**
 * Two holes from the admin walkthrough (8 Dec 2026):
 * - token and effect sets were updated and deleted by id only, so a tenant
 *   admin could edit or delete another tenant's (or a platform-wide) set;
 * - tenant CSS values reached inline <style> blocks unescaped, so a value like
 *   `</style><script>` ran on the tenant's public site.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("design set scoping", () => {
  it("updates by id only inside the set's own scope", () => {
    for (const f of ["lib/design-token-sets/design-token-sets-store.ts", "lib/design-effect-sets/effect-sets-store.ts"]) {
      assert.match(read(f), /set\.tenantId \? q\.eq\("tenant_id", set\.tenantId\) : q\.is\("tenant_id", null\)/, f);
    }
  });
  it("deletes within the tenant and applies only own or platform sets", () => {
    assert.match(read("app/admin/tenants/[tenantId]/design/token-set-actions.ts"), /deleteDesignTokenSet\(id, undefined, tenantId\)/);
    assert.match(read("app/admin/tenants/[tenantId]/design/effect-set-actions.ts"), /deleteDesignEffectSet\(id, undefined, tenantId\)/);
    assert.match(read("app/admin/tenants/[tenantId]/design/token-set-actions.ts"), /set\.tenantId !== null && set\.tenantId !== tenantId/);
  });
});

describe("inline style safety", () => {
  it("escapes < in every tenant CSS block of the root layout", () => {
    const layout = read("app/layout.tsx");
    for (const name of ["cssVarBlock", "tokenOverrideCSS", "fontRedirectCSS", "navTypoCSS"]) {
      assert.match(layout, new RegExp(`__html: safeStyleText\\(${name}\\)`), name);
    }
    const fn = /function safeStyleText\(css: string\): string \{\s*return css\.replace\(\/<\/g, "([^"]+)"\);/.exec(layout);
    assert.ok(fn, "safeStyleText");
    const escaped = "a</style><script>x</script>".replace(/</g, fn![1]!.replace(/\\\\/g, "\\"));
    assert.ok(!escaped.includes("<"));
  });
});
