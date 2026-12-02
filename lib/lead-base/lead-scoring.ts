/**
 * Lead Base — "hotness" score.
 *
 * A composite 0–100 prioritization signal (identity depth + intent + recency +
 * engagement) for "who to act on". Pure + dependency-free so it's shared by the
 * admin list and unit tests. Not a CRM lead score.
 */

import type { IdentityLevel } from "./profile-gate";

export interface ScorableProfile {
  identityLevel: IdentityLevel;
  intentScore:   number | null;
  lastSeenAt:    string | null;
  visitCount:    number;
}

/** Per-tenant scoring tuning: component weight multipliers (default 1) + decay. */
export interface LeadScoreConfig {
  weights?: { level?: number; intent?: number; recency?: number; engagement?: number };
  /** Half-life (days) for time decay of the whole score; 0/undefined = no decay. */
  decayHalfLifeDays?: number;
}

const LEVEL_PTS: Record<IdentityLevel, number> = { anonymous: 0, recognised: 18, known: 30, customer: 40 };
const DAY_MS = 86_400_000;

export type ScorePartKey = "identity" | "intent" | "recency" | "engagement";

/** One component of the score, for the "Why this score?" breakdown. */
export interface ScorePart {
  key:    ScorePartKey;
  label:  string;
  /** Points this part adds (before decay), rounded to one decimal. */
  points: number;
  /** Most points this part can add with the tenant's weights. */
  max:    number;
  /** Plain-language reason for the points. */
  detail: string;
}

export interface LeadScoreBreakdown {
  /** The score shown everywhere, 0 to 100. Equal to leadScore(). */
  total:       number;
  parts:       ScorePart[];
  /** 1 when there is no decay, else the factor applied for age (0 to 1). */
  decayFactor: number;
  /** Days since the last visit, Infinity when never seen. */
  ageDays:     number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function identityDetail(level: IdentityLevel): string {
  switch (level) {
    case "customer":   return "Existing customer";
    case "known":      return "Known contact";
    case "recognised": return "Company recognised";
    default:           return "Anonymous visitor";
  }
}

function recencyDetail(ageDays: number): string {
  if (!Number.isFinite(ageDays)) return "No visit recorded";
  if (ageDays < 1)  return "Seen today";
  if (ageDays < 7)  return "Seen in the last 7 days";
  if (ageDays < 30) return "Seen in the last 30 days";
  return "Not seen in the last 30 days";
}

/** The score and how it is built up. leadScore() is this total. */
export function leadScoreBreakdown(p: ScorableProfile, now: number = Date.now(), config?: LeadScoreConfig): LeadScoreBreakdown {
  const w = config?.weights ?? {};
  const wl = w.level ?? 1, wi = w.intent ?? 1, wr = w.recency ?? 1, we = w.engagement ?? 1;
  const levelPts   = (LEVEL_PTS[p.identityLevel] ?? 0)                      * wl;
  const intentPts  = Math.min(40, Math.max(0, (p.intentScore ?? 0)) * 0.4) * wi;
  const lastSeen   = p.lastSeenAt ? Date.parse(p.lastSeenAt) || 0 : 0;
  const ageDays    = lastSeen ? (now - lastSeen) / DAY_MS : Infinity;
  const recencyPts = (ageDays < 1 ? 15 : ageDays < 7 ? 9 : ageDays < 30 ? 4 : 0) * wr;
  const engagePts  = Math.min(5, Math.max(0, p.visitCount - 1))            * we;

  let score = levelPts + intentPts + recencyPts + engagePts;

  // Optional time decay: an old lead cools off (halves every `decayHalfLifeDays`).
  const hl = config?.decayHalfLifeDays ?? 0;
  const decayFactor = hl > 0 && Number.isFinite(ageDays) && ageDays > 0 ? Math.pow(0.5, ageDays / hl) : 1;
  score *= decayFactor;

  const visits = Math.max(0, p.visitCount);
  return {
    total: Math.round(Math.min(100, Math.max(0, score))),
    decayFactor,
    ageDays,
    parts: [
      { key: "identity",   label: "Who",       points: round1(levelPts),   max: round1(40 * wl), detail: identityDetail(p.identityLevel) },
      { key: "intent",     label: "Interest",  points: round1(intentPts),  max: round1(40 * wi),
        detail: p.intentScore === null || p.intentScore === undefined ? "No buying signal yet" : `Intent ${Math.round(p.intentScore)} of 100` },
      { key: "recency",    label: "Recency",   points: round1(recencyPts), max: round1(15 * wr), detail: recencyDetail(ageDays) },
      { key: "engagement", label: "Visits",    points: round1(engagePts),  max: round1(5 * we),  detail: `${visits} visit${visits === 1 ? "" : "s"}` },
    ],
  };
}

export function leadScore(p: ScorableProfile, now: number = Date.now(), config?: LeadScoreConfig): number {
  return leadScoreBreakdown(p, now, config).total;
}

export type ScoreBand = "hot" | "warm" | "cold";

/** Same thresholds as scoreClass(). */
export function scoreBand(score: number): ScoreBand {
  return score >= 60 ? "hot" : score >= 35 ? "warm" : "cold";
}

export type AdviceTiming = "this-week" | "follow-up" | "keep-warm" | "not-yet";

export interface LeadAdvice {
  timing: AdviceTiming;
  /** Short chip text, e.g. "Act this week". */
  label:  string;
  /** One sentence on what to do next. */
  action: string;
}

const TIMING_LABEL: Record<AdviceTiming, string> = {
  "this-week": "Act this week",
  "follow-up": "Follow up",
  "keep-warm": "Keep warm",
  "not-yet":   "Not yet",
};

/**
 * A next step from the score and what we know about the visitor. Rule-based,
 * so every advice can be traced to the breakdown shown next to it.
 */
export function leadAdvice(p: ScorableProfile & { companyName?: string | null }, b: LeadScoreBreakdown): LeadAdvice {
  const band = scoreBand(b.total);
  const company = p.companyName?.trim() || "this company";
  const make = (timing: AdviceTiming, action: string): LeadAdvice => ({ timing, label: TIMING_LABEL[timing], action });

  if (band === "hot") {
    switch (p.identityLevel) {
      case "customer":   return make("this-week", "An existing customer is showing strong interest. Get in touch about what they are looking at.");
      case "known":      return make("this-week", "Reach out to this contact while the interest is fresh.");
      case "recognised": return make("this-week", `Find the right contact at ${company} and reach out.`);
      default:           return make("this-week", "Strong interest, but the visitor is still anonymous. A form or personal offer can tell you who it is.");
    }
  }
  if (band === "warm") {
    if (b.ageDays < 7) {
      return p.identityLevel === "anonymous"
        ? make("follow-up", "Recent interest from an anonymous visitor. A personalised offer can turn this into a lead.")
        : make("follow-up", `Follow up with ${p.identityLevel === "recognised" ? company : "this contact"} in the next few days, while the visit is recent.`);
    }
    return make("keep-warm", "Add to a segment or retargeting audience so they come back.");
  }
  return make("not-yet", "No action needed yet. The score rises as they show more interest.");
}

export function scoreClass(score: number): string {
  if (score >= 60) return "bg-red-50 text-red-700";
  if (score >= 35) return "bg-amber-50 text-amber-700";
  return "bg-neutral-100 text-neutral-500";
}
