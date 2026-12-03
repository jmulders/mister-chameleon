import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findActiveTab, sectionHeaderCta } from "@/lib/layout/active-section-tab";

const tabs = [
  { label: "Over ons", href: "/over-ons" },
  { label: "Werken bij", href: "/werken-bij", navHandle: "werken_bij_nav", cta: { label: "Solliciteer", href: "/werken-bij/solliciteren" } },
];
const demo = { label: "Plan een demo", href: "/contact" };

describe("active section tab", () => {
  it("finds the tab a page falls under, also for a nested page", () => {
    assert.equal(findActiveTab(tabs, "/werken-bij")?.label, "Werken bij");
    assert.equal(findActiveTab(tabs, "/werken-bij/arbeidsvoorwaarden")?.label, "Werken bij");
    assert.equal(findActiveTab(tabs, "/functies"), undefined);
  });
  it("does not take a page that only starts with the same letters", () => {
    assert.equal(findActiveTab(tabs, "/werken-bijzonder"), undefined);
  });
  it("swaps the header button inside the section only", () => {
    assert.equal(sectionHeaderCta(tabs, "/werken-bij/missie-en-waarden", demo)?.label, "Solliciteer");
    assert.equal(sectionHeaderCta(tabs, "/over-ons", demo)?.label, "Plan een demo");
    assert.equal(sectionHeaderCta(null, "/werken-bij", demo)?.label, "Plan een demo");
  });
});
