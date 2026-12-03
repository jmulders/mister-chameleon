/**
 * Candidate motivation ("drijfveer") on werken-bij sites.
 *
 * Five interest profiles describe why someone would want to work somewhere:
 * the craft (vakidioot), security (zekerheidszoeker), flexibility (parttimer),
 * pay and benefits (materialist) and growth (carrièretijger). They score on
 * the keywords of the pages a visitor read, like any interest profile.
 *
 * They are scored apart from the other profiles. On a werken-bij site every
 * page also carries "werken bij", so a general careers profile would always
 * outrank them as the primary interest. Kept apart, they get their own rule
 * fields (interestMotivation, interestMotivationShare) and never change the
 * primary interest, confidence or per-profile scores of other tenants.
 *
 * Pure: shared by the decision pipeline, the rule registry and the tests.
 */

import type { InterestScore } from "./types";

export const MOTIVATION_PREFIX = "motivation_";

export const MOTIVATION_KEYS = [
  "motivation_vakidioot",
  "motivation_zekerheid",
  "motivation_parttime",
  "motivation_voorwaarden",
  "motivation_carriere",
  "motivation_starter",
] as const;

export type MotivationKey = (typeof MOTIVATION_KEYS)[number];

export const MOTIVATION_LABELS: Record<MotivationKey, string> = {
  motivation_vakidioot:   "Vakidioot (het vak zelf)",
  motivation_zekerheid:   "Zekerheidszoeker (stabiele werkgever)",
  motivation_parttime:    "Parttimer (flexibel en dichtbij)",
  motivation_voorwaarden: "Materialist (salaris en voorwaarden)",
  motivation_carriere:    "Carrièretijger (groei en ontwikkeling)",
  motivation_starter:     "Starter (eerste baan, stage of traineeship)",
};

export function isMotivationProfile(key: string): boolean {
  return key.startsWith(MOTIVATION_PREFIX);
}

export interface MotivationContext {
  /** The motivation profile with the highest raw score; "" without signal. */
  readonly motivation: string;
  /**
   * How clearly that motivation wins: its raw score / the sum of all
   * motivation raw scores (0 to 1). 1 means only this motivation was read
   * about; 0.5 means half of the signal points elsewhere.
   */
  readonly share: number;
  /** Raw score per motivation profile. */
  readonly perMotivation: Record<string, number>;
}

/** From the motivation profiles' scores to the rule fields; null without any signal. */
export function buildMotivationContext(scores: readonly InterestScore[]): MotivationContext | null {
  const own = scores.filter((s) => isMotivationProfile(s.profileKey) && s.rawScore > 0);
  if (own.length === 0) return null;
  const sorted = [...own].sort((a, b) => b.rawScore - a.rawScore);
  const sum = own.reduce((t, s) => t + s.rawScore, 0);
  const perMotivation: Record<string, number> = {};
  for (const s of own) perMotivation[s.profileKey] = parseFloat(s.rawScore.toFixed(4));
  return {
    motivation:    sorted[0].profileKey,
    share:         parseFloat((sorted[0].rawScore / sum).toFixed(2)),
    perMotivation,
  };
}
