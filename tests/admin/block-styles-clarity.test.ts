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

describe("Block styles: three parts", () => {
  it("has a contents bar and the parts in order: all blocks, single blocks, motion", () => {
    const all = page.indexOf('id="bs-all"'), sets = page.indexOf('id="bs-sets"'), motion = page.indexOf('id="bs-motion"');
    assert.ok(all > 0 && sets > all && motion > sets);
    assert.match(page, /href=\{`#\$\{id\}`\}/);
  });

  it("shows the motion per block type open, above the other effects", () => {
    const type = page.indexOf("<BlockTypeEffectsEditor"), fx = page.indexOf("<EffectsEditor");
    assert.ok(type > 0 && fx > type);
    assert.doesNotMatch(page, /Default motion per block type/);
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
    assert.match(editor, /<details\s+key=\{group\.title\}\s+open=\{OPEN_GROUPS\.has/);
    assert.match(editor, /const OPEN_GROUPS = new Set\(\["primary \/ accent", "text", "buttons"\]\)/);
    assert.match(editor, /`\$\{setCount\} of \$\{group\.fields\.length\} set`/);
  });

  it("says when there are unsaved changes, ignoring key order", () => {
    assert.match(editor, /data-testid="tokens-dirty"/);
    assert.match(editor, /Object\.keys\(o\)\.sort\(\)/);
  });
});
