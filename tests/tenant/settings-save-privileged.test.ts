/**
 * The tenant settings save: a tenant admin may change only what the form shows,
 * and not the package. The form hid the package for them, but the server
 * action is callable directly and overlaid the whole payload on the record.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formKeysOnly, FORM_TOP_KEYS } from "@/tenant/merge-settings-form";

describe("formKeysOnly", () => {
  it("keeps the form's keys and drops anything else", () => {
    const out = formKeysOnly({ tenantId: "t", name: "N", cms: { provider: "statamic" }, billingExempt: true, deploy: { cmsDeployHookUrl: "x" } } as Record<string, unknown>);
    assert.deepEqual(Object.keys(out).sort(), ["cms", "name", "tenantId"]);
  });
  it("covers every key the form sends", () => {
    const form = readFileSync("app/admin/tenants/[tenantId]/TenantSettingsForm.tsx", "utf8");
    for (const key of ["packageKey", "features", "blocks", "ai", "cms", "design", "languages", "timezone"]) {
      assert.ok((FORM_TOP_KEYS as readonly string[]).includes(key), key);
      assert.match(form, new RegExp(`\\b${key}:`), key);
    }
  });
});

describe("saveTenantAction", () => {
  const src = readFileSync("app/admin/tenants/[tenantId]/actions.ts", "utf8");
  const action = src.slice(src.indexOf("export async function saveTenantAction("), src.indexOf("// ── Dev tenant cookie actions"));
  it("refuses a package change and limits the payload for a tenant admin", () => {
    assert.match(action, /if \(!isSuperAdmin\(session\)\)/);
    assert.match(action, /payload\.packageKey !== stored\.packageKey/);
    assert.match(action, /incoming = formKeysOnly\(payload\)/);
  });
});
