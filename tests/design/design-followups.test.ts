/**
 * Design follow-ups after #707 (8-12-2026):
 *   - the Preset builder always started from the first gallery card and merged
 *     its save into the old look, keeping the old block tokens;
 *   - import (also Setup house style) kept the old block tokens and the
 *     snippet inherit-host-style flag, and never refreshed the page;
 *   - saving branding wiped the light logo;
 *   - Layout's "Auto" footer label said "minimal" where the site shows
 *     "corporate", and CMS nav sizes beat the admin fields;
 *   - the Statamic block design fieldset had no motion fields.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildBlockDesignFieldset } from "../../provisioning/generators/statamic.ts";
import { EFFECT_DEFINITIONS } from "../../design-system/effects/effect-defs.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const ACTIONS = "app/admin/tenants/[tenantId]/actions.ts";
const D = "app/admin/tenants/[tenantId]/design/_components";

describe("complete looks", () => {
  const src = read(ACTIONS);

  it("import and the builder save through one complete-look path", () => {
    const helper = src.slice(src.indexOf("async function saveCompleteLook("), src.indexOf("export async function applyCompleteLookAction("));
    assert.match(helper, /buildCompleteLookDesign\(current\.design, overrides, t\.theme \?\? "custom"\)/);
    assert.match(helper, /inheritHostStyle: false/);
    const imp = src.slice(src.indexOf("export async function importDesignPresetAction("), src.indexOf("async function saveCompleteLook("));
    assert.match(imp, /await saveCompleteLook\(current, validation\.tokens\)/);
    assert.doesNotMatch(imp, /mislukt|onbekende/);
    const apply = src.slice(src.indexOf("export async function applyCompleteLookAction("));
    assert.match(apply.slice(0, 900), /validateDesignTokenUpload\(rawTokens\)/);
    assert.match(apply.slice(0, 900), /await saveCompleteLook\(current, validation\.tokens\)/);
  });

  it("the builder starts from the current look and saves it whole", () => {
    const b = read(`${D}/PresetBuilder.tsx`);
    assert.match(b, /const startId = hasOwnLook\(design\) \? CURRENT : SEED\.id;/);
    assert.match(b, /<option value=\{CURRENT\}>Current look<\/option>/);
    assert.match(b, /await applyCompleteLookAction\(tenantId, payload\)/);
    assert.doesNotMatch(b, /applyDesignTokensAction/);
  });

  it("import refreshes the page", () => {
    assert.match(read(`${D}/ImportThemePreset.tsx`), /router\.refresh\(\);/);
  });
});

describe("branding", () => {
  it("keeps the light logo when the editor does not send it", () => {
    const src = read(ACTIONS);
    assert.match(src, /const lightLogo = "logoLight" in branding \? clean\(branding\.logoLight\) : current\.branding\?\.logoLight;/);
  });
});

describe("layout", () => {
  it("the Auto footer label matches what the site renders", () => {
    assert.match(read(`${D}/LayoutVariantEditor.tsx`), /familyDefaults\?\.footerVariant \?\? "corporate"/);
    assert.match(read("components/layout/Footer.tsx"), /let footerVariant: "corporate" \| "branding" \| "minimal" = "corporate";/);
  });

  it("an admin nav size wins over the CMS", () => {
    const layout = read("app/layout.tsx");
    assert.match(layout, /value && !adminLayout\[adminKey\] \? value : undefined/);
    assert.match(layout, /cmsNav\("navLinkSize",\s+cmsSettings\?\.navLinkSize\)/);
  });
});

describe("Statamic block design fieldset", () => {
  it("offers effect set, effect and an off switch", () => {
    const yaml = buildBlockDesignFieldset(
      [{ key: "dark", name: "Dark" }],
      [{ key: "soft-in", name: "Soft in" }, { key: "bad key!", name: "x" }, { key: "o-brien", name: "O'Brien" }],
    );
    assert.match(yaml, /handle: token_set/);
    assert.match(yaml, /handle: effect_set[\s\S]*soft-in: 'Soft in'/);
    assert.match(yaml, /o-brien: 'O''Brien'/);
    assert.doesNotMatch(yaml, /bad key!/);
    assert.match(yaml, /handle: effect\n/);
    assert.match(yaml, /handle: effect_disabled\n    field:\n      type: toggle/);
    for (const d of EFFECT_DEFINITIONS) {
      if (d.defaultOff) assert.doesNotMatch(yaml, new RegExp(`\\n        ${d.id}: `), d.id);
      else assert.match(yaml, new RegExp(`\\n        ${d.id}: `), d.id);
    }
  });

  it("leaves out the effect set dropdown when there are no sets", () => {
    const yaml = buildBlockDesignFieldset([], []);
    assert.doesNotMatch(yaml, /handle: effect_set/);
    assert.match(yaml, /handle: effect_disabled/);
  });

  it("the manifest route passes the tenant's effect sets", () => {
    assert.match(read("app/api/v1/provision/manifest/route.ts"), /generateStatamicManifest\(overrides, sets, effectSets\)/);
  });
});
