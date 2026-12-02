/**
 * "Unused variant" only for the tenant's own variants (owner, 2 Dec 2026: 57
 * warnings on statamic, almost all platform blueprint variants it never meant
 * to use, plus page banners that are chosen per page, not by a rule).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { analyzeRulesConfig, isPageBannerKey, isPageOwnedKey } from "../../decision/rules/config-health.ts";
import { SEED_RULES_CONFIG } from "../../decision/rules/stored-rule.ts";

const dead = (f: ReturnType<typeof analyzeRulesConfig>) => f.filter((x) => x.code === "dead-variant").map((x) => x.subject);

describe("dead-variant checks the tenant's own variants", () => {
  const variantKeys = { hero: ["hero_default", "hero_saas_default", "hero_own", "hero_page_cases"], proof: ["proof_default"], cta: ["cta_default"] };

  it("ignores platform variants when deadVariantKeys is given", () => {
    const f = analyzeRulesConfig(SEED_RULES_CONFIG, {
      variantKeys,
      deadVariantKeys: { hero: ["hero_own", "hero_page_cases"], proof: [], cta: [] },
    });
    assert.deepEqual(dead(f), ["hero_own"]);
  });

  it("never flags a page banner, and counts pageBannerKey as a use", () => {
    assert.equal(isPageBannerKey("hero_page_contact"), true);
    assert.equal(isPageBannerKey("hero_plaats_veenendaal"), false);
    const config = { ...SEED_RULES_CONFIG, rules: [{ ...SEED_RULES_CONFIG.rules[0]!, plan: { ...SEED_RULES_CONFIG.rules[0]!.plan, pageBannerKey: "hero_banner_x" } }] };
    const f = analyzeRulesConfig(config as never, { variantKeys, deadVariantKeys: { hero: ["hero_banner_x"], proof: [], cta: [] } });
    assert.deepEqual(dead(f), []);
  });

  it("never flags a page's own proof or cta block (owner, 2 Dec 2026: 7 warnings for cta_page_*)", () => {
    assert.equal(isPageOwnedKey("cta", "cta_page_blog"), true);
    assert.equal(isPageOwnedKey("proof", "proof_page_integraties"), true);
    assert.equal(isPageOwnedKey("cta", "cta_demo"), false);
    assert.equal(isPageOwnedKey("cta", "proof_page_x"), false);
    const f = analyzeRulesConfig(SEED_RULES_CONFIG, {
      variantKeys: { hero: [], proof: ["proof_page_integraties", "proof_own"], cta: ["cta_page_blog", "cta_page_case", "cta_own"] },
      deadVariantKeys: { hero: [], proof: ["proof_page_integraties", "proof_own"], cta: ["cta_page_blog", "cta_page_case", "cta_own"] },
    });
    assert.deepEqual(dead(f), ["proof_own", "cta_own"]);
  });

  it("the editor and the assistant pass only non-platform keys", () => {
    for (const f of ["app/dashboard/rules/_components/RulesEditor.tsx", "ai/assistant/tools.ts"]) {
      assert.match(readFileSync(f, "utf8"), /deadVariantKeys: \{\s*hero:\s+\w+\.hero\.filter\(\(e\)\s*=> e\.source !== "platform"\)/, f);
    }
  });
});
