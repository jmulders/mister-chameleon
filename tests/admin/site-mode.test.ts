/**
 * Site mode per tenant (owner, 8 Dec 2026): a customer can let the platform
 * host the site, keep their own site and only add adaptive blocks (snippet or
 * Statamic add-on), or use the platform's own CMS. The menu and Setup follow
 * the choice: Pages was confusing on a Statamic site, and rollout steps make no
 * sense for an existing site that only wants blocks.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveSiteMode, hiddenNavItems, isSiteMode, SITE_MODES } from "@/lib/site-mode";

const read = (p: string) => readFileSync(p, "utf8");

describe("resolveSiteMode", () => {
  it("uses the stored choice", () => {
    assert.equal(resolveSiteMode({ siteMode: "embed", cms: { provider: "statamic" } } as never), "embed");
    assert.equal(resolveSiteMode({ siteMode: "hosted", cms: { provider: "platform" } } as never), "hosted");
  });

  it("derives platform-cms from the platform CMS and hosted from anything else", () => {
    assert.equal(resolveSiteMode({ cms: { provider: "platform" } } as never), "platform-cms");
    assert.equal(resolveSiteMode({ cms: { provider: "statamic" } } as never), "hosted");
    assert.equal(resolveSiteMode(null), "hosted");
  });

  it("ignores an unknown stored value", () => {
    assert.equal(resolveSiteMode({ siteMode: "nonsense", cms: { provider: "statamic" } } as never), "hosted");
    assert.equal(isSiteMode("nonsense"), false);
    assert.deepEqual([...SITE_MODES], ["hosted", "embed", "platform-cms"]);
  });
});

describe("hiddenNavItems", () => {
  it("hides Pages for a hosted site whose pages live in its CMS", () => {
    assert.ok(hiddenNavItems("hosted").has("content/Pages"));
    assert.ok(!hiddenNavItems("hosted").has("design/Layout"));
  });

  it("hides pages, layout and theme switching for an own site with blocks only", () => {
    const h = hiddenNavItems("embed");
    for (const item of ["content/Pages", "design/Layout", "design/Theme switching"]) assert.ok(h.has(item), item);
    for (const item of ["design/Block styles", "personalization/Adaptive blocks", "platform/Snippet"]) assert.ok(!h.has(item), item);
  });

  it("hides nothing on the platform CMS", () => {
    assert.equal(hiddenNavItems("platform-cms").size, 0);
  });
});

describe("wiring", () => {
  it("the nav filters on group/label from the mode", () => {
    const nav = read("components/admin/TenantSubNav.tsx");
    assert.match(nav, /hiddenNavItems\(siteMode \?\? \(platformCms \? "platform-cms" : "hosted"\)\)/);
    assert.match(nav, /!hidden\.has\(`\$\{g\.key\}\/\$\{it\.label\}`\)/);
    assert.match(read("app/admin/tenants/[tenantId]/layout.tsx"), /siteMode=\{siteMode\}/);
  });

  it("Setup shows the picker, and the three steps instead of the rollout for an own site", () => {
    const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");
    assert.match(page, /<SiteModePicker tenantId=\{tenantId\} mode=\{siteMode\}/);
    assert.match(page, /showDeployPanel\s+= !embed && tenant\.cms\?\.provider === "statamic"/);
    assert.match(page, /\{embed && \(\s*<EmbedSetupFlow/);
    assert.match(page, /\{!embed && \(<>/);
  });

  it("the embed flow has the snippet, the add-on, the domain and the first blocks", () => {
    const flow = read("components/admin/EmbedSetupFlow.tsx");
    assert.match(flow, /composer require mister-chameleon\/statamic/);
    assert.match(flow, /php please mc:install/);
    assert.match(flow, /<SnippetOriginsEditor/);
    assert.match(flow, /personalization\/blocks/);
    // The key is public but is not shown in full in the admin.
    assert.match(flow, /maskKey\(siteKey\)/);
  });

  it("the save action checks access and the value", () => {
    const action = read("app/admin/tenants/[tenantId]/setup/site-mode-actions.ts");
    assert.match(action, /^"use server";/);
    assert.match(action, /await requireTenantAction\(tenantId\);\s*if \(!isSiteMode\(mode\)\)/);
  });
});
