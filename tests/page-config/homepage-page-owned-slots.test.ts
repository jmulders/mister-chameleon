/**
 * The homepage keeps a section it owns.
 *
 * A CMS home page that names its own block in a slot (`hero_page_home`,
 * `feature_page_home`) must render that block, in the variant for the audience
 * the rules picked, exactly like an inner page. Before, the homepage engine
 * swapped every slot for the rule's key, so a tenant without its own
 * `hero_default` got the platform's generic copy.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import type { HomepageExperience } from "@/experience/types";
import type { PageSectionData }    from "@/cms/types";
import { buildHomepagePageConfig } from "@/page-config/assemblers/homepage";

const experience = {
  hero:  { title: "Generic hero" },
  proof: { title: "Generic proof", items: [] },
  cta:   { title: "Generic cta" },
  plan:  { heroKey: "hero_frissel_spoed", proofKey: "proof_default", ctaKey: "cta_default", reason: "test" },
} as unknown as HomepageExperience;

const enabled = new Set(["hero", "proof", "cta"] as const);

function slots(sections: PageSectionData[]) {
  const { pageConfig } = buildHomepagePageConfig(experience, sections, enabled as never);
  return pageConfig.pageItems.flatMap((i) => (i.kind === "slot" ? [i.slot] : []));
}

describe("homepage: sections the page owns", () => {
  it("keeps the page's own block and prefers the audience the rules picked", () => {
    const got = slots([
      { _type: "contextSlot", _key: "h", slotId: "hero",    variantKey: "hero_page_home" },
      { _type: "contextSlot", _key: "f", slotId: "feature", variantKey: "feature_page_home" },
      { _type: "contextSlot", _key: "p", slotId: "proof",   variantKey: "proof_page_home" },
      { _type: "contextSlot", _key: "c", slotId: "cta",     variantKey: "cta_page_home" },
    ]);
    assert.deepEqual(
      got.map((s) => [s.slotId, s.variantKey, s.preferredVariantKey]),
      [
        ["hero",    "hero_page_home",    "hero_frissel_spoed"],
        ["feature", "feature_page_home", "hero_frissel_spoed"],
        ["proof",   "proof_page_home",   "hero_frissel_spoed"],
        ["cta",     "cta_page_home",     "hero_frissel_spoed"],
      ],
    );
  });

  it("leaves a slot with a generic key to the rules, as before", () => {
    const got = slots([
      { _type: "contextSlot", _key: "h", slotId: "hero",  variantKey: "hero_default" },
      { _type: "contextSlot", _key: "c", slotId: "cta",   variantKey: "cta_default" },
    ]);
    assert.deepEqual(
      got.map((s) => [s.slotId, s.variantKey, s.preferredVariantKey]),
      [
        ["hero", "hero_frissel_spoed", undefined],
        ["cta",  "cta_default",        undefined],
      ],
    );
  });

  it("puts the owned slot in contextSlots too, so the debug panel shows the real key", () => {
    const { pageConfig } = buildHomepagePageConfig(
      experience,
      [{ _type: "contextSlot", _key: "h", slotId: "hero", variantKey: "hero_page_home" }],
      enabled as never,
    );
    assert.equal(pageConfig.contextSlots.find((s) => s.slotId === "hero")?.variantKey, "hero_page_home");
  });
});
