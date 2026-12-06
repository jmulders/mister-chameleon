/**
 * A tenant that lives only in the database renders in its own language.
 *
 * Only the static registry carried a defaultLocale, so a tenant created in the
 * admin was an English site (English dates on a Dutch site, Frissel demo).
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildTenantConfigFromSettings, defaultLocaleFromLanguages } from "@/tenant/build-tenant-config";
import { languagesOrTemplateDefault, TEMPLATE_DEFAULT_LANGUAGES } from "@/lib/provisioning/cms-provisioner";
import type { TenantSettings } from "@/tenant/types";

const lang = (code: string, isDefault: boolean) =>
  ({ code, locale: code, name: code, isDefault, enabled: true });

describe("database tenant: default locale", () => {
  it("takes the default language's code", () => {
    assert.equal(defaultLocaleFromLanguages([lang("en-gb", false), lang("nl", true)]), "nl");
    assert.equal(defaultLocaleFromLanguages([lang("en-gb", true)]), "en");
    assert.equal(defaultLocaleFromLanguages([lang("de", true)]), "de");
  });

  it("falls back to the first language, and to nothing without one", () => {
    assert.equal(defaultLocaleFromLanguages([lang("nl", false)]), "nl");
    assert.equal(defaultLocaleFromLanguages([]), undefined);
    assert.equal(defaultLocaleFromLanguages(undefined), undefined);
    assert.equal(defaultLocaleFromLanguages([lang("fr", true)]), undefined, "an unsupported language leaves the platform default");
  });

  it("puts it on the runtime config", () => {
    const base = { tenantId: "frissel", name: "Frissel" } as unknown as TenantSettings;
    assert.equal(buildTenantConfigFromSettings({ ...base, languages: [lang("nl", true)] } as TenantSettings).defaultLocale, "nl");
    assert.equal(buildTenantConfigFromSettings(base).defaultLocale, undefined);
  });
});

describe("new tenant on the template: Dutch by default", () => {
  it("the template default is Dutch", () => {
    assert.deepEqual(TEMPLATE_DEFAULT_LANGUAGES.map((l) => [l.code, l.isDefault]), [["nl", true]]);
    assert.equal(defaultLocaleFromLanguages(TEMPLATE_DEFAULT_LANGUAGES), "nl");
  });

  it("a tenant keeps its own languages", () => {
    const own = [lang("de", true)];
    assert.equal(languagesOrTemplateDefault({ languages: own }), own);
    assert.equal(languagesOrTemplateDefault({ languages: [] }), TEMPLATE_DEFAULT_LANGUAGES);
    assert.equal(languagesOrTemplateDefault({}), TEMPLATE_DEFAULT_LANGUAGES);
  });

  it("the rollout and finalize both write it", () => {
    const actions = readFileSync("app/admin/tenants/[tenantId]/actions.ts", "utf8");
    assert.equal((actions.match(/languages: languagesOrTemplateDefault\(tenant\),/g) ?? []).length, 2);
  });
});
