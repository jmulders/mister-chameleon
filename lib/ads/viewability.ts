/**
 * Ad viewability (owner, 12 Dec 2026: "zichtbaarheid van advertenties meten").
 *
 * An impression is counted when the ad is put in the slot, also when the
 * visitor never scrolls to it. The snippet now also reports when at least
 * half of the ad was in view for one second (the common display standard).
 * That arrives at /api/ad/view and is stored as a "viewable" ad event, one
 * per impression. Reporting only: billing stays on impressions and clicks.
 *
 * Pure helpers, so the keys and the checks on the beacon are unit-tested.
 */

/** The impression's dedup key (serve-ads.ts); one impression per ad, visitor and minute. */
export function impressionKey(adId: string, sessionId: string | null, minuteBucket: number): string {
  return `imp:${adId}:${sessionId ?? "anon"}:${minuteBucket}`;
}

/** The viewable event's key: tied one-to-one to its impression. */
export function viewKey(adId: string, sessionId: string | null, minuteBucket: number): string {
  return `view:${adId}:${sessionId ?? "anon"}:${minuteBucket}`;
}

/** The beacon URL the slot carries (the snippet calls it once). */
export function viewBeaconUrl(platformBase: string, adId: string, host: string | null, sessionId: string | null, minuteBucket: number): string {
  return `${platformBase}/api/ad/view?ad=${encodeURIComponent(adId)}` +
    (host ? `&pub=${encodeURIComponent(host)}` : "") +
    (sessionId ? `&sid=${encodeURIComponent(sessionId)}` : "") +
    `&m=${minuteBucket}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** How long after the impression a view still counts (a long read before scrolling down). */
export const VIEW_WINDOW_MINUTES = 60;

export interface ViewBeacon { adId: string; sessionId: string | null; publisher: string | null; minuteBucket: number }

/** Check the beacon's query. Null when it is not a plausible view of a recent impression. */
export function parseViewBeacon(params: URLSearchParams, nowMs: number): ViewBeacon | null {
  const adId = params.get("ad") ?? "";
  if (!UUID.test(adId)) return null;
  const m = Number(params.get("m"));
  const nowMinute = Math.floor(nowMs / 60_000);
  if (!Number.isInteger(m) || m > nowMinute + 1 || m < nowMinute - VIEW_WINDOW_MINUTES) return null;
  const sid = params.get("sid");
  const pub = params.get("pub");
  return {
    adId,
    sessionId:   sid && sid.length <= 200 ? sid : null,
    publisher:   pub && pub.length <= 253 ? pub.toLowerCase() : null,
    minuteBucket: m,
  };
}
