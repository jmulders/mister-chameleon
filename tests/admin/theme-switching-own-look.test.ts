/**
 * Theme switching named "Modern SaaS" as the default theme of a tenant with its
 * own look (frissel, design.theme "custom") (owner, 8 Dec 2026).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page   = readFileSync("app/admin/tenants/[tenantId]/theme-switching/page.tsx", "utf8");
const editor = readFileSync("app/admin/tenants/[tenantId]/design/_components/ThemeRulesEditor.tsx", "utf8");

describe("theme switching: the default look", () => {
  it("is null (own look) for a custom design instead of falling back to modern-saas", () => {
    assert.match(page, /const ownLook\s+= !isThemePresetKey\(safeThemeKey\) && \(safeThemeKey !== "default" \|\| Boolean\(tenant\.design\?\.tokenOverrides\)\)/);
    assert.match(page, /isThemePresetKey\(safeThemeKey\) \? safeThemeKey : ownLook \? null : "modern-saas"/);
    assert.match(page, /customSwatch=\{tenant\.design\?\.tokenOverrides\?\.color\?\.primary\}/);
  });

  it("the pill names the site's own look and links to Design", () => {
    assert.match(editor, /defaultTheme: ThemePresetKey \| null;/);
    assert.match(editor, /the site&apos;s own look \(<a href=\{`\/admin\/tenants\/\$\{tenantId\}\/design`\}/);
    assert.doesNotMatch(editor, />Default theme: </);
  });
});
