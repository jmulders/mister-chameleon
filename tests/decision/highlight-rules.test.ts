/**
 * Highlight-only rules: one article or use case on the homepage, chosen by
 * industry (or anything else a rule can see), apart from the rule that sets
 * the hero, proof and cta.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import type { StoredRulesConfig } from "@/decision/rules/stored-rule";
import type { DecisionInput }     from "@/decision/types";
import { validateStoredConfig }   from "@/decision/rules/stored-rule";
import { RulesDecisionProvider }  from "@/decision/providers/rules-decision-provider";
import { hashDecisionContext }    from "@/cache/decision-cache";
import { buildJourney, buildInput, RULES_CONFIG } from "../personalization/_fixtures";

let stamp = 0;
function config(rules: unknown[], extra: Record<string, unknown> = {}): StoredRulesConfig {
  stamp += 1;
  return {
    schemaVersion: 1,
    rulesEnabled:  true,
    // Unique per config: compiled rules are cached per config version.
    updatedAt:     `2026-11-29T00:00:${String(stamp).padStart(2, "0")}.000Z`,
    defaultPlan:   RULES_CONFIG.defaultPlan,
    rules,
    ...extra,
  } as unknown as StoredRulesConfig;
}

const branch = (code: string) => ({ type: "field", field: "leadinfoBranchCode", operator: "in", value: [code] });

const HL_BUREAU = {
  id: "uitgelicht.reclamebureau", priority: 0, label: "Uitgelicht, reclamebureau", reason: "bureau",
  highlightOnly: true, condition: branch("73110"),
  plan: { highlightKey: "highlight_reclamebureau" },
};
const HL_INGENIEUR = {
  id: "uitgelicht.ingenieursbureau", priority: 1, label: "Uitgelicht, ingenieursbureau", reason: "ingenieur",
  highlightOnly: true, condition: branch("71120"),
  plan: { highlightKey: "highlight_ingenieursbureau" },
};
const DIRECT_VARIANT = {
  id: "direct_variant", priority: 2, label: "direct variant", reason: "personalise direct traffic",
  condition: { type: "field", field: "source", operator: "equals", value: "direct" },
  plan: { heroKey: "hero_linkedin_vision", proofKey: "proof_vision", ctaKey: "cta_platform" },
};

/** A direct visitor, with or without a Leadinfo SBI code. */
function visitor(code?: string): DecisionInput {
  const input = buildInput(buildJourney({}));
  return code ? ({ ...input, enrichment: { ...(input as { enrichment?: object }).enrichment, leadinfoBranchCode: code } } as DecisionInput) : input;
}

describe("highlight-only rules — engine", () => {
  it("a reclamebureau gets its highlight, and the variant rule still sets the hero", async () => {
    const provider = new RulesDecisionProvider(config([HL_BUREAU, HL_INGENIEUR, DIRECT_VARIANT]));
    const plan = await provider.getHomepagePlan(visitor("73110"));
    assert.equal(plan.highlightKey, "highlight_reclamebureau");
    assert.equal(plan.heroKey, "hero_linkedin_vision");
    assert.equal(provider.lastMatchedRuleId, "direct_variant");
    assert.equal(provider.lastHighlightRuleId, "uitgelicht.reclamebureau");
  });

  it("an ingenieursbureau gets the other highlight", async () => {
    const provider = new RulesDecisionProvider(config([HL_BUREAU, HL_INGENIEUR, DIRECT_VARIANT]));
    const plan = await provider.getHomepagePlan(visitor("71120"));
    assert.equal(plan.highlightKey, "highlight_ingenieursbureau");
  });

  it("an unknown industry gets no highlight, so the slot stays empty", async () => {
    const provider = new RulesDecisionProvider(config([HL_BUREAU, HL_INGENIEUR, DIRECT_VARIANT]));
    const plan = await provider.getHomepagePlan(visitor("62010"));
    assert.equal(plan.highlightKey, undefined);
    assert.equal(provider.lastHighlightRuleId, null);
    const none = await provider.getHomepagePlan(visitor());
    assert.equal(none.highlightKey, undefined);
  });

  it("works on the default plan too, when no variant rule matches", async () => {
    const provider = new RulesDecisionProvider(config([HL_BUREAU]));
    const plan = await provider.getHomepagePlan(visitor("73110"));
    assert.equal(plan.heroKey, RULES_CONFIG.defaultPlan.heroKey);
    assert.equal(plan.highlightKey, "highlight_reclamebureau");
  });

  it("never wins the variant choice, even at the highest priority", async () => {
    const provider = new RulesDecisionProvider(config([HL_BUREAU, DIRECT_VARIANT]));
    await provider.getHomepagePlan(visitor("73110"));
    assert.equal(provider.lastMatchedRuleId, "direct_variant");
  });

  it("the first matching highlight rule by priority wins", async () => {
    const both = { ...HL_INGENIEUR, priority: 5, condition: { type: "field", field: "source", operator: "equals", value: "direct" } };
    const provider = new RulesDecisionProvider(config([HL_BUREAU, both, DIRECT_VARIANT]));
    assert.equal((await provider.getHomepagePlan(visitor("73110"))).highlightKey, "highlight_reclamebureau");
    assert.equal((await provider.getHomepagePlan(visitor())).highlightKey, "highlight_ingenieursbureau");
  });

  it("skips a disabled highlight rule", async () => {
    const provider = new RulesDecisionProvider(config([{ ...HL_BUREAU, enabled: false }, DIRECT_VARIANT]));
    assert.equal((await provider.getHomepagePlan(visitor("73110"))).highlightKey, undefined);
  });

  it("only highlight rules set the highlight: a key on a variant rule or the default plan is dropped", async () => {
    const carrier = { ...DIRECT_VARIANT, plan: { ...DIRECT_VARIANT.plan, highlightKey: "highlight_stray" } };
    const provider = new RulesDecisionProvider(config([carrier], {
      defaultPlan: { ...RULES_CONFIG.defaultPlan, highlightKey: "highlight_stray" },
    }));
    assert.equal((await provider.getHomepagePlan(visitor())).highlightKey, undefined);
  });
});

describe("highlight-only rules — validation", () => {
  const errorsFor = (rule: unknown) => validateStoredConfig(config([rule]));

  it("accepts a highlight-only rule without hero, proof or cta", () => {
    assert.deepEqual(errorsFor(HL_BUREAU), []);
  });

  it("requires a highlightKey", () => {
    const errors = errorsFor({ ...HL_BUREAU, plan: {} });
    assert.ok(errors.some((e) => e.field.endsWith("plan.highlightKey")), JSON.stringify(errors));
  });

  it("refuses a key that is not lowercase letters, digits and underscores", () => {
    const errors = errorsFor({ ...HL_BUREAU, plan: { highlightKey: "Highlight Bureau" } });
    assert.ok(errors.some((e) => e.field.endsWith("plan.highlightKey")), JSON.stringify(errors));
  });

  it("cannot be tag-only or webhook-only as well", () => {
    assert.ok(errorsFor({ ...HL_BUREAU, tagOnly: true, plan: { ...HL_BUREAU.plan, setContext: [{ key: "x", value: true }] } })
      .some((e) => e.field.endsWith("highlightOnly")));
    assert.ok(errorsFor({ ...HL_BUREAU, webhookOnly: true }).some((e) => e.field.endsWith("highlightOnly")));
  });

  it("must be a boolean", () => {
    assert.ok(errorsFor({ ...HL_BUREAU, highlightOnly: "yes" }).some((e) => e.field.endsWith("highlightOnly")));
  });
});

describe("highlight — around the engine", () => {
  it("the session cache sees the SBI code, which arrives a page view later", () => {
    const base = { source: "direct", visitType: "new" };
    assert.notEqual(
      hashDecisionContext(base),
      hashDecisionContext({ ...base, enrichment: { leadinfoBranchCode: "73110" } }),
    );
  });

  it("the AI plan keeps the highlight from the rules", () => {
    const ai = readFileSync("decision/providers/ai-decision-provider.ts", "utf8");
    assert.match(ai, /useAiPlan && fallbackPlan\.highlightKey/);
  });

  it("the homepage fetches, assembles and renders the highlight slot", () => {
    assert.match(readFileSync("experience/compose-experience.ts", "utf8"), /plan\.highlightKey\s+\? cmsProvider\.getFeatureVariant\(plan\.highlightKey\)/);
    const assembler = readFileSync("page-config/assemblers/homepage.ts", "utf8");
    assert.match(assembler, /case "highlight":\s+return experience\.plan\.highlightKey \?\? null;/);
    assert.match(assembler, /highlight: experience\.highlight \?\? undefined/);
    const renderer = readFileSync("components/platform/TemplateRenderer.tsx", "utf8");
    assert.match(renderer, /case "highlight":\s+if \(!contextData\.highlight\) return null;\s+return renderFeatureSlot\(contextData\.highlight/);
  });
});
