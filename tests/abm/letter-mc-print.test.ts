/**
 * ABM letters — Mister Chameleon print: a tenant orders printing and posting,
 * paid per letter from the wallet; the platform handles the order.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  printServiceFrom, orderTotalCents, canCancelOrder, nextOrderStep, recipientStatusFor, partOf, euros, printOrderFromRow,
} from "../../lib/abm/letters/print-orders.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("the service setting", () => {
  it("is off without a row, and off without a price", () => {
    assert.equal(printServiceFrom(null).enabled, false);
    assert.equal(printServiceFrom({ enabled: true, priceCents: 0 }).enabled, false);
    assert.deepEqual(printServiceFrom({ enabled: true, priceCents: 185.4, note: "NL" }), { enabled: true, priceCents: 185, note: "NL" });
    assert.equal(printServiceFrom({ enabled: true, priceCents: -5 }).priceCents, 0);
  });
});

describe("an order", () => {
  it("costs letters times the price", () => {
    assert.equal(orderTotalCents(12, 185), 2220);
    assert.equal(orderTotalCents(0, 185), 0);
    assert.equal(euros(2220).replace(/\s/g, " "), "€ 22,20");
  });

  it("goes ordered → printing → posted, and can only be cancelled before printing", () => {
    assert.equal(nextOrderStep("ordered"), "printing");
    assert.equal(nextOrderStep("printing"), "posted");
    assert.equal(nextOrderStep("posted"), null);
    assert.equal(nextOrderStep("cancelled"), null);
    assert.ok(canCancelOrder("ordered"));
    assert.ok(!canCancelOrder("printing"));
    assert.deepEqual(["ordered", "printing", "posted"].map((s) => recipientStatusFor(s as "ordered")), ["queued", "printing", "dispatched"]);
  });

  it("reads a row, and an unknown status reads as ordered", () => {
    const o = printOrderFromRow({ id: "o", tenant_id: "t", campaign_id: null, campaign_name: "Q1", letters: 3, price_cents: 100, total_cents: 300, status: "weird", ordered_at: "x" });
    assert.equal(o.status, "ordered");
    assert.equal(o.totalCents, 300);
  });

  it("is printed in parts of 100", () => {
    const p = partOf(Array.from({ length: 230 }, (_, i) => i), 3, 100);
    assert.deepEqual([p.parts, p.part, p.items.length, p.items[0]], [3, 3, 30, 200]);
  });
});

describe("the flow on the server", () => {
  const svc = read("lib/abm/letters/print-service.ts");

  it("debits the wallet before it takes the letters, and drops the order when that fails", () => {
    const debit = svc.indexOf("await debitWallet(");
    const take  = svc.indexOf('provider: MC_PRINT_PROVIDER, provider_ref: order.id');
    assert.ok(debit > 0 && take > debit);
    assert.match(svc, /if \(!debit\.success\) \{\s*await db\(\)\.from\("abm_print_orders"\)\.delete\(\)\.eq\("id", order\.id\);/);
  });

  it("refunds letters that changed while ordering, and the whole order on cancel", () => {
    assert.match(svc, /await refund\(tenantId, back, order\.id,/);
    assert.match(svc, /await refund\(order\.tenantId, order\.totalCents, id,/);
    assert.match(svc, /creditWallet\(walletClient\(\), tenantId, cents, "top_up_refund", "letter_print", orderId, note, "refund"\)/);
  });

  it("only one cancel or step wins (the status must still match)", () => {
    assert.match(svc, /\.eq\("id", id\)\.eq\("status", "ordered"\)\.select\("id"\)/);
    assert.match(svc, /\.eq\("id", id\)\.eq\("status", order\.status\)\.select\("id"\)/);
  });

  it("Stannp's cancel leaves orders of Mister Chameleon alone", () => {
    assert.match(read("lib/abm/letters/letter-sending.ts"), /data\.provider !== "stannp"/);
  });
});

describe("guards and wiring", () => {
  it("tenant actions check the tenant, platform actions the superadmin, the PDF route too", () => {
    assert.match(read("app/admin/tenants/[tenantId]/content/letters/actions.ts"), /export async function placePrintOrderAction[\s\S]{0,120}requireTenantAction\(tenantId\)/);
    const platform = read("app/admin/platform/print-orders/actions.ts");
    for (const fn of ["savePrintServiceAction", "listPrintOrdersAction", "advancePrintOrderAction", "cancelPrintOrderAsAdminAction"]) {
      assert.match(platform, new RegExp(`export async function ${fn}[\\s\\S]{0,160}requireSuperAdminAction\\(\\)`));
    }
    assert.match(read("app/api/admin/platform/print-orders/[orderId]/pdf/route.ts"), /guardSuperAdminRoute\(\)/);
  });

  it("the migration has the order table with RLS, and it is removed with its tenant", () => {
    const sql = read("supabase/migrations/20240101000211_abm_print_orders.sql");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.abm_print_orders/);
    assert.match(sql, /CHECK \(status IN \('ordered', 'printing', 'posted', 'cancelled'\)\)/);
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(read("lib/provisioning/tenant-teardown.ts"), /"abm_print_orders",/);
  });

  it("the platform menu has Print orders", () => {
    assert.match(read("components/admin/AdminNav.tsx"), /label: "Print orders",\s+href: "\/admin\/platform\/print-orders"/);
  });
});
