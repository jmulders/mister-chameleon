/**
 * ABM letters — put a named lead that just qualified on the automatic letter
 * campaign (fase 3). Called from the lead pipeline (record-visitor-profile), so
 * it is deliberately light: one settings read and one insert, no PDF, no
 * Stannp call. The nightly job (/api/cron/abm-letters) sends the letter.
 */

import "server-only";

import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { leadScore, type LeadScoreConfig } from "@/lib/lead-base/lead-scoring";
import type { IdentityLevel } from "@/lib/lead-base/profile-gate";

/**
 * Put a named lead that just qualified on the automatic campaign, when the
 * tenant turned that on and the lead scores high enough. Cheap: one insert.
 * The nightly job sends it (sendAutoLetters). Never throws.
 */
export async function queueAutoLetter(args: {
  tenantId:      string;
  abmLeadId:     string | null | undefined;
  identityLevel: IdentityLevel;
  intentScore:   number | null;
  visitCount:    number;
  scoreConfig?:  LeadScoreConfig;
}): Promise<boolean> {
  if (!args.abmLeadId) return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data: s } = await db.from("abm_settings")
      .select("stannp_api_key, letter_auto_enabled, letter_auto_campaign_id, letter_auto_min_score")
      .eq("tenant_id", args.tenantId).maybeSingle();
    if (!s?.letter_auto_enabled || !s.letter_auto_campaign_id || !s.stannp_api_key) return false;
    const score = leadScore({
      identityLevel: args.identityLevel, intentScore: args.intentScore,
      lastSeenAt: new Date().toISOString(), visitCount: args.visitCount,
    }, Date.now(), args.scoreConfig);
    if (score < (typeof s.letter_auto_min_score === "number" ? s.letter_auto_min_score : 70)) return false;
    const { error } = await db.from("abm_campaign_recipients").upsert(
      { tenant_id: args.tenantId, campaign_id: s.letter_auto_campaign_id, lead_id: args.abmLeadId, auto: true },
      { onConflict: "campaign_id,lead_id", ignoreDuplicates: true },
    );
    return !error;
  } catch (err) {
    logger.warn("[abm-letters] queueAutoLetter failed", { err: err instanceof Error ? err.message : String(err) });
    return false;
  }
}

