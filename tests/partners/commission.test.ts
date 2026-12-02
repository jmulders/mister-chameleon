/**
 * Partner commission (owner, 2 Dec 2026: build the partner discount and show
 * what the agency earns, per month and per year).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  computePartnerCommission, commissionOn, formatBp, parsePercentToBp, yearlyRunRateCents,
  type CommissionInvoice,
} from "../../lib/partners/commission.ts";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const inv = (tenantId: string, netCents: number, issued: string, paid: string | null, kind = "subscription"): CommissionInvoice =>
  ({ tenantId, kind, netCents, issuedAt: `${issued}T10:00:00Z`, paidAt: paid ? `${paid}T10:00:00Z` : null });

describe("rates", () => {
  it("parses and formats percentages as basis points", () => {
    assert.equal(parsePercentToBp("20"), 2000);
    assert.equal(parsePercentToBp("12,5"), 1250);
    assert.equal(parsePercentToBp("12.5%"), 1250);
    assert.equal(parsePercentToBp("0"), 0);
    for (const bad of ["", "101", "-1", "abc", "1.234"]) assert.equal(parsePercentToBp(bad), null, bad);
    assert.equal(formatBp(2000), "20%");
    assert.equal(formatBp(1250), "12,5%");
  });

  it("rounds commission to whole cents", () => {
    assert.equal(commissionOn(14900, 2000), 2980);
    assert.equal(commissionOn(12314, 1250), 1539);
  });
});

describe("computePartnerCommission", () => {
  const invoices = [
    inv("a", 34900, "2026-01-05", "2026-01-06"),   // this year, before last 30 days
    inv("a", 34900, "2025-12-10", "2025-12-11"),   // last year, within 12 months
    inv("a", 34900, "2026-11-20", "2026-11-21"),   // last 30 days
    inv("a", 34900, "2026-12-01", null),           // open: expected only
    inv("a", 5000, "2026-11-22", "2026-11-22", "credit_bundle"), // not a subscription
    inv("b", 74900, "2026-06-01", "2026-06-02"),   // own rate 10%
    inv("b", 74900, "2026-02-01", "2026-02-02"),   // before b's start date
    inv("c", 14900, "2026-11-01", "2026-11-02"),   // not linked
  ];
  const links = [
    { tenantId: "a", commissionBp: null, since: "2025-01-01" },
    { tenantId: "b", commissionBp: 1000, since: "2026-03-01" },
  ];
  const r = computePartnerCommission(links, 2000, invoices, [5000], NOW);

  it("counts paid subscription invoices of linked tenants from their start date", () => {
    const a = r.clients.find((x) => x.tenantId === "a")!;
    assert.equal(a.paidInvoices, 3);
    assert.equal(a.paidNetCents, 3 * 34900);
    assert.equal(a.earnedCents, 3 * 6980);
    assert.equal(a.expectedCents, 6980);
    const b = r.clients.find((x) => x.tenantId === "b")!;
    assert.equal(b.commissionBp, 1000);
    assert.equal(b.earnedCents, 7490);
    assert.equal(r.clients.some((x) => x.tenantId === "c"), false);
  });

  it("splits earnings into last 30 days, this year and last 12 months", () => {
    assert.equal(r.earnedLast30Cents, 6980);
    assert.equal(r.earnedThisYearCents, 2 * 6980 + 7490);
    assert.equal(r.earnedLast12mCents, 3 * 6980 + 7490);
  });

  it("outstanding is earned minus payouts", () => {
    assert.equal(r.earnedCents, 3 * 6980 + 7490);
    assert.equal(r.paidOutCents, 5000);
    assert.equal(r.outstandingCents, r.earnedCents - 5000);
  });
});

describe("yearlyRunRateCents", () => {
  const invoices = [inv("a", 34900, "2026-10-01", "2026-10-02"), inv("a", 34900, "2026-11-01", "2026-11-02"), inv("y", 334800, "2026-03-01", "2026-03-02")];
  it("monthly plans count twelve times, annual ones once, inactive ones not", () => {
    assert.equal(yearlyRunRateCents(invoices, "a", 2000, "monthly", "active"), 6980 * 12);
    assert.equal(yearlyRunRateCents(invoices, "y", 2000, "annual", "active"), 66960);
    assert.equal(yearlyRunRateCents(invoices, "a", 2000, "monthly", "trialing"), 0);
    assert.equal(yearlyRunRateCents(invoices, "z", 2000, "monthly", "active"), 0);
  });
});

describe("platform wiring", () => {
  const actions = readFileSync("app/admin/platform/partners/actions.ts", "utf8");

  it("every write is super-admin only", () => {
    for (const fn of ["createPartnerAction", "updatePartnerAction", "linkTenantAction", "unlinkTenantAction", "recordPartnerPayoutAction"]) {
      const body = actions.slice(actions.indexOf(`export async function ${fn}`));
      assert.match(body.slice(0, 400), /await guardWrite\(\)/, fn);
    }
    assert.match(actions, /requireSuperAdminAction\(\)[\s\S]*isSuperAdmin\(session\)/);
  });

  it("only subscription invoices are read", () => {
    assert.match(actions, /\.from\("invoices"\)[\s\S]{0,200}\.eq\("kind", "subscription"\)/);
  });

  it("the migration creates the three tables with RLS on", () => {
    const sql = readFileSync("supabase/migrations/20240101000200_partner_commission.sql", "utf8");
    for (const t of ["partners", "partner_tenants", "partner_payouts"]) {
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t}\\b`));
      assert.match(sql, new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY`));
    }
  });

  it("the platform menu links to Partners", () => {
    assert.match(readFileSync("components/admin/AdminNav.tsx", "utf8"), /label: "Partners",\s+href: "\/admin\/platform\/partners"/);
  });
});
