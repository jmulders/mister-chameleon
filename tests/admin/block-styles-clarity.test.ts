/**
 * Block styles read as one long list of tokens in developer words, with two
 * "Clear all" buttons, a button "Load tokens into editor" that loaded an
 * example, and the motion per block type folded away at the bottom (owner,
 * 8 and 9 Dec 2026).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page   = readFileSync("app/admin/tenants/[tenantId]/design/_components/DesignPageClient.tsx", "utf8");
const editor = readFileSync("app/admin/tenants/[tenantId]/design/_components/SiteDesignTokensEditor.tsx", "utf8");

describe("Block styles: two parts, Motion on its own tab", () => {
  it("shows one part at a time, all blocks or single blocks, with a link to the Motion tab", () => {
    const all = page.indexOf('id="bs-all"'), sets = page.indexOf('id="bs-sets"');
    assert.ok(all > 0 && sets > all);
    // Part tabs (12 Dec 2026) instead of the anchor bar; the hash still picks the part.
    assert.match(page, /<PartTabs label="Block styles" parts=\{BS_PARTS\}/);
    assert.match(page, /hidden=\{bsPart !== "bs-all"\}/);
    assert.match(page, /window\.addEventListener\("hashchange", read\)/);
    assert.match(page, /<a href="\?tab=motion" data-tour="design-block-styles-motion"/);
    assert.doesNotMatch(page, /id="bs-motion"/);
  });

  it("Motion is its own tab: per block type first, then the other effects, explained once", () => {
    const tab = page.indexOf('<TabPanel key={panelKey("motion")} id="motion"');
    const type = page.indexOf("<BlockTypeEffectsEditor"), fx = page.indexOf("<EffectsEditor");
    assert.ok(tab > page.indexOf('id="bs-sets"') && type > tab && fx > type);
    assert.match(page, /id:\s+"motion",\s+label:\s+"Motion"/);
    assert.match(readFileSync("components/admin/TenantSubNav.tsx", "utf8"), /\{ label: "Motion",\s+href: `\$\{base\}\/design\?tab=motion`/);
    assert.doesNotMatch(readFileSync("components/admin/effects/BlockTypeEffectsEditor.tsx", "utf8"), /Default motion per block type/);
  });

  it("drops the developer wording", () => {
    assert.doesNotMatch(page, /design\.defaultTokens\)|flat per-block layer/);
    assert.doesNotMatch(editor, /This is your central design system|Load tokens into editor/);
  });
});

describe("All blocks editor", () => {
  it("has one clear action, in the More menu, and one Save", () => {
    assert.equal((editor.match(/onClick=\{clearAll\}/g) ?? []).length, 1);
    assert.match(editor, /Load the example \(Aurora Purple Gold\)/);
    assert.match(editor, /\{pending \? "Saving…" : "Save"\}/);
  });

  it("folds the groups, opens the common ones, and counts what is set", () => {
    assert.match(editor, /BASIC_GROUPS\.map\(\(group, gi\)/);
    assert.match(editor, /<details\s+key=\{group\.title\}\s+open=\{OPEN_GROUPS\.has/);
    assert.match(editor, /const OPEN_GROUPS = new Set\(\["primary \/ accent", "text", "buttons"\]\)/);
    assert.match(editor, /`\$\{setCount\} of \$\{group\.fields\.length\} set`/);
  });

  it("says when there are unsaved changes, ignoring key order", () => {
    assert.match(editor, /data-testid="tokens-dirty"/);
    assert.match(editor, /Object\.keys\(o\)\.sort\(\)/);
  });
});
