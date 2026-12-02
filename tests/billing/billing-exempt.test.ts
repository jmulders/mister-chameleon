/**
 * The platform's own tenant is never billed for enrichment (owner, 2 Dec 2026),
 * and no pipeline run reaches a paid source past a blocked wallet: the stale
 * refresh ran the unfiltered chain, so statamic's suspended wallet still made
 * paid lookups, each logged with 0 credits.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { isBillingExempt, parseBillingExempt } from "../../billing/billing-exempt.ts";

const read = (p: string) => readFileSync(p, "utf8");

describe("BILLING_EXEMPT_TENANTS", () => {
  it("parses a comma list", () => {
    assert.deepEqual([...parseBillingExempt(" statamic, nascita ,")], ["statamic", "nascita"]);
    assert.equal(parseBillingExempt("").size, 0);
  });
  it("matches only listed tenants", () => {
    assert.equal(isBillingExempt("statamic", "statamic"), true);
    assert.equal(isBillingExempt("uitwerkplek", "statamic"), false);
    assert.equal(isBillingExempt(null, "statamic"), false);
    assert.equal(isBillingExempt("statamic", undefined), false);
  });
});

describe("wiring", () => {
  it("the wallet guard never blocks an exempt tenant", () => {
    const src = read("billing/enrichment-guard.ts");
    const fn = src.slice(src.indexOf("export async function checkWalletForEnrichment"));
    assert.ok(fn.indexOf("isBillingExempt(tenantId)") < fn.indexOf(".from(\"tenant_wallets\")"));
  });

  it("the tracker records an exempt tenant without a debit and with 0 credits", () => {
    const src = read("billing/enrichment-tracker.ts");
    assert.match(src, /if \(creditCostToDeduct > 0 && !simulated && !exempt\) \{/);
    assert.match(src, /const chargedCredits = walletDebitSucceeded && !exempt \? creditCostToDeduct : 0;/);
    assert.match(src, /exempt && creditCostToDeduct > 0 \? BILLING_EXEMPT_CODE/);
  });

  it("the stale refresh goes through the wallet guard, as every other run", () => {
    const src = read("decision/context/build-decision-context.ts");
    const refresh = src.slice(src.indexOf("if (isStale && stagedEnrichers && stagedEnrichers.length > 0)"));
    const guardAt = refresh.indexOf("await applyWalletGuard(");
    const runAt   = refresh.indexOf("runStagedPipeline(");
    assert.ok(guardAt > 0 && guardAt < runAt, "guard before the refresh run");
    assert.match(refresh.slice(runAt, runAt + 60), /runStagedPipeline\(\s*refreshEnrichers,/);
    assert.match(src, /const guarded = await applyWalletGuard\(billingClient, tenantId, sessionId, stagedEnrichers\);/);
  });
});
