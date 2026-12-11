/**
 * Design and Theme switching must save what the admin sees (admin walkthrough
 * of 8-12-2026):
 *   - theme actions wrote the seed plus one mapping over rules that could not
 *     be read;
 *   - built-in and Context Library mappings were full content rules, so "any
 *     UTM campaign" served default content over campaign rules;
 *   - Remove left a gallery preset in place, CTX+ never sent its condition, a
 *     curated theme showed on the first page view only;
 *   - all Design tabs stay mounted with copied state, so a save on one tab
 *     wrote the old look back over a preset applied on another;
 *   - the Advanced token editor's save dropped most fields;
 *   - uploaded fonts were never loaded; the typography switch always showed ✓.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { validateStoredConfig } from "../../decision/rules/stored-rule.ts";
import { splitTokenFields, VISUAL_TOKEN_FIELD_MAP } from "../../app/admin/tenants/[tenantId]/visual-token-map.ts";
import { GROUP_TOKEN_KEYS } from "../../tenant/design-token-validator.ts";
import { isSafeFontName, isSafeFontUrl, generateCustomFontCss } from "../../lib/custom-fonts.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const ACTIONS = "app/admin/tenants/[tenantId]/actions.ts";

const base = (rules: unknown[]) => ({
  schemaVersion: 1,
  rulesEnabled: true,
  defaultPlan: { heroKey: "hero_default", proofKey: "proof_default", ctaKey: "cta_default", reason: "default" },
  rules,
});
const cond = { type: "field", field: "isWeekend", operator: "equals", value: true };

describe("theme-only rules", () => {
  it("need no variant keys but do need a theme", () => {
    const ok = validateStoredConfig(base([
      { id: "theme.builtin.mobile", label: "Mobile", priority: 50, condition: cond, plan: { themeKey: "modern-saas" }, reason: "t", themeOnly: true },
    ]), undefined, { allowUnknownVariantKeys: true });
    assert.deepEqual(ok, []);

    const noTheme = validateStoredConfig(base([
      { id: "theme.builtin.mobile", label: "Mobile", priority: 50, condition: cond, plan: {}, reason: "t", themeOnly: true },
    ]), undefined, { allowUnknownVariantKeys: true });
    assert.ok(noTheme.some((e) => /theme-only rule requires/.test(e.message)));
  });

  it("cannot also be tag-only", () => {
    const errs = validateStoredConfig(base([
      { id: "x", label: "x", priority: 50, condition: cond, plan: { themeKey: "modern-saas", setContext: [{ key: "a", value: "b" }] }, reason: "t", themeOnly: true, tagOnly: true },
    ]), undefined, { allowUnknownVariantKeys: true });
    assert.ok(errs.some((e) => /cannot also be tag-only/.test(e.message)));
  });

  it("are left out of the variant choice but kept for the theme decision", () => {
    const provider = read("decision/providers/rules-decision-provider.ts");
    assert.match(provider, /r\.highlightOnly !== true && r\.themeOnly !== true\)/);
    assert.doesNotMatch(read("decision/theme-decision.ts"), /themeOnly !== true/);
  });
});

describe("theme switching actions", () => {
  const src = read(ACTIONS);
  const seg = src.slice(src.indexOf("export async function saveRuleThemeKeyAction("), src.indexOf("export async function deleteTenantAction("));

  it("refuse to write over rules that could not be read", () => {
    assert.equal(seg.match(/current\.seed === "invalid"\) return \{ ok: false, errors: \[THEME_RULES_UNREADABLE\] \}/g)?.length, 5);
  });

  it("create built-in and Context Library mappings as theme-only, without content", () => {
    assert.equal(seg.match(/themeOnly: true,/g)?.length, 2);
    assert.doesNotMatch(seg, /heroKey:\s+dp\.heroKey/);
  });

  it("Remove clears both theme fields and drops rules made for the mapping", () => {
    assert.match(seg, /delete p\.themePresetId;/);
    assert.match(seg, /themeKey === null && isThemeMappingRuleId\(ruleId\)/);
    const editor = read("app/admin/tenants/[tenantId]/design/_components/ThemeRulesEditor.tsx");
    assert.match(editor, /const result = await removeThemeMappingAction\(tenantId, ruleId\);\s+if \(!result\.ok\)/);
  });

  it("CTX+ sends its extra condition", () => {
    assert.match(seg, /params\.extraSource\.startsWith\("rule:"\)/);
    const editor = read("app/admin/tenants/[tenantId]/design/_components/ThemeRulesEditor.tsx");
    assert.match(editor, /extraSource: ctxPlusSource/);
  });

  it("a curated theme stays for the whole visit", () => {
    const rt = read("lib/theme/request-theme.ts");
    assert.match(rt, /!scenarioOverrides && themeTrace\.matchedRuleId\)/);
    assert.match(rt, /if \(themeTrace\.resolvedTheme !== defaultThemeKey\) \{\s+contextualThemeKey = themeTrace\.resolvedTheme;/);
  });
});

describe("design tabs stay in step", () => {
  const page = read("app/admin/tenants/[tenantId]/design/_components/DesignPageClient.tsx");

  it("inactive tabs remount from the saved design", () => {
    for (const tab of ["theme", "customize", "layout", "typography", "block-styles", "motion"]) {
      assert.ok(page.includes(`<TabPanel key={panelKey("${tab}")} id="${tab}"`), tab);
    }
    assert.match(page, /id === activeTab \? `\$\{id\}-\$\{pinned\.version\}` : `\$\{id\}-\$\{designVersion\}`/);
  });

  it("editors refresh after a save", () => {
    assert.match(read("components/admin/DesignTokenEditor.tsx"), /if \(r\.ok\) router\.refresh\(\);/);
    assert.match(read("app/admin/tenants/[tenantId]/design/_components/LayoutVariantEditor.tsx"), /router\.refresh\(\);/);
    assert.match(read("app/admin/tenants/[tenantId]/design/_components/BrandingEditor.tsx"), /router\.refresh\(\);/);
  });

  it("the typography switch reports a failed save", () => {
    assert.match(page, /if \(!r\.ok\) \{\s+onOverrideChange\(!next\);/);
  });
});

describe("visual token save", () => {
  it("maps every editor field and the validator allows each key", () => {
    for (const [field, [group, key]] of Object.entries(VISUAL_TOKEN_FIELD_MAP)) {
      assert.ok((GROUP_TOKEN_KEYS as Record<string, readonly string[]>)[group]?.includes(key), field);
    }
    for (const f of ["radiusLg", "shadowMd", "motionEasingIn", "borderWidth", "colorMuted", "buttonPaddingX", "spacing2xl"]) {
      assert.ok(f in VISUAL_TOKEN_FIELD_MAP, f);
    }
  });

  it("sets, clears and leaves alone", () => {
    const out = splitTokenFields({ radiusLg: " 12px ", shadowMd: "", colorPrimary: undefined, unknown: "x" });
    assert.deepEqual(out.set, { radius: { lg: "12px" } });
    assert.deepEqual(out.clear, { shadow: ["md"] });
  });

  it("the action validates every group, layout included", () => {
    const src = read(ACTIONS);
    assert.match(src, /splitTokenFields\(fields as unknown as Record<string, unknown>\)/);
    assert.doesNotMatch(src, /no separate validation needed/);
  });
});

describe("custom fonts", () => {
  it("only safe names and https URLs reach the CSS", () => {
    assert.equal(isSafeFontName("Brandica Sans"), true);
    assert.equal(isSafeFontName("x';}body{"), false);
    assert.equal(isSafeFontUrl("https://cdn.example.com/f.woff2"), true);
    assert.equal(isSafeFontUrl("http://cdn.example.com/f.woff2"), false);
    assert.equal(isSafeFontUrl("https://x.com/a'),url(b"), false);
    const css = generateCustomFontCss({ sans: { name: "Brandica", regularUrl: "https://cdn.example.com/b.woff2" } });
    assert.match(css, /@font-face\{font-family:'Brandica';src:url\('https:\/\/cdn\.example\.com\/b\.woff2'\) format\('woff2'\)/);
    assert.equal(generateCustomFontCss({ sans: { name: "x';}", regularUrl: "https://cdn.example.com/b.woff2" } }), "");
  });

  it("the layout emits them", () => {
    const layout = read("app/layout.tsx");
    assert.match(layout, /const customFontCSS = generateCustomFontCss\(tenantSettings\?\.design\?\.customFonts\)/);
    assert.match(layout, /safeStyleText\(customFontCSS\)/);
  });
});
