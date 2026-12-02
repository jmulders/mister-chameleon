/**
 * Partner commission: what an agency earns on the tenants it brings in.
 *
 * Pure and dependency-free so the platform pages and the tests share it.
 *
 * Rule: for every subscription invoice of a linked tenant, issued on or after
 * the link's `since` date, the partner earns rate × net amount (excl. VAT).
 * Only paid invoices count as earned; unpaid ones are shown as "expected".
 * Credits, session bundles and top-ups do not count.
 */

export interface PartnerLink {
  tenantId:     string;
  /** Basis points for this tenant; null = the partner's default. */
  commissionBp: number | null;
  /** YYYY-MM-DD: invoices issued before this day do not count. */
  since:        string;
}

export interface CommissionInvoice {
  tenantId:  string;
  kind:      string;
  netCents:  number;
  issuedAt:  string;
  paidAt:    string | null;
}

export interface ClientCommission {
  tenantId:          string;
  commissionBp:      number;
  since:             string;
  /** Net subscription revenue received (paid invoices). */
  paidNetCents:      number;
  earnedCents:       number;
  earnedLast30Cents: number;
  /** Paid in the calendar year of `now` (UTC). */
  earnedThisYearCents: number;
  /** Paid in the 365 days before `now`. */
  earnedLast12mCents:  number;
  /** Commission on invoices that are issued but not paid yet. */
  expectedCents:     number;
  paidInvoices:      number;
}

export interface PartnerCommission {
  clients:           ClientCommission[];
  earnedCents:       number;
  earnedLast30Cents: number;
  earnedThisYearCents: number;
  earnedLast12mCents:  number;
  expectedCents:     number;
  paidOutCents:      number;
  outstandingCents:  number;
}

export const DEFAULT_COMMISSION_BP = 2000;

/**
 * Commission per year at the current subscription: the last paid subscription
 * invoice × 12 for a monthly plan, × 1 for an annual one. 0 without a paid
 * invoice or when the subscription is not active.
 */
export function yearlyRunRateCents(
  invoices: CommissionInvoice[],
  tenantId: string,
  bp: number,
  billingCycle: string | null,
  status: string | null,
): number {
  if (status !== "active") return 0;
  const last = invoices
    .filter((i) => i.tenantId === tenantId && i.kind === "subscription" && i.paidAt)
    .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt))[0];
  if (!last) return 0;
  return commissionOn(last.netCents, bp) * (billingCycle === "annual" ? 1 : 12);
}

/** 2000 → "20%", 1250 → "12,5%". */
export function formatBp(bp: number): string {
  const pct = bp / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1).replace(".", ",")}%`;
}

/** "20", "12,5", "12.5%" → basis points; null when not 0 to 100. */
export function parsePercentToBp(input: string): number | null {
  const s = String(input ?? "").trim().replace("%", "").replace(",", ".").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const bp = Math.round(Number(s) * 100);
  return bp >= 0 && bp <= 10000 ? bp : null;
}

export function commissionOn(netCents: number, bp: number): number {
  return Math.round((netCents * bp) / 10000);
}

const DAY_MS = 86_400_000;

export function computePartnerCommission(
  links: PartnerLink[],
  partnerBp: number,
  invoices: CommissionInvoice[],
  payoutCents: number[],
  now: number = Date.now(),
): PartnerCommission {
  const since30 = now - 30 * DAY_MS;
  const since365 = now - 365 * DAY_MS;
  const yearStart = Date.UTC(new Date(now).getUTCFullYear(), 0, 1);
  const clients: ClientCommission[] = links.map((l) => {
    const bp = l.commissionBp ?? partnerBp;
    const from = Date.parse(`${l.since}T00:00:00Z`);
    const own = invoices.filter((i) =>
      i.tenantId === l.tenantId && i.kind === "subscription" && Date.parse(i.issuedAt) >= from,
    );
    const paid = own.filter((i) => i.paidAt);
    const open = own.filter((i) => !i.paidAt);
    const earned = paid.reduce((s, i) => s + commissionOn(i.netCents, bp), 0);
    const earnedFrom = (t: number) => paid
      .filter((i) => Date.parse(i.paidAt as string) >= t)
      .reduce((s, i) => s + commissionOn(i.netCents, bp), 0);
    return {
      tenantId:          l.tenantId,
      commissionBp:      bp,
      since:             l.since,
      paidNetCents:      paid.reduce((s, i) => s + i.netCents, 0),
      earnedCents:       earned,
      earnedLast30Cents: earnedFrom(since30),
      earnedThisYearCents: earnedFrom(yearStart),
      earnedLast12mCents:  earnedFrom(since365),
      expectedCents:     open.reduce((s, i) => s + commissionOn(i.netCents, bp), 0),
      paidInvoices:      paid.length,
    };
  });
  const earnedCents = clients.reduce((s, c) => s + c.earnedCents, 0);
  const paidOutCents = payoutCents.reduce((s, c) => s + c, 0);
  return {
    clients,
    earnedCents,
    earnedLast30Cents: clients.reduce((s, c) => s + c.earnedLast30Cents, 0),
    earnedThisYearCents: clients.reduce((s, c) => s + c.earnedThisYearCents, 0),
    earnedLast12mCents:  clients.reduce((s, c) => s + c.earnedLast12mCents, 0),
    expectedCents:     clients.reduce((s, c) => s + c.expectedCents, 0),
    paidOutCents,
    outstandingCents:  earnedCents - paidOutCents,
  };
}
