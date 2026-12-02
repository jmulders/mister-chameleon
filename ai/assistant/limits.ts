/**
 * What one answer of the admin assistant costs, and whether it may be given.
 * Decided by the owner on 2 Dec 2026 (docs/design/ai-assistent.md, "Besluiten"):
 *
 *   - 50 answers a month included in Growth and Pro; Starter pays from the first.
 *   - Above that 15 credits (EUR 0.15) per answer.
 *   - At most 1000 credits (EUR 10) a month per tenant.
 *   - A super admin is not counted, not charged and not capped: the platform's
 *     own use must not cost the customer anything.
 *
 * Pure: the caller loads the month's numbers and the wallet verdict.
 */

export const ASSISTANT_INCLUDED_ANSWERS = 50;
export const ASSISTANT_CREDITS_PER_ANSWER = 15;
export const ASSISTANT_MONTHLY_CAP_CREDITS = 1000;

/** Packages with included answers. */
const INCLUDED_PACKAGES = new Set(["growth", "pro"]);

export function includedAnswersFor(packageKey: string | null | undefined): number {
  return INCLUDED_PACKAGES.has(String(packageKey ?? "")) ? ASSISTANT_INCLUDED_ANSWERS : 0;
}

export interface AssistantMonth {
  /** Answers counted this calendar month (super admin answers excluded). */
  answers:      number;
  /** Credits charged for answers this calendar month. */
  credits:      number;
}

export type AnswerPlan =
  | { allowed: true;  counted: false; credits: 0 }                   // super admin
  | { allowed: true;  counted: true;  credits: 0; included: true }   // within the included answers
  | { allowed: true;  counted: true;  credits: number; included: false }
  | { allowed: false; reason: "no_balance" | "monthly_cap"; message: string };

/**
 * Decide, before the model is called, how the next answer will be paid.
 * `walletBlocked` is the existing AI wallet guard (checkWalletForAiGeneration).
 */
export function planAnswer(input: {
  superAdmin:    boolean;
  packageKey:    string | null | undefined;
  month:         AssistantMonth;
  walletBlocked: boolean;
}): AnswerPlan {
  if (input.superAdmin) return { allowed: true, counted: false, credits: 0 };

  if (input.month.answers < includedAnswersFor(input.packageKey)) {
    return { allowed: true, counted: true, credits: 0, included: true };
  }

  if (input.month.credits + ASSISTANT_CREDITS_PER_ANSWER > ASSISTANT_MONTHLY_CAP_CREDITS) {
    return {
      allowed: false,
      reason:  "monthly_cap",
      message: "Het maximum voor de assistent is deze maand bereikt. Volgende maand kan het weer.",
    };
  }

  if (input.walletBlocked) {
    return {
      allowed: false,
      reason:  "no_balance",
      message: "Er is geen tegoed meer voor de assistent. Vul je tegoed aan onder Billing.",
    };
  }

  return { allowed: true, counted: true, credits: ASSISTANT_CREDITS_PER_ANSWER, included: false };
}

/** First moment of the current calendar month, UTC, as an ISO string. */
export function monthStartIso(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** At most this many proposals per question. */
export const ASSISTANT_MAX_PROPOSALS_PER_TURN = 5;
/** At most this many model calls per question (tool rounds). */
export const ASSISTANT_MAX_ROUNDS = 8;
