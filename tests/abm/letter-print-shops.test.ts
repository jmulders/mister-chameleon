/**
 * ABM letters — the print shops behind Mister Chameleon print: which shop an
 * order goes to, and the shop's own link per order.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  parseRegions, shopServesPostcode, pickPrintShop, shopCanTakeOrders, orderMargin, printShopFromRow, type PrintShop,
} from "../../lib/abm/letters/print-shops.ts";
import { RESERVED_SLUGS } from "../../lib/abm/letters/short-link.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const shop = (o: Partial<PrintShop>): PrintShop => ({
  id: "s", name: "Shop", email: "orders@shop.nl", contactName: "", phone: "", costCents: 150, regions: "",
  active: true, dpaSignedOn: "2026-12-01", notes: "", ...o,
});

describe("postcode areas", () => {
  it("reads ranges of the first two digits, empty = whole country", () => {
    assert.deepEqual(parseRegions("10-19, 35"), [[10, 19], [35, 35]]);
    assert.deepEqual(parseRegions("19-10"), [[10, 19]]);
    assert.equal(parseRegions(""), null);
    assert.equal(parseRegions("Utrecht"), null);
  });
  it("serves a postcode in its areas", () => {
    assert.ok(shopServesPostcode("10-19", "1234 AB"));
    assert.ok(!shopServesPostcode("10-19", "3511 AA"));
    assert.ok(shopServesPostcode("", "9999 ZZ"));
    assert.ok(!shopServesPostcode("10-19", ""));
  });
});

describe("which shop gets an order", () => {
  const north = shop({ id: "n", name: "Noord", regions: "80-99", costCents: 140 });
  const west  = shop({ id: "w", name: "West", regions: "10-29", costCents: 160 });
  const all   = shop({ id: "a", name: "Landelijk", regions: "", costCents: 180 });

  it("the one serving most addresses", () => {
    assert.equal(pickPrintShop([north, west, all], ["1011 AA", "2011 BB", "9711 CC"])?.id, "a");
    assert.equal(pickPrintShop([north, west], ["1011 AA", "2011 BB", "9711 CC"])?.id, "w");
  });
  it("the cheapest on a tie", () => {
    assert.equal(pickPrintShop([all, shop({ id: "c", name: "Goedkoop", costCents: 120 })], ["1011 AA"])?.id, "c");
  });
  it("never a shop without a signed agreement, paused, or without email", () => {
    assert.equal(pickPrintShop([shop({ dpaSignedOn: null }), shop({ active: false }), shop({ email: "" })], ["1011 AA"]), null);
    assert.ok(!shopCanTakeOrders(shop({ dpaSignedOn: null })));
    assert.ok(shopCanTakeOrders(shop({})));
  });
  it("none when no shop serves any address", () => {
    assert.equal(pickPrintShop([north], ["1011 AA"]), null);
  });
});

describe("margin and rows", () => {
  it("revenue minus what the shop charges", () => {
    assert.deepEqual(orderMargin(2250, 1600), { revenue: 2250, cost: 1600, margin: 650 });
    assert.deepEqual(orderMargin(2250, null), { revenue: 2250, cost: null, margin: null });
  });
  it("reads a row", () => {
    const s = printShopFromRow({ id: "x", name: "N", email: "e@x.nl", cost_cents: 155, dpa_signed_on: "2026-12-01T00:00:00Z", active: false });
    assert.deepEqual([s.costCents, s.dpaSignedOn, s.active], [155, "2026-12-01", false]);
  });
});

describe("the shop's link", () => {
  const svc = read("lib/abm/letters/print-shop-service.ts");

  it("stores only a hash of a random token, and the link expires", () => {
    assert.match(svc, /const token = randomBytes\(32\)\.toString\("base64url"\)/);
    assert.match(svc, /shop_token_hash: hashShopToken\(token\), shop_token_expires_at: expires\.toISOString\(\)/);
    assert.match(svc, /if \(order\.status === "cancelled" \|\| !\(expires > Date\.now\(\)\)\) return null;/);
  });

  it("only goes to a shop that may take orders, and another shop invalidates the old link", () => {
    assert.match(svc, /if \(!shop \|\| !shopCanTakeOrders\(shop\)\) return \{ ok: false/);
    assert.match(svc, /\.\.\.\(same \? \{\} : \{ shop_token_hash: null, shop_token_expires_at: null, sent_to_shop_at: null \}\)/);
  });

  it("the PDF is only there while the order is open", () => {
    assert.match(read("app/api/print-order/[token]/pdf/route.ts"), /if \(!found \|\| \(found\.order\.status !== "ordered" && found\.order\.status !== "printing"\)\)/);
  });

  it("the page is not indexed and sends no referrer, the path is never a vanity link", () => {
    const page = read("app/print-order/[token]/page.tsx");
    assert.match(page, /robots:\s+\{ index: false, follow: false \}/);
    assert.match(page, /referrer: "no-referrer"/);
    assert.ok(RESERVED_SLUGS.has("print-order"));
  });

  it("platform actions for shops need a superadmin", () => {
    const a = read("app/admin/platform/print-orders/actions.ts");
    for (const fn of ["listPrintShopsAction", "savePrintShopAction", "assignPrintShopAction", "sendOrderToShopAction"]) {
      assert.match(a, new RegExp(`export async function ${fn}[\\s\\S]{0,200}requireSuperAdminAction\\(\\)`));
    }
  });

  it("a new order is given to a shop right away", () => {
    assert.match(read("app/admin/tenants/[tenantId]/content/letters/actions.ts"), /if \(res\.ok\) await autoAssignPrintShop\(res\.order\.id\);/);
  });

  it("the migration adds the shops and the link columns", () => {
    const sql = read("supabase/migrations/20240101000212_print_shops.sql");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.print_shops/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS shop_token_hash/);
    assert.match(sql, /ALTER TABLE public\.print_shops ENABLE ROW LEVEL SECURITY/);
  });
});
