/**
 * Dunning settings are for platform admins only (owner, 2 Dec 2026, admin
 * walkthrough): a tenant admin could save its own "Quarantine window" (how
 * long service keeps running after a failed payment, 1 to 90 days), the
 * payment link and the reminder text. "Mark as paid" was already guarded.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("dunning settings", () => {
  const actions = readFileSync("app/admin/tenants/[tenantId]/billing/actions.ts", "utf8");
  const save = actions.slice(actions.indexOf("export async function saveDunningSettingsAction"), actions.indexOf("export async function clearDunningAction"));

  it("saving requires a super admin", () => {
    assert.match(save, /if \(!isSuperAdmin\(session\)\) \{\s*return \{ ok: false, error: "Super-admin role required\." \};/);
    assert.ok(save.indexOf("isSuperAdmin(session)") < save.indexOf("_saveTenantDunningSettings("), "checked before the write");
  });

  it("the panel is read-only for a tenant admin", () => {
    const panel = readFileSync("components/admin/DunningSettingsPanel.tsx", "utf8");
    assert.match(panel, /<fieldset disabled=\{!isSuperAdmin\}/);
    assert.match(panel, /\{isSuperAdmin && \(\s*<div className="flex items-center gap-3 pt-1">/);
  });
});
