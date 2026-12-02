/**
 * Pure helpers for the ad rate-card form: euro input <-> stored cents, and the
 * advertiser / publisher / platform split shown as a live example.
 */

/** "0.50", "0,5" or "1" -> 50, 50, 100 cents. null when not a valid amount. */
export function parseEuroToCents(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return Number.isFinite(cents) && cents >= 0 ? cents : null;
}

/** 50 -> "0.50" (what goes back into the input). */
export function centsToEuroInput(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toFixed(2);
}

/** "5", "12.5", "12,5" -> 5, 12.5, 12.5. null outside 0..100. */
export function parsePercent(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0 && n <= 100 ? n : null;
}

export interface RevenueSplit {
  /** What the advertiser pays, in cents (may be fractional for the shares). */
  advertiserCents: number;
  publisherCents:  number;
  platformCents:   number;
}

/** The publisher gets revsharePct of what the advertiser pays; the platform keeps the rest. */
export function splitRevenue(advertiserCents: number, revsharePct: number): RevenueSplit {
  const publisherCents = (advertiserCents * revsharePct) / 100;
  return { advertiserCents, publisherCents, platformCents: advertiserCents - publisherCents };
}
