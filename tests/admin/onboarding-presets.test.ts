/**
 * New Tenant shows the same design presets as a tenant's Design tab (owner,
 * 3 Dec 2026: "waarom tonen we bij onboarding niet de presets die we wel bij
 * design tonen?"). The 135 gallery presets sat at the bottom as colour strips.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const onboarding = readFileSync("app/admin/onboarding/OnboardingForm.tsx", "utf8");
const gallery = readFileSync("app/admin/tenants/[tenantId]/design/_components/PresetGallery.tsx", "utf8");
const explorer = readFileSync("app/admin/tenants/[tenantId]/design/_components/PresetColourExplorer.tsx", "utf8");

test("onboarding renders the Design tab's gallery and colour finder in select mode, first", () => {
  assert.match(onboarding, /<PresetColourExplorer onSelect=\{selectGalleryPreset\} selectedId=\{form\.galleryPresetId\} \/>/);
  assert.match(onboarding, /<PresetGallery onSelect=\{selectGalleryPreset\} selectedId=\{form\.galleryPresetId\}/);
  assert.doesNotMatch(onboarding, /GALLERY_GROUPS/);
});

test("the older curated themes and platform defaults are gone (owner, 6 Dec 2026)", () => {
  // They were folded away on 3 Dec; the owner asked to remove them.
  assert.doesNotMatch(onboarding, /Other starting themes/);
  assert.doesNotMatch(onboarding, /catalogGroups/);
  assert.doesNotMatch(onboarding, /Platform defaults/);
});

test("the gallery selects instead of applying when onSelect is given", () => {
  assert.match(gallery, /if \(onSelect\) \{ onSelect\(id\); return; \}/);
  assert.match(gallery, /isActive \? "Selected" : "Select"/);
  assert.match(gallery, /selectMode\s*\? DESIGN_PRESET_GALLERY\.find\(\(p\) => p\.id === selectedId\)/);
});

test("the colour finder selects too, and offers no custom look without a tenant", () => {
  assert.match(explorer, /if \(onSelect\) \{ onSelect\(id\); return; \}/);
  assert.match(explorer, /\{chosen && !selectMode && \(/);
  assert.match(explorer, /if \(!chosen \|\| !best \|\| !tenantId\) return;/);
});
