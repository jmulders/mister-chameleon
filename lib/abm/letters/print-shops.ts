/**
 * ABM letters — the print shops behind Mister Chameleon print (pure): which
 * shop an order goes to, the postcode areas a shop serves, and the margin.
 * Server side in print-service.ts. Migration 212. Unit-tested.
 */

export interface PrintShop {
  id:          string;
  name:        string;
  email:       string;
  contactName: string;
  phone:       string;
  /** What the shop charges per letter, in cents. */
  costCents:   number;
  /** Postcode areas, e.g. "10-19, 35"; empty = the whole country. */
  regions:     string;
  active:      boolean;
  /** Date the data processing agreement was signed (YYYY-MM-DD), or null. */
  dpaSignedOn: string | null;
  notes:       string;
}

export function printShopFromRow(r: Record<string, unknown>): PrintShop {
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    id:          String(r.id),
    name:        s(r.name),
    email:       s(r.email),
    contactName: s(r.contact_name),
    phone:       s(r.phone),
    costCents:   Number(r.cost_cents ?? 0) || 0,
    regions:     s(r.regions),
    active:      r.active !== false,
    dpaSignedOn: typeof r.dpa_signed_on === "string" && r.dpa_signed_on ? r.dpa_signed_on.slice(0, 10) : null,
    notes:       s(r.notes),
  };
}

/** A shop may get orders: active, with an email and a signed agreement. */
export function shopCanTakeOrders(shop: Pick<PrintShop, "active" | "email" | "dpaSignedOn">): boolean {
  return shop.active && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(shop.email.trim()) && !!shop.dpaSignedOn;
}

/**
 * The postcode areas as ranges of the first two digits. "10-19, 35" →
 * [[10, 19], [35, 35]]. Empty (or nothing readable) = null, the whole country.
 */
export function parseRegions(regions: string): [number, number][] | null {
  const out: [number, number][] = [];
  for (const part of regions.split(/[,;\s]+/).map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d{2})(?:-(\d{2}))?$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    out.push([Math.min(a, b), Math.max(a, b)]);
  }
  return out.length ? out : null;
}

/** Whether a shop serves a Dutch postcode ("1234 AB"); a shop without areas serves every one. */
export function shopServesPostcode(regions: string, postcode: string): boolean {
  const ranges = parseRegions(regions);
  if (!ranges) return true;
  const m = /^(\d{2})/.exec(postcode.replace(/\s/g, ""));
  if (!m) return false;
  const two = Number(m[1]);
  return ranges.some(([a, b]) => two >= a && two <= b);
}

/**
 * The shop for an order: of the shops that may take orders, the one that
 * serves most of its addresses; on a tie the cheapest, then by name. Null
 * when no shop may take it or none serves any address.
 */
export function pickPrintShop(shops: readonly PrintShop[], postcodes: readonly string[]): PrintShop | null {
  let best: { shop: PrintShop; covered: number } | null = null;
  for (const shop of shops) {
    if (!shopCanTakeOrders(shop)) continue;
    const covered = postcodes.length === 0 ? 1 : postcodes.filter((p) => shopServesPostcode(shop.regions, p)).length;
    if (covered === 0) continue;
    if (!best
      || covered > best.covered
      || (covered === best.covered && (shop.costCents < best.shop.costCents
        || (shop.costCents === best.shop.costCents && shop.name.localeCompare(best.shop.name) < 0)))) {
      best = { shop, covered };
    }
  }
  return best?.shop ?? null;
}

/** Revenue (what the tenant paid), cost (what the shop charges) and the margin, in cents. Cost null = not known yet. */
export function orderMargin(totalCents: number, costCents: number | null): { revenue: number; cost: number | null; margin: number | null } {
  return { revenue: totalCents, cost: costCents, margin: costCents === null ? null : totalCents - costCents };
}

/** How long a print shop's link to an order works. */
export const SHOP_LINK_DAYS = 14;
