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

/** A letter that reached the lead and can still be followed up (returned ones: the address is wrong). */
const FOLLOWABLE = new Set(["exported", "queued", "printing", "dispatched", "delivered"]);

/**
 * Who is due a second letter because the first was never scanned: it went out
 * at least `days` days ago, nobody scanned it, the lead did not convert, it was
 * not followed up yet, and it is not itself a letter of the follow-up campaign
 * (no endless chain). Pure; `now` injectable.
 */
export function dueForNoScanFollowUp<T extends {
  leadId: string; campaignId: string; status: string;
  exportedAt: string | null; sentAt: string | null; firstScanAt: string | null; followedUpAt: string | null;
}>(rows: readonly T[], convertedLeads: ReadonlySet<string>, days: number, followUpCampaignId: string, now = Date.now()): T[] {
  const cutoff = now - days * 86_400_000;
  return rows.filter((r) => {
    const out = r.sentAt ?? r.exportedAt;
    return FOLLOWABLE.has(r.status) && !r.firstScanAt && !r.followedUpAt && !!out && Date.parse(out) <= cutoff
      && !convertedLeads.has(r.leadId) && r.campaignId !== followUpCampaignId;
  });
}

// ── Follow-up settings (pure) ────────────────────────────────────────────────

export type FollowUpMode = "off" | "slack" | "email" | "letter";

export interface FollowUpSettings {
  /** What happens after a scan without conversion. */
  mode:             FollowUpMode;
  /** Days after the first scan. */
  days:             number;
  /** Mode "letter": the campaign the second letter comes from. */
  letterCampaignId: string | null;
  /** A letter nobody scanned gets a second letter. */
  noScanEnabled:    boolean;
  /** Days after the letter went out. */
  noScanDays:       number;
  /** The campaign that second letter comes from. */
  noScanCampaignId: string | null;
}

export const DEFAULT_FOLLOW_UP: FollowUpSettings = {
  mode: "off", days: 3, letterCampaignId: null, noScanEnabled: false, noScanDays: 21, noScanCampaignId: null,
};

export function followUpFromRow(r: Record<string, unknown> | null | undefined): FollowUpSettings {
  if (!r) return { ...DEFAULT_FOLLOW_UP };
  const mode = r.letter_followup_mode;
  return {
    mode:             mode === "slack" || mode === "email" || mode === "letter" ? mode : "off",
    days:             typeof r.letter_followup_days === "number" ? r.letter_followup_days : 3,
    letterCampaignId: (r.letter_followup_campaign_id as string | null) ?? null,
    noScanEnabled:    r.letter_noscan_enabled === true,
    noScanDays:       typeof r.letter_noscan_days === "number" ? r.letter_noscan_days : 21,
    noScanCampaignId: (r.letter_noscan_campaign_id as string | null) ?? null,
  };
}

/**
 * The campaigns whose automatic letters the nightly job sends: the automatic
 * campaign (when on) and the campaigns of the follow-up letters (when on).
 * Pure.
 */
export function autoSendCampaigns(r: Record<string, unknown>): string[] {
  const ids = [
    r.letter_auto_enabled === true ? r.letter_auto_campaign_id : null,
    r.letter_followup_mode === "letter" ? r.letter_followup_campaign_id : null,
    r.letter_noscan_enabled === true ? r.letter_noscan_campaign_id : null,
  ].filter((x): x is string => typeof x === "string" && x.length > 0);
  return [...new Set(ids)];
}

// ── Scan alerts (pure) ───────────────────────────────────────────────────────

/** The addresses for a first-scan email, from what the admin typed: valid, unique, at most 5. */
export function parseNotifyEmails(raw: string | null | undefined): string[] {
  const out: string[] = [];
  for (const part of (raw ?? "").split(/[,;\s]+/)) {
    const e = part.trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && !out.includes(e)) out.push(e);
  }
  return out.slice(0, 5);
}

/** The words of a first-scan alert, for the admin bell and the email. */
export function scanAlertText(p: { company?: string | null; name?: string | null; firstName?: string | null; role?: string | null }, campaignName: string): { title: string; body: string } {
  const company = (p.company ?? "").trim() || "Een lead";
  const who = [(p.name || p.firstName || "").trim(), (p.role ?? "").trim()].filter(Boolean).join(", ");
  return {
    title: `${company} scande de brief`,
    body:  `${who ? `${who} van ${company}` : company} scande de brief van campagne "${campaignName}" en is nu op je site.`,
  };
}

/**
 * The words of the follow-up reminder to sales: someone scanned N days ago and
 * has not converted. Goes under the bell, by email and (with a webhook) to Slack.
 */
export function followUpAlertText(p: { company?: string | null; name?: string | null; firstName?: string | null; role?: string | null; email?: string | null }, campaignName: string, days: number): { title: string; body: string } {
  const company = (p.company ?? "").trim() || "Een lead";
  const person  = (p.name || p.firstName || "").trim();
  const who     = [person, (p.role ?? "").trim()].filter(Boolean).join(", ");
  const email   = (p.email ?? "").trim();
  return {
    title: `${company}: tijd om op te volgen`,
    body:  `${who ? `${who} van ${company}` : company} scande de brief van campagne "${campaignName}" ${days} ${days === 1 ? "dag" : "dagen"} geleden en is nog niet geconverteerd. `
         + `${person ? `Bel of mail ${person} persoonlijk` : "Neem persoonlijk contact op"}${email ? ` (${email})` : ""}.`,
  };
}

