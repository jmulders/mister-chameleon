/**
 * Design, 12 Dec 2026 (owner): "Layout, is dat logisch?", Motion as one long
 * list, Block styles "testen en logischer opbouwen", and "kan je controleren
 * of typography ook echt werkt".
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { syncBlockTypography, BLOCK_TYPOGRAPHY_KEYS } from "../../lib/design/complete-look.ts";
import { blockTokensToStyle, BLOCK_TOKEN_GROUPS } from "../../design-system/theme/block-token-set.ts";

const read = (p: string) => readFileSync(p, "utf8");
const D = "app/admin/tenants/[tenantId]/design/_components/";

describe("Typography reaches the blocks", () => {
  const tokens = { primary: "#8b2def", headingFont: "'Sora', sans-serif", fontSans: "'Inter', sans-serif", headingWeight: "700" };

  it("own fonts: the block font tokens follow Typography, the rest stays", () => {
    const r = syncBlockTypography(tokens, { typography: { fontHeading: "'Lora', serif", fontBody: "'Nunito', sans-serif", headingWeight: "600" } }, true)!;
    assert.equal(r.headingFont, "'Lora', serif");
    assert.equal(r.fontSans, "'Nunito', sans-serif");
    assert.equal(r.headingWeight, "600");
    assert.equal(r.primary, "#8b2def");
  });

  it("theme fonts: the block font tokens go, so blocks follow the theme", () => {
    const r = syncBlockTypography(tokens, { typography: { fontHeading: "'Lora', serif" } }, false)!;
    for (const k of BLOCK_TYPOGRAPHY_KEYS) assert.equal((r as Record<string, string>)[k], undefined, k);
    assert.equal(r.primary, "#8b2def");
  });

  it("no site tokens: nothing is created", () => {
    assert.equal(syncBlockTypography(undefined, { typography: { fontHeading: "x" } }, true), undefined);
  });

  it("the Typography save keeps them in step", () => {
    const actions = read("app/admin/tenants/[tenantId]/actions.ts");
    assert.match(actions, /touchedGroups\.has\("typography"\) \|\| fields\.typographyOverrideEnabled !== undefined/);
    assert.match(actions, /syncBlockTypography\(updatedDesign\.defaultTokens/);
  });

  it("Block styles no longer edits the fonts, and points to Typography", () => {
    const editor = read(D + "SiteDesignTokensEditor.tsx");
    assert.match(editor, /g\.title\.toLowerCase\(\) !== FONT_GROUP_TITLE/);
    assert.match(editor, /Fonts are set on <a href="\?tab=typography"/);
  });
});

describe("Block styles fields that did nothing", () => {
  it("feature card colour and border reach every card variant", () => {
    const s = blockTokensToStyle({ featureGridCardBg: "#fff", featureGridCardBorder: "#ded3f5" }) as Record<string, string>;
    assert.equal(s["--block-feature-card-bg"], "#fff");
    assert.equal(s["--block-feature-card-border"], "1px solid #ded3f5");
    assert.match(read("components/blocks/sections/FeatureGridBlock.tsx"), /var\(--block-feature-card-border-color, var\(--border\)\)/);
  });

  it("the placeholder colour is read by the site", () => {
    assert.match(read("app/globals.css"), /\[data-site\] :where\(input, textarea\)::placeholder \{\s*color: var\(--form-input-placeholder\)/);
  });

  it("popover radius, read by nothing, is gone from the editor", () => {
    const keys = BLOCK_TOKEN_GROUPS.flatMap((g) => g.fields.map((f) => f.key));
    assert.ok(!keys.includes("radiusPopover" as never));
  });
});

describe("Block styles and Motion one part at a time", () => {
  const page = read(D + "DesignPageClient.tsx");

  it("All blocks: shared colours first, then one block type at a time", () => {
    const editor = read(D + "SiteDesignTokensEditor.tsx");
    assert.ok(editor.indexOf("Colours and shapes") < editor.indexOf("Per block type"));
    assert.match(editor, /TYPE_GROUPS\.filter\(\(g\) => g\.title === typeGroup\)/);
  });

  it("Motion: per block type, all blocks and effect sets as parts", () => {
    assert.match(page, /<PartTabs label="Motion" parts=\{MOTION_PARTS\}/);
    assert.match(page, /show="defaults"/);
    assert.match(page, /show="sets"/);
  });

  it("per block type: a list beside the editor, a select on a phone, drafts kept", () => {
    const ed = read("components/admin/effects/BlockTypeEffectsEditor.tsx");
    assert.match(ed, /<nav aria-label="Block types" className="hidden[^"]*md:block"/);
    assert.match(ed, /<label className="md:hidden">/);
    assert.match(ed, /<div key=\{t\.key\} hidden=\{t\.key !== selected\}>/);
  });
});

describe("Layout is called Header & footer", () => {
  it("in the tab bar and the page, with the old id for links", () => {
    assert.match(read("components/admin/TenantSubNav.tsx"), /\{ label: "Header & footer", href: `\$\{base\}\/design\?tab=layout`/);
    assert.match(read(D + "DesignPageClient.tsx"), /id:\s+"layout",\s+label:\s+"Header & footer"/);
    assert.match(read("docs/handleiding.md"), /### Header & footer \{#design-layout\}/);
  });
});
