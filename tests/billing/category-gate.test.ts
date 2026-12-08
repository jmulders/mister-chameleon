/**
 * The cost-control switches on the billing page stop their category's paid
 * enrichments. They were saved but read nowhere.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { categoryOfStage, disabledCategories, filterStagesByCategory } from "@/billing/category-gate";

describe("category gate", () => {
  it("knows the category of paid stages, including those billed elsewhere", () => {
    assert.equal(categoryOfStage("IPinfo Lite"), "recognition");
    assert.equal(categoryOfStage("Weather"), "adaptation");
    assert.equal(categoryOfStage("HubSpot CRM"), "brainpower");
    assert.equal(categoryOfStage("GA4 History"), "brainpower");
    assert.equal(categoryOfStage("Leadinfo"), "recognition");
    assert.equal(categoryOfStage("geo:headers"), null);
  });
  it("removes the stages of a switched-off category and keeps free ones", () => {
    const stages = [{ label: "IPinfo Lite" }, { label: "Weather" }, { label: "geo:maxmind" }, { label: "GA4 History" }];
    const { kept, removed } = filterStagesByCategory(stages, new Set(["adaptation", "brainpower"] as const));
    assert.deepEqual(kept.map((s) => s.label), ["IPinfo Lite", "geo:maxmind"]);
    assert.deepEqual(removed, ["Weather", "GA4 History"]);
  });
  it("reads the stored switches: only an explicit false is off", () => {
    assert.deepEqual([...disabledCategories({ enabledCategories: { recognition: true, adaptation: false } })], ["adaptation"]);
    assert.equal(disabledCategories(null).size, 0);
  });
  it("is used by the pipeline, the AI generation guard and the Leadinfo route", () => {
    assert.match(readFileSync("decision/context/build-decision-context.ts", "utf8"), /filterStagesByCategory\(filtered, disabled\)/);
    assert.match(readFileSync("billing/ai-generation-guard.ts", "utf8"), /\.has\("brainpower"\)/);
    assert.match(readFileSync("app/api/enrichment/leadinfo/route.ts", "utf8"), /\.has\("recognition"\)/);
  });
});
