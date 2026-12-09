/**
 * Setup names the house style that is in use (owner, 9 Dec 2026): the preset
 * the look came from, linking to that preset's card in Design, and the logos
 * and favicon the site shows.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DESIGN_PRESET_GALLERY, findActiveDesignPreset, designPresetHref, presetCardId, getDesignPreset,
} from "@/tenant/design-presets-gallery";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the applied preset is found from the stored primary colour, case-insensitively", () => {
  const mc = getDesignPreset("mister-chameleon");
  assert.ok(mc);
  const found = findActiveDesignPreset({ tokenOverrides: { color: { primary: mc.swatch.primary.toUpperCase() } } });
  assert.equal(found?.id, mc.id);
});

test("an own look (no overrides, or a colour no preset has) is no preset", () => {
  assert.equal(findActiveDesignPreset(undefined), null);
  assert.equal(findActiveDesignPreset({}), null);
  assert.equal(findActiveDesignPreset({ tokenOverrides: { color: { primary: "#0a0b0c" } } }), null);
});

test("the link lands on the preset's card on the Presets tab", () => {
  assert.equal(designPresetHref("statamic", "mister-chameleon"), "/admin/tenants/statamic/design?tab=theme#preset-mister-chameleon");
  assert.equal(presetCardId("zwart-wit"), "preset-zwart-wit");
  assert.ok(DESIGN_PRESET_GALLERY.length > 0);
});

test("the gallery gives every card that id and marks the same preset active", () => {
  const src = read("app/admin/tenants/[tenantId]/design/_components/PresetGallery.tsx");
  assert.match(src, /id=\{presetCardId\(p\.id\)\}/);
  assert.match(src, /findActiveDesignPreset\(design\)/);
  assert.doesNotMatch(src, /activePrimary/, "one rule for 'active', shared with Setup");
});

test("Setup shows the preset on the design card and passes the summary to the house style panel", () => {
  const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");
  assert.match(page, /designPresetHref\(tenantId, activePreset\.id\)/);
  assert.match(page, /data-testid="setup-design-preset"/);
  assert.match(page, /<HouseStylePanel tenantId=\{tenantId\} summary=\{houseStyle\} \/>/);
  const panel = read("components/admin/HouseStylePanel.tsx");
  assert.match(panel, /data-testid="house-style-preset"/);
  assert.match(panel, /Now on the site/);
  assert.match(panel, /label="Favicon" asset=\{summary\.favicon\}/);
});

test("logos follow the chrome: the tenant's own branding wins over the CMS", () => {
  const src = read("lib/admin/house-style-summary.ts");
  assert.match(src, /logo: ownLogo \?\? asset\(cms\?\.logo/);
  assert.match(src, /logoDark: ownLogoDark \?\? asset\(cms\?\.logoDark/);
  assert.match(src, /favicon: asset\(cms\?\.faviconUrl/);
});
