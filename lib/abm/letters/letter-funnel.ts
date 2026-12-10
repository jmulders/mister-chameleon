/**
 * ABM letters — campaign results (fase 4), pure: from the recipients and the
 * leads' highest status to a funnel, the time to the first scan, and the same
 * per text variant. Unit-tested in tests/abm/letters.test.ts.
 */

export interface FunnelRecipient {
  leadId:        string;
  status:        string;
  exportedAt:    string | null;
  sentAt:        string | null;
  deliveredAt:   string | null;
  firstScanAt:   string | null;
  letterVariant: string | null;
}

/** A lead counts as converted when its visitor profile reached one of these. */
export const CONVERTED_STATUSES = ["mql", "sql", "customer"] as const;

export interface FunnelNumbers {
  letters:   number;
  /** Printed by us or sent through Stannp (on its way or there). */
  out:       number;
  delivered: number;
  scanned:   number;
  converted: number;
  /** scanned / out, 0..1; null when nothing went out. */
  scanRate:  number | null;
  /** Median hours from going out to the first scan; null without scans. */
  medianHoursToScan: number | null;
}

export interface CampaignFunnel extends FunnelNumbers {
  byVariant: (FunnelNumbers & { variant: string })[];
}

const OUT_STATUSES = new Set(["exported", "queued", "printing", "dispatched", "delivered", "returned"]);

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function numbers(rows: readonly FunnelRecipient[], convertedLeads: ReadonlySet<string>): FunnelNumbers {
  const out = rows.filter((r) => OUT_STATUSES.has(r.status) || r.sentAt);
  const scanned = rows.filter((r) => r.firstScanAt);
  const hours: number[] = [];
  for (const r of scanned) {
    const from = r.sentAt ?? r.exportedAt;
    if (!from) continue;
    const h = (Date.parse(r.firstScanAt!) - Date.parse(from)) / 3_600_000;
    if (Number.isFinite(h) && h >= 0) hours.push(h);
  }
  return {
    letters:   rows.length,
    out:       out.length,
    delivered: rows.filter((r) => r.status === "delivered" || r.deliveredAt).length,
    scanned:   scanned.length,
    converted: rows.filter((r) => convertedLeads.has(r.leadId)).length,
    scanRate:  out.length ? scanned.length / out.length : null,
    medianHoursToScan: median(hours),
  };
}

export function campaignFunnel(rows: readonly FunnelRecipient[], convertedLeads: ReadonlySet<string>): CampaignFunnel {
  const groups = new Map<string, FunnelRecipient[]>();
  for (const r of rows) {
    if (!r.letterVariant) continue;
    const g = groups.get(r.letterVariant);
    if (g) g.push(r); else groups.set(r.letterVariant, [r]);
  }
  return {
    ...numbers(rows, convertedLeads),
    byVariant: [...groups.entries()]
      .map(([variant, rs]) => ({ variant, ...numbers(rs, convertedLeads) }))
      .sort((a, b) => b.letters - a.letters),
  };
}

/**
 * Who is due a follow-up: scanned at least `days` days ago, not converted, not
 * followed up yet. Pure; `now` injectable.
 */
export function dueForFollowUp<T extends { leadId: string; firstScanAt: string | null; followedUpAt: string | null }>(
  rows: readonly T[], convertedLeads: ReadonlySet<string>, days: number, now = Date.now(),
): T[] {
  const cutoff = now - days * 86_400_000;
  return rows.filter((r) =>
    r.firstScanAt && !r.followedUpAt && Date.parse(r.firstScanAt) <= cutoff && !convertedLeads.has(r.leadId));
}
