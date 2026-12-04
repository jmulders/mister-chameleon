/**
 * The Adaptive blocks list groups a slot's blocks into page sections and
 * blocks a rule picks, and says how often each was picked (owner, 4 Dec 2026:
 * statamic has 94 blocks with 191 variants and the list had become hard to
 * oversee).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { blockGroup, blockDisplayName, blockReach } from "../../lib/adaptive-blocks/block-overview.ts";
import type { RuleUsageRef } from "../../lib/adaptive-blocks/rules-usage.ts";

const ref = (ruleId: string, isDefault = false): RuleUsageRef =>
  ({ ruleId, label: ruleId, field: "heroKey", isDefault });

describe("blockGroup", () => {
  it("puts a page's own block in the page group, in every slot", () => {
    assert.equal(blockGroup("hero", "hero_page_functies"), "page");
    assert.equal(blockGroup("cta", "cta_page_kennisbank"), "page");
    assert.equal(blockGroup("feature", "feature_page_prijzen"), "page");
  });

  it("keeps the rule-picked banners and audience blocks with the rules", () => {
    assert.equal(blockGroup("hero", "hero_page_banner_awareness"), "rules");
    assert.equal(blockGroup("hero", "hero_role_bureau"), "rules");
    assert.equal(blockGroup("cta", "cta_demo"), "rules");
    assert.equal(blockGroup("highlight", "highlight_ict"), "rules");
  });
});

describe("blockDisplayName", () => {
  it("prefers the label", () => {
    assert.equal(blockDisplayName("hero", "hero_page_cases", "Pagina Cases"), "Pagina Cases");
    assert.equal(blockDisplayName("hero", "hero_role_bureau", " Demo-rol Bureau "), "Demo-rol Bureau");
  });

  it("names a page section after its page when it has no label", () => {
    assert.equal(blockDisplayName("hero", "hero_page_hoe_het_werkt", null), "Hoe het werkt");
    assert.equal(blockDisplayName("cta", "cta_page_blog", ""), "Blog");
  });

  it("leaves a rule-picked block without a label to its key", () => {
    assert.equal(blockDisplayName("hero", "hero_returning", null), null);
  });
});

describe("blockReach", () => {
  const usage: Record<string, RuleUsageRef[]> = {
    hero_role_bureau:    [ref("r-bureau")],
    hero_role_marketeer: [ref("r-marketeer")],
    hero_default:        [ref("__default__", true)],
  };

  it("sums the fires of the rules that pick a block", () => {
    const reach = blockReach("rules", [ref("a"), ref("b")], [], usage, { a: 10, b: 5, c: 99 });
    assert.equal(reach.picked, 15);
    assert.equal(reach.quiet, false);
  });

  it("calls a block nothing picked quiet", () => {
    const reach = blockReach("rules", [ref("a")], [], usage, { b: 3 });
    assert.equal(reach.picked, 0);
    assert.equal(reach.quiet, true);
  });

  it("never calls a block in the default plan quiet", () => {
    const reach = blockReach("rules", [ref("__default__", true)], [], usage, {});
    assert.equal(reach.inDefaultPlan, true);
    assert.equal(reach.quiet, false);
  });

  it("counts a page section's variants whose audience a fired rule picked", () => {
    const reach = blockReach("page", [ref("r-bureau"), ref("r-marketeer")],
      ["hero_role_bureau", "hero_role_marketeer", "hero_role_technisch"], usage, { "r-bureau": 4 });
    assert.equal(reach.variantsInUse, 1);
    assert.equal(reach.variantsTotal, 3);
    assert.equal(reach.quiet, false);
  });

  it("calls a page section quiet when none of its variants was picked", () => {
    const reach = blockReach("page", [ref("r-marketeer")], ["hero_role_marketeer"], usage, {});
    assert.equal(reach.quiet, true);
  });

  it("does not call a page section without variants quiet: it is on its page for everyone", () => {
    const reach = blockReach("page", [], [], usage, {});
    assert.equal(reach.variantsTotal, 0);
    assert.equal(reach.quiet, false);
  });
});

describe("the blocks page and the store", () => {
  const root = new URL("../../", import.meta.url);
  const read = (p: string) => readFileSync(new URL(p, root), "utf8");

  it("passes the 30-day rule fires to the list", () => {
    const page = read("app/admin/tenants/[tenantId]/personalization/blocks/page.tsx");
    assert.match(page, /getRuleFireStats\(tenantId, FIRE_WINDOW_DAYS\)/);
    assert.match(page, /ruleFires=\{ruleFires\}/);
  });

  it("greys out switched-off rules and leaves them out of the count", () => {
    const client = read("app/admin/tenants/[tenantId]/personalization/blocks/_components/TenantBlocksClient.tsx");
    assert.match(client, /const onRules  = rules\.filter\(\(r\) => r\.enabled !== false\);/);
    assert.match(client, /Only in rules that are off/);
    assert.match(client, /usedInRulesCount = rows\.filter\(\(x\) => x\.rules\.some\(\(r\) => r\.enabled !== false\)\)/);
  });

  it("keeps a block's label when the editor saves it", () => {
    const store = read("lib/adaptive-blocks/adaptive-blocks-store.ts");
    assert.doesNotMatch(store, /label:\s+null,/);
    assert.match(store, /block\.label !== undefined \? \{ label: block\.label \} : \{\}/);
    assert.match(store, /label:\s+row\.label \?\? null/);
  });
});
