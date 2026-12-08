/**
 * "View as" (owner, 8 Dec 2026): from Pages × audiences an operator opens a
 * page of the site as one rule's audience sees it. The site route writes the
 * scenario cookie, the engine serves that rule as if it matched, counts no
 * fire, and the site shows a bar to stop it.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RulesDecisionProvider } from "@/decision/providers/rules-decision-provider";
import { viewAsRuleOf, parseScenarioCookie } from "@/lib/scenario/server-scenario";
import { isViewAsRuleId, viewAsTarget, viewAsCookieValue, viewAsHref } from "@/lib/scenario/view-as";
import { buildPageAudienceMatrix } from "@/lib/adaptive-blocks/page-audience-matrix";
import { buildJourney, buildInput, RULES_CONFIG } from "./_fixtures";

describe("view-as helpers", () => {
  it("only go to a path on the same site", () => {
    assert.equal(viewAsTarget("/diensten/inspectie"), "/diensten/inspectie");
    for (const bad of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/a\nb"]) {
      assert.equal(viewAsTarget(bad as string | null), "/", String(bad));
    }
  });

  it("accept rule ids only as short slugs", () => {
    assert.ok(isViewAsRuleId("preset.google_campaign"));
    assert.ok(!isViewAsRuleId("a b"));
    assert.ok(!isViewAsRuleId("<script>"));
    assert.ok(!isViewAsRuleId("x".repeat(121)));
  });

  it("write a cookie the scenario parser reads back", () => {
    const overrides = parseScenarioCookie(`mc_scenario=${viewAsCookieValue("r-bureau", "Rol Bureau (Bureaus)")}`);
    assert.equal(viewAsRuleOf(overrides), "r-bureau");
    assert.equal(overrides?._viewAsLabel, "Rol Bureau (Bureaus)");
    assert.equal(viewAsRuleOf({ _viewAsRule: "a b" }), null);
  });

  it("link to the site's own route", () => {
    assert.equal(
      viewAsHref("https://frissel.example/", "r-1", "Rol", "/contact"),
      "https://frissel.example/api/view-as?rule=r-1&label=Rol&path=%2Fcontact",
    );
  });
});

describe("the engine serves the viewed rule", () => {
  const rules = RULES_CONFIG.rules.filter((r) => r.tagOnly !== true && !r.webhookOnly);

  it("returns that rule's plan whatever the visitor looks like", async () => {
    const normal = await new RulesDecisionProvider(RULES_CONFIG).getHomepagePlan(buildInput(buildJourney({ funnelStage: "awareness" })));
    // A rule this visitor would not get, so the test proves the forcing.
    const other = rules.find((r) => r.enabled !== false && r.plan.heroKey && r.plan.heroKey !== normal.heroKey)!;
    assert.ok(other, "fixture has a rule with another hero");
    const input = { ...buildInput(buildJourney({ funnelStage: "awareness" })), viewAsRuleId: other.id } as Parameters<RulesDecisionProvider["getHomepagePlan"]>[0];
    const plan = await new RulesDecisionProvider(RULES_CONFIG).getHomepagePlan(input);
    assert.equal(plan.heroKey, other.plan.heroKey);
  });

  it("an unknown id falls back to normal evaluation", async () => {
    const normal = await new RulesDecisionProvider(RULES_CONFIG).getHomepagePlan(buildInput(buildJourney({ funnelStage: "awareness" })));
    const input = { ...buildInput(buildJourney({ funnelStage: "awareness" })), viewAsRuleId: "no-such-rule" } as Parameters<RulesDecisionProvider["getHomepagePlan"]>[0];
    const plan = await new RulesDecisionProvider(RULES_CONFIG).getHomepagePlan(input);
    assert.equal(plan.heroKey, normal.heroKey);
  });

  it("counts no fire and sends no webhook for a preview", () => {
    const src = readFileSync("decision/providers/rules-decision-provider.ts", "utf8");
    assert.equal((src.match(/!ctx\.isBot && !preview/g) ?? []).length, 3);
  });
});

describe("site wiring", () => {
  it("the route sets the cookie and redirects on this host", () => {
    const route = readFileSync("app/api/view-as/route.ts", "utf8");
    assert.match(route, /new URL\(viewAsTarget\(params\.get\("path"\)\), request\.nextUrl\.origin\)/);
    assert.match(route, /if \(!isViewAsRuleId\(rule\)\) return res;/);
  });

  it("the site layout shows the bar", () => {
    assert.match(readFileSync("app/(site)/layout.tsx", "utf8"), /<ViewAsBar \/>/);
  });
});

describe("Pages × audiences: the home row", () => {
  const SLOTS = ["hero", "proof", "cta", "feature"];
  const v = (variantKey: string, label: string) => ({ variantKey, label, content: { title: label, subtitle: "" } });
  const blocks = [
    { key: "hero_page_functies", adaptiveVariants: [v("hero_role_bureau", "Rol Bureau")] },
    { key: "hero_role_bureau",   adaptiveVariants: [] },
    { key: "cta_bureau",         adaptiveVariants: [] },
    { key: "proof_generic",      adaptiveVariants: [] },
  ];
  const usage = {
    hero_role_bureau: [{ ruleId: "r-bureau", label: "Bureaus", field: "heroKey", isDefault: false }],
    cta_bureau:       [{ ruleId: "r-bureau", label: "Bureaus", field: "ctaKey",  isDefault: false }],
    proof_generic:    [{ ruleId: "__default__", label: "Default", field: "proofKey", isDefault: true }],
  };

  it("lists the blocks the audience's rules pick, in slot order", () => {
    const m = buildPageAudienceMatrix(SLOTS, blocks, usage, null);
    assert.deepEqual(m.groups[0].home.hero_role_bureau, [
      { slot: "hero", blockKey: "hero_role_bureau" },
      { slot: "cta",  blockKey: "cta_bureau" },
    ]);
  });

  it("is left out when the home page has blocks of its own (it is a row already)", () => {
    const withHome = [...blocks, { key: "hero_page_home", adaptiveVariants: [v("hero_role_bureau", "Rol Bureau")] }];
    const m = buildPageAudienceMatrix(SLOTS, withHome, usage, null);
    assert.deepEqual(m.groups[0].home, {});
    assert.ok(m.groups[0].pages.some((p) => p.id === "home"));
  });

  it("the grid draws the row and a view link per cell", () => {
    const ui = readFileSync("app/admin/tenants/[tenantId]/personalization/blocks/_components/PageAudienceMatrix.tsx", "utf8");
    assert.match(ui, /data-testid="matrix-home-row"/);
    assert.match(ui, /viewAsLink\(viewAs, a, "\/"\)/);
    assert.match(ui, /viewAsLink\(viewAs, a, pagePath\(page\.id, viewAs\.pagePaths\)\)/);
  });

  it("no view links for a customer's own site", () => {
    const page = readFileSync("app/admin/tenants/[tenantId]/personalization/blocks/page.tsx", "utf8");
    assert.match(page, /if \(tenant && resolveSiteMode\(tenant\) !== "embed"\)/);
  });
});
