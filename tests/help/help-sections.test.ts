/**
 * The "?" help icons in the tenant admin (owner, 2 Dec 2026: a help icon per
 * tab and sub-tab that opens the manual at the right section).
 *
 * A link that points at a section that does not exist fails silently in the
 * browser, so these tests check every anchor the admin can open.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { parseManual, splitAnchor, stripAnchors } from "../../lib/help/manual.ts";
import { helpSectionFor, allHelpSectionIds, HELP_START, SNIPPET_TAB_SECTIONS, BILLING_TAB_SECTIONS } from "../../lib/help/help-sections.ts";

const raw = readFileSync("docs/handleiding.md", "utf8");
const manual = parseManual(raw);

describe("parseManual", () => {
  const md = "# T\n\n## A {#a}\nintro\n### B {#b}\nbody b\n#### C {#c}\nbody c\n### D {#d}\nbody d\n## E\nno id\n";
  const p = parseManual(md);

  it("reads anchors and cuts each section at the next heading of its level", () => {
    assert.deepEqual(p.sections.map((s) => s.id), ["a", "b", "c", "d"]);
    assert.equal(p.byId.get("b")!.markdown, "### B\nbody b\n#### C\nbody c");
    assert.equal(p.byId.get("d")!.markdown, "### D\nbody d");
    assert.equal(p.title, "T");
  });

  it("splitAnchor and stripAnchors", () => {
    assert.deepEqual(splitAnchor("Rules {#rules}"), { text: "Rules", id: "rules" });
    assert.deepEqual(splitAnchor("Rules"), { text: "Rules", id: null });
    assert.equal(stripAnchors("## X {#x}\ntext {#notaheading}"), "## X\ntext {#notaheading}");
  });
});

describe("help sections", () => {
  it("every section the admin can open exists in docs/handleiding.md", () => {
    const missing = allHelpSectionIds().filter((id) => !manual.byId.has(id));
    assert.deepEqual(missing, []);
  });

  it("no anchor is used twice", () => {
    const ids = manual.sections.map((s) => s.id);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
  });

  it("every link inside the manual points at an existing section", () => {
    const links = [...raw.matchAll(/\]\(#([a-z0-9-]+)\)/g)].map((m) => m[1]!);
    assert.deepEqual(links.filter((id) => !manual.byId.has(id)), []);
  });

  it("every tab and sub-tab in the tenant nav has its own section", () => {
    const nav = readFileSync("components/admin/TenantSubNav.tsx", "utf8");
    const paths = [...new Set([...nav.matchAll(/href:\s+`\$\{base\}([^`?]*)(\?tab=([a-z-]+))?`/g)].map((m) => `${m[1]}|${m[3] ?? ""}`))];
    assert.ok(paths.length > 30, "found the nav items");
    const unmapped = paths.filter((p) => {
      const [path, tab] = p.split("|");
      return path !== "" && helpSectionFor(`/admin/tenants/acme${path}`, "acme", tab || null) === HELP_START;
    });
    assert.deepEqual(unmapped, []);
  });

  it("maps paths, the Design tabs and deeper pages", () => {
    assert.equal(helpSectionFor("/admin/tenants/acme", "acme"), "overview");
    assert.equal(helpSectionFor("/admin/tenants/acme/rules", "acme"), "rules");
    assert.equal(helpSectionFor("/admin/tenants/acme/rules/firings", "acme"), "rules-firings");
    assert.equal(helpSectionFor("/admin/tenants/acme/audience/leads/suppression", "acme"), "suppression");
    assert.equal(helpSectionFor("/admin/tenants/acme/audience/leads", "acme"), "leads");
    assert.equal(helpSectionFor("/admin/tenants/acme/content/forms/contact", "acme"), "content-forms");
    assert.equal(helpSectionFor("/admin/tenants/acme/content", "acme"), "content-cms");
    assert.equal(helpSectionFor("/admin/tenants/acme/design", "acme", "typography"), "design-typography");
    assert.equal(helpSectionFor("/admin/tenants/acme/design", "acme", null), "design-theme");
    assert.equal(helpSectionFor("/admin/tenants/acme/personalization/ai-logs", "acme"), "ai");
    assert.equal(helpSectionFor("/admin/tenants/acme/help", "acme"), HELP_START);
    assert.equal(helpSectionFor("/admin/users", "acme"), HELP_START);
  });

  it("the Snippet and Billing tabs have a section per tab id", () => {
    const snippet = readFileSync("app/admin/tenants/[tenantId]/snippet/_components/SnippetTabs.tsx", "utf8");
    for (const m of snippet.matchAll(/\{ id: "([a-z-]+)",\s+label:/g)) assert.ok(SNIPPET_TAB_SECTIONS[m[1]!], `snippet tab ${m[1]}`);
    const billing = readFileSync("app/admin/tenants/[tenantId]/billing/_components/BillingDashboard.tsx", "utf8");
    const tabNav = billing.slice(billing.indexOf("function TabNav"), billing.indexOf("function TabNav") + 800);
    for (const m of tabNav.matchAll(/\{ id: "([a-z-]+)",/g)) assert.ok(BILLING_TAB_SECTIONS[m[1]!], `billing tab ${m[1]}`);
  });
});

describe("manual text", () => {
  it("has no dashes as punctuation", () => {
    const bad = raw.split("\n")
      .map((l) => l.replace(/^\s*[-*] /, ""))
      .filter((l) => /[—–]/.test(l) || / - /.test(l));
    assert.deepEqual(bad, []);
  });

  it("does not name where the platform runs or its suppliers", () => {
    const words = /\b(Vercel|Supabase|Ploi|Cloudflare|Anthropic|OpenAI|MaxMind|IPinfo|Meilisearch|Stripe|Mollie|Resend|Leadinfo|OpenKvK|R2)\b/;
    assert.deepEqual(raw.split("\n").filter((l) => words.test(l)), []);
  });
});

describe("wiring", () => {
  it("the help API needs a signed-in admin and the manual is bundled", () => {
    const route = readFileSync("app/api/admin/help/route.ts", "utf8");
    assert.match(route, /await guardSessionRoute\(\)/);
    const cfg = readFileSync("next.config.mjs", "utf8");
    assert.match(cfg, /"\/api\/admin\/help": \["\.\/docs\/handleiding\.md"\]/);
    assert.match(cfg, /"\/admin\/tenants\/\[tenantId\]\/help": \["\.\/docs\/handleiding\.md"\]/);
  });

  it("the tenant layout provides the panel and the nav shows the button", () => {
    assert.match(readFileSync("app/admin/tenants/[tenantId]/layout.tsx", "utf8"), /<HelpProvider tenantId=\{tenantId\}>/);
    assert.match(readFileSync("components/admin/TenantSubNav.tsx", "utf8"), /helpSectionFor\(pathname, tenantId, searchParams\.get\("tab"\)\)/);
  });
});
