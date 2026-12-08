/**
 * Setup buttons that could damage a live site (admin walkthrough, 8 Dec 2026):
 * Initialize site replaced existing Statamic pages with empty blocks, Run again
 * rotated keys and redeployed without asking, and a sitemap build never
 * finished step 4.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("setup safety", () => {
  it("Initialize site keeps existing Statamic pages unless asked to overwrite", () => {
    const src = read("cms/providers/statamic-provider.ts");
    assert.match(src, /if \(contentMode !== "overwrite"\) \{\s*const existing = await this\.client\.fetchEntryBySlug\(PAGES_COLLECTION, pageSlug\)/);
  });
  it("Run again asks first and is hidden for tenant admins", () => {
    const flow = read("components/admin/TenantSetupFlow.tsx");
    assert.match(flow, /if \(envExists && !\(await confirmDialog\(/);
    assert.match(flow, /!canRollout \? \(/);
    assert.match(read("app/admin/tenants/[tenantId]/setup/page.tsx"), /canRollout=\{adminIsSuper\}/);
  });
  it("a sitemap build marks the site initialised", () => {
    assert.match(read("app/admin/tenants/[tenantId]/setup/sitemap-actions.ts"), /siteInitializedAt: tenant\.siteInitializedAt \?\? new Date\(\)\.toISOString\(\)/);
  });
  it("the bare group roots redirect to their first page", () => {
    const cfg = read("next.config.mjs");
    assert.match(cfg, /source: `\$\{t\}\/personalization`, destination: `\$\{t\}\/personalization\/blocks`/);
    assert.match(cfg, /source: `\$\{t\}\/audience`,\s+destination: `\$\{t\}\/audience\/interests`/);
  });
});
