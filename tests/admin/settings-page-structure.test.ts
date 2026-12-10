/**
 * The tenant Settings page was ~20 screens long with ~50 save buttons. Now:
 * per-block-type motion lives in Design → Block styles, one sticky save bar
 * shows unsaved changes and asks before leaving, a jump bar links the
 * sections, and dead toggles point to where things are really switched.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const form = readFileSync("app/admin/tenants/[tenantId]/TenantSettingsForm.tsx", "utf8");
const page = readFileSync("app/admin/tenants/[tenantId]/settings/page.tsx", "utf8");
const design = readFileSync("app/admin/tenants/[tenantId]/design/_components/DesignPageClient.tsx", "utf8");

describe("settings page structure", () => {
  it("has the per-type motion editor in Design, not in Settings", () => {
    assert.doesNotMatch(form, /<BlockTypeEffectsEditor/);
    assert.match(design, /<BlockTypeEffectsEditor tenantId=\{tenantId\}/);
  });
  it("has one sticky save bar with unsaved state, discard and a leave warning", () => {
    assert.match(form, /data-tour="settings-save"\s*\n\s*className="sticky bottom-0/);
    assert.match(form, /const dirty = JSON\.stringify\(form\) !== baseline;/);
    assert.match(form, /addEventListener\("beforeunload", warn\)/);
    assert.match(form, />\s*Discard\s*</);
  });
  it("links every section from a jump bar, and every card has its anchor", () => {
    assert.match(page, /aria-label="Settings sections"/);
    for (const id of ["settings-identity", "settings-package", "settings-cms-settings", "settings-features", "settings-access", "settings-data"]) {
      assert.match(page, new RegExp(id));
    }
    assert.match(form, /id=\{sectionAnchor\(title\)\}/);
  });
  it("does not offer the Experiments and AI toggles that nothing read", () => {
    assert.doesNotMatch(form, /label="Experiments"/);
    assert.doesNotMatch(form, /label="AI"\n/);
    assert.match(form, /personalization\/experiments/);
  });
  it("offers advertiser mode to super-admins only, through the existing action", () => {
    assert.match(page, /\{adminIsSuper && \(\s*<div data-tour="settings-advertiser-mode"/);
    assert.match(page, /setAdvertiserRoleAction\.bind\(null, tenantId\)/);
    assert.match(page, /initialEnabled=\{tenant\.tenantRole === "advertiser"\}/);
  });
  it("lets only a platform admin change advertiser mode, in the action and on the Ads page", () => {
    const actions = readFileSync("app/admin/tenants/[tenantId]/ads/actions.ts", "utf8");
    const fn = actions.slice(actions.indexOf("export async function setAdvertiserRoleAction"));
    assert.match(fn.slice(0, fn.indexOf("saveTenant(")), /if \(!isSuperAdmin\(session\)\) return \{ ok: false/);
    const ads = readFileSync("app/admin/tenants/[tenantId]/ads/_components/AdsClient.tsx", "utf8");
    assert.match(ads, /initial\.isSuperAdmin \? \(\s*<button[^]*?setAdvertiserRoleAction\(tenantId, true\)/);
    assert.match(ads, /initial\.isSuperAdmin && \(\s*<div className="ml-auto">[^]*?setAdvertiserRoleAction\(tenantId, false\)/);
  });
});
