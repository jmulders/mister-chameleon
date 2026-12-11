/**
 * ABM letters — the printed letter a known lead got, as context variables
 * (letterCampaign, letterScanned, letterVariant, daysSinceLetter), so rules on
 * the site, in the adaptive email and in a follow-up letter can respond to it:
 * "you scanned our letter", content that matches the letter's variant, a
 * different story for who never scanned.
 *
 * The newest letter that went out to the lead counts: in a print file or sent
 * through Stannp, also when it was returned. A letter still on the list to
 * print, cancelled or failed never reached them.
 */

import type { EnrichmentOutput } from "@/enrichment/types";
import type { RecipientStatus } from "./campaign-store";

export type LetterContext = Pick<EnrichmentOutput, "letterCampaign" | "letterScanned" | "letterVariant" | "daysSinceLetter">;

export interface LetterContextRow {
  campaignId:    string;
  status:        RecipientStatus;
  exportedAt:    string | null;
  sentAt:        string | null;
  firstScanAt:   string | null;
  letterVariant: string | null;
}

/** Went out to the lead: printed (by the tenant or Stannp) or posted. */
const REACHED: readonly RecipientStatus[] = ["exported", "queued", "printing", "dispatched", "delivered", "returned"];

const DAY = 24 * 60 * 60 * 1000;

/** When the letter went out: sent to Stannp, else put in a print file. */
function outAt(r: LetterContextRow): string | null {
  return r.sentAt ?? r.exportedAt;
}

/**
 * The context for the newest letter that went out, or null when none did.
 * `codes` maps campaign id to its code. Pure.
 */
export function letterContextFrom(
  rows:  readonly LetterContextRow[],
  codes: ReadonlyMap<string, string>,
  now:   Date,
  excludeCampaignId?: string | null,
): LetterContext | null {
  const out = rows
    .filter((r) => REACHED.includes(r.status) && outAt(r) && codes.has(r.campaignId) && r.campaignId !== excludeCampaignId)
    .sort((a, b) => (outAt(b) as string).localeCompare(outAt(a) as string));
  const newest = out[0];
  if (!newest) return null;
  const at = Date.parse(outAt(newest) as string);
  return {
    letterCampaign:  codes.get(newest.campaignId) ?? null,
    letterScanned:   !!newest.firstScanAt,
    letterVariant:   newest.letterVariant,
    daysSinceLetter: Number.isFinite(at) ? Math.max(0, Math.floor((now.getTime() - at) / DAY)) : null,
  };
}
