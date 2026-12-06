/**
 * A home page that fills its hero from its own block keeps the rule's plan.
 *
 * Frissel demo, 6 Dec 2026: the spoed rule picked heroKey "hero_spoed", a
 * variant of the home page's own block `hero_page_home`. No standalone block
 * "hero_spoed" exists, so the composer dropped the whole plan for the fallback:
 * every audience saw the default hero and the rule's notification was lost.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";

import { composeHomepageExperience } from "@/experience/compose-experience";
import { homepageOwnedSlotKeys }     from "@/page-config/assemblers/homepage";
import type { CMSProvider }          from "@/cms";
import type { ExperiencePlan }        from "@/decision/types";
import type { DecisionProvider }      from "@/decision/providers/decision-provider";
import type { PageSectionData }      from "@/cms/types";
import { buildInput, buildJourney }  from "../personalization/_fixtures";

const SPOED_PLAN: ExperiencePlan = {
  heroKey:         "hero_spoed",
  proofKey:        "proof_default",
  ctaKey:          "cta_default",
  notificationKey: "notification_urgency",
  reason:          "Spoedzoeker",
} as unknown as ExperiencePlan;

const decider = { getHomepagePlan: async () => ({ ...SPOED_PLAN }) } as unknown as DecisionProvider;

/** Blocks that exist: the page's own hero, the defaults, the notification. */
const HEROES: Record<string, unknown> = {
  hero_page_home: { id: "hero_page_home", title: "Het juiste klimaat", subtitle: "", ctas: [] },
  hero_default:   { id: "hero_default",   title: "Platform default",   subtitle: "", ctas: [] },
};
const cms = {
  getHeroVariant:         async (k: string) => HEROES[k] ?? null,
  getProofVariant:        async (k: string) => (k === "proof_default" ? { id: k, title: "Proof", items: [] } : null),
  getCTAVariant:          async (k: string) => (k === "cta_default" ? { id: k, title: "CTA", text: "", cta: { label: "x", href: "/" } } : null),
  getNotificationVariant: async (k: string) => (k === "notification_urgency" ? { id: k, title: "Bel nu" } : null),
  getFeatureVariant:      async () => null,
  getConversionVariant:   async () => null,
} as unknown as CMSProvider;

const input = buildInput(buildJourney({}));

describe("homepage: a slot from the page's own block keeps the plan", () => {
  it("keeps the rule's hero key and notification when the hero is page-owned", async () => {
    const { experience, meta } = await composeHomepageExperience(input, decider, cms, undefined, {
      pageOwnedKeys: { hero: "hero_page_home" },
    });
    assert.equal(meta.usedFallback, false);
    assert.equal(experience.plan.heroKey, "hero_spoed");
    assert.equal(experience.notification?.id, "notification_urgency");
    // Stand-in content until the renderer fetches the owned slot itself.
    assert.equal(experience.hero.id, "hero_page_home");
  });

  it("still falls back when the slot is not page-owned", async () => {
    const { experience, meta } = await composeHomepageExperience(input, decider, cms);
    assert.equal(meta.usedFallback, true);
    assert.notEqual(experience.plan.heroKey, "hero_spoed");
  });

  it("reads the owned slots from the home page's sections", () => {
    const sections = [
      { _type: "contextSlot", slotId: "hero",    variantKey: "hero_page_home" },
      { _type: "contextSlot", slotId: "proof",   variantKey: "proof_default" },
      { _type: "contextSlot", slotId: "cta",     variantKey: "cta_page_home", enabled: false },
      { _type: "contextSlot", slotId: "feature", variantKey: "feature_page_home" },
    ] as unknown as PageSectionData[];
    assert.deepEqual(
      [...homepageOwnedSlotKeys(sections)],
      [["hero", "hero_page_home"], ["feature", "feature_page_home"]],
    );
  });
});
