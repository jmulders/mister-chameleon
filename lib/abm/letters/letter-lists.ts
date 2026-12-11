/**
 * ABM letters — the two admin lists, pure: one row per campaign (with its
 * counts) and the letters of one campaign, each with search, a filter and a
 * sort. The admin pages page through the result with usePagination.
 * Unit-tested in tests/abm/letters.test.ts.
 */

import type { AbmCampaign, RecipientStatus } from "./campaign-store";

// ── Campaigns ────────────────────────────────────────────────────────────────

/** A letter left the building: in a print file, or handed to Stannp and beyond. */
export const OUT_STATUSES: readonly RecipientStatus[] = ["exported", "queued", "printing", "dispatched", "delivered"];

export interface CampaignSummary {
  id:        string;
  name:      string;
  code:      string;
  createdAt: string;
  letters:   number;
  /** Still on the list to print. */
  toPrint:   number;
  /** In a print file or posted. */
  out:       number;
  /** Leads that scanned at least once. */
  scanned:   number;
  /** The newest print file, send or scan; null when nothing happened yet. */
  lastActivityAt: string | null;
}

export interface SummaryRecipient { campaignId: string; status: RecipientStatus; exportedAt: string | null; sentAt: string | null }
export interface SummaryVisit     { code: string; leadId: string; visitedAt: string }

function later(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

export function summarizeCampaigns(
  campaigns:  readonly AbmCampaign[],
  recipients: readonly SummaryRecipient[],
  visits:     readonly SummaryVisit[],
): CampaignSummary[] {
  const byId = new Map<string, CampaignSummary>();
  const byCode = new Map<string, CampaignSummary>();
  for (const c of campaigns) {
    const s: CampaignSummary = {
      id: c.id, name: c.name, code: c.code, createdAt: c.createdAt,
      letters: 0, toPrint: 0, out: 0, scanned: 0, lastActivityAt: null,
    };
    byId.set(c.id, s);
    byCode.set(c.code, s);
  }
  for (const r of recipients) {
    const s = byId.get(r.campaignId);
    if (!s) continue;
    s.letters++;
    if (r.status === "selected") s.toPrint++;
    if (OUT_STATUSES.includes(r.status)) s.out++;
    s.lastActivityAt = later(s.lastActivityAt, later(r.exportedAt, r.sentAt));
  }
  const seen = new Set<string>();
  for (const v of visits) {
    const s = byCode.get(v.code);
    if (!s) continue;
    const key = `${s.id}:${v.leadId}`;
    if (!seen.has(key)) { seen.add(key); s.scanned++; }
    s.lastActivityAt = later(s.lastActivityAt, v.visitedAt);
  }
  return [...byId.values()];
}

export type CampaignStage = "all" | "draft" | "out";
export type CampaignSort  = "name" | "letters" | "out" | "scanned" | "createdAt" | "lastActivityAt";

export const CAMPAIGN_STAGES: [CampaignStage, string][] = [
  ["all", "All campaigns"], ["draft", "Not printed yet"], ["out", "Letters out"],
];

export interface ListQuery<S extends string, F extends string> {
  search: string;
  filter: F;
  sort:   S;
  dir:    "asc" | "desc";
}

function compare(a: string | number | null, b: string | number | null): number {
  // Empty values last, whichever way the column is sorted (the caller flips the rest).
  if (a === b) return 0;
  if (a === null || a === "") return 1;
  if (b === null || b === "") return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "nl", { sensitivity: "base", numeric: true });
}

function sortRows<T>(rows: T[], value: (r: T) => string | number | null, dir: "asc" | "desc", tie: (r: T) => string): T[] {
  return rows.sort((x, y) => {
    const a = value(x), b = value(y);
    const empty = (v: string | number | null) => v === null || v === "";
    if (empty(a) !== empty(b)) return empty(a) ? 1 : -1;
    const c = compare(a, b);
    return (dir === "asc" ? c : -c) || tie(x).localeCompare(tie(y));
  });
}

const matches = (needle: string, ...hay: (string | null | undefined)[]) =>
  !needle || hay.some((h) => (h ?? "").toLowerCase().includes(needle));

export function filterCampaigns(rows: readonly CampaignSummary[], q: ListQuery<CampaignSort, CampaignStage>): CampaignSummary[] {
  const needle = q.search.trim().toLowerCase();
  const kept = rows.filter((r) =>
    matches(needle, r.name, r.code) &&
    (q.filter === "all" || (q.filter === "out" ? r.out > 0 : r.out === 0)));
  return sortRows(kept, (r) => r[q.sort], q.dir, (r) => r.id);
}

// ── Letters of one campaign ──────────────────────────────────────────────────

export interface LetterListRow {
  recipientId: string;
  name:        string;
  company:     string;
  status:      RecipientStatus;
  problem:     string | null;
  scans:       number;
  firstScanAt: string | null;
}

export type LetterFilter = "all" | "to-print" | "not-printable" | "out" | "scanned" | "trouble";
export type LetterSort   = "name" | "company" | "status" | "scans" | "firstScanAt";

export const LETTER_FILTERS: [LetterFilter, string][] = [
  ["all", "All letters"],
  ["to-print", "To print"],
  ["not-printable", "Cannot be printed"],
  ["out", "Printed or posted"],
  ["scanned", "Scanned"],
  ["trouble", "Failed, returned or cancelled"],
];

/** The order of a letter's life, for sorting on status. */
const STATUS_ORDER: RecipientStatus[] = ["selected", "exported", "queued", "printing", "dispatched", "delivered", "returned", "failed", "cancelled"];

export function letterMatchesFilter(r: LetterListRow, f: LetterFilter): boolean {
  switch (f) {
    case "all":           return true;
    case "to-print":      return r.status === "selected" && !r.problem;
    case "not-printable": return !!r.problem && !OUT_STATUSES.includes(r.status);
    case "out":           return OUT_STATUSES.includes(r.status);
    case "scanned":       return r.scans > 0;
    case "trouble":       return r.status === "failed" || r.status === "returned" || r.status === "cancelled";
  }
}

export function filterLetters<T extends LetterListRow>(rows: readonly T[], q: ListQuery<LetterSort, LetterFilter>): T[] {
  const needle = q.search.trim().toLowerCase();
  const kept = rows.filter((r) => matches(needle, r.name, r.company) && letterMatchesFilter(r, q.filter));
  const value = (r: T): string | number | null =>
    q.sort === "status" ? STATUS_ORDER.indexOf(r.status) : q.sort === "scans" ? r.scans : r[q.sort];
  return sortRows(kept, value, q.dir, (r) => r.recipientId);
}

/** How many letters each filter would show, for the counts next to the options. */
export function letterFilterCounts(rows: readonly LetterListRow[]): Record<LetterFilter, number> {
  const out = Object.fromEntries(LETTER_FILTERS.map(([f]) => [f, 0])) as Record<LetterFilter, number>;
  for (const r of rows) for (const [f] of LETTER_FILTERS) if (letterMatchesFilter(r, f)) out[f]++;
  return out;
}
