import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";

const money = new Intl.NumberFormat(ADMIN_LOCALE, { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 12345 → "€123.45". */
export function eurCents(cents: number): string {
  return money.format((Number(cents) || 0) / 100);
}

/** "2026-12-02" or an ISO timestamp → "2 Dec 2026". */
export function fmtDay(value: string | null): string {
  if (!value) return "-";
  const d = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
}

/** "€12,50" / "12.5" → 1250 cents; null when not a positive amount. */
export function parseEuroCents(input: string): number | null {
  const s = String(input ?? "").trim().replace("€", "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents > 0 ? cents : null;
}

export const inputCls =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100";
export const primaryBtn =
  "inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";
export const quietBtn =
  "inline-flex items-center rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";
