/**
 * ABM letters — Mister Chameleon print (pure): a tenant orders printing and
 * posting of a campaign's letters from the platform, paid per letter from the
 * wallet (1 credit = €0.01). The platform has a print shop do it and marks the
 * order printing, then posted. Cancelling before printing refunds the wallet.
 * The server side is print-service.ts. Unit-tested.
 */

/** platform_settings key of the service. */
export const PRINT_SERVICE_KEY = "letter_print";

/** Recipients of an order: provider "mc-print", provider_ref = order id. */
export const MC_PRINT_PROVIDER = "mc-print";

export interface PrintService {
  /** Tenants can order. */
  enabled:    boolean;
  /** What a tenant pays per letter, in cents (print, envelope, postage). */
  priceCents: number;
  /** Shown to tenants, e.g. "Printed in the Netherlands, delivered in 2 to 4 working days." */
  note:       string;
}

export const PRINT_SERVICE_OFF: PrintService = { enabled: false, priceCents: 0, note: "" };

/** The service from its platform_settings value; off unless enabled with a price. */
export function printServiceFrom(value: unknown): PrintService {
  if (!value || typeof value !== "object") return { ...PRINT_SERVICE_OFF };
  const v = value as Record<string, unknown>;
  const priceCents = typeof v.priceCents === "number" && Number.isFinite(v.priceCents) ? Math.max(0, Math.round(v.priceCents)) : 0;
  return {
    enabled:    v.enabled === true && priceCents > 0,
    priceCents,
    note:       typeof v.note === "string" ? v.note.slice(0, 300) : "",
  };
}

export type PrintOrderStatus = "ordered" | "printing" | "posted" | "cancelled";

export const PRINT_ORDER_LABEL: Record<PrintOrderStatus, string> = {
  ordered:   "Ordered",
  printing:  "Printing",
  posted:    "Posted",
  cancelled: "Cancelled",
};

export interface PrintOrder {
  id:           string;
  tenantId:     string;
  campaignId:   string | null;
  campaignName: string;
  letters:      number;
  priceCents:   number;
  totalCents:   number;
  status:       PrintOrderStatus;
  orderedBy:    string | null;
  orderedAt:    string;
  printingAt:   string | null;
  postedAt:     string | null;
  cancelledAt:  string | null;
  /** The print shop it goes to (migration 212), or null. */
  printShopId:  string | null;
  /** What that shop charges for it, in cents, or null. */
  costCents:    number | null;
  /** When the shop got its link, or null. */
  sentToShopAt: string | null;
  /** Until when the shop's link works, or null. */
  shopLinkExpiresAt: string | null;
}

export function printOrderFromRow(r: Record<string, unknown>): PrintOrder {
  const s = String(r.status);
  return {
    id:           String(r.id),
    tenantId:     String(r.tenant_id),
    campaignId:   (r.campaign_id as string | null) ?? null,
    campaignName: String(r.campaign_name ?? ""),
    letters:      Number(r.letters ?? 0),
    priceCents:   Number(r.price_cents ?? 0),
    totalCents:   Number(r.total_cents ?? 0),
    status:       (["ordered", "printing", "posted", "cancelled"].includes(s) ? s : "ordered") as PrintOrderStatus,
    orderedBy:    (r.ordered_by as string | null) ?? null,
    orderedAt:    String(r.ordered_at ?? ""),
    printingAt:   (r.printing_at as string | null) ?? null,
    postedAt:     (r.posted_at as string | null) ?? null,
    cancelledAt:  (r.cancelled_at as string | null) ?? null,
    printShopId:  (r.print_shop_id as string | null) ?? null,
    costCents:    typeof r.cost_cents === "number" ? r.cost_cents : null,
    sentToShopAt: (r.sent_to_shop_at as string | null) ?? null,
    shopLinkExpiresAt: (r.shop_token_expires_at as string | null) ?? null,
  };
}

export function orderTotalCents(letters: number, priceCents: number): number {
  return Math.max(0, Math.round(letters)) * Math.max(0, Math.round(priceCents));
}

/** Only an order nobody started printing can be cancelled (and refunded). */
export function canCancelOrder(status: PrintOrderStatus): boolean {
  return status === "ordered";
}

/** The step a platform admin may take next, or null. */
export function nextOrderStep(status: PrintOrderStatus): "printing" | "posted" | null {
  return status === "ordered" ? "printing" : status === "printing" ? "posted" : null;
}

/** The recipient status that goes with an order's status. */
export function recipientStatusFor(status: "ordered" | "printing" | "posted"): "queued" | "printing" | "dispatched" {
  return status === "ordered" ? "queued" : status === "printing" ? "printing" : "dispatched";
}

/** "€ 1,85" in Dutch notation. */
export function euros(cents: number): string {
  return new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);
}

/** Part `part` (1-based) of a list, in parts of `size`. */
export function partOf<T>(items: readonly T[], part: number, size: number): { items: T[]; parts: number; part: number } {
  const parts = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(1, Math.floor(part) || 1), parts);
  return { items: items.slice((p - 1) * size, p * size), parts, part: p };
}
