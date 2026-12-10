/**
 * GET /api/cron/abm-letters — nightly, the last job of /api/cron/daily.
 *
 * 1. Asks Stannp how letters in transit are doing (a net under the webhook).
 * 2. Sends the automatic letters that named leads earned during the day
 *    (lib/abm/letters/letter-sending: queueAutoLetter → sendAutoLetters).
 * 3. Follows up scanned letters that did not convert (letter-results).
 *
 * Keeps itself to 20 seconds, so it can never eat the budget of the daily run.
 */

import { NextRequest, NextResponse } from "next/server";
import { syncLetterStatuses, sendAutoLetters } from "@/lib/abm/letters/letter-sending";
import { runFollowUps } from "@/lib/abm/letters/letter-results";
import { logger } from "@/lib/logger";

export const dynamic     = "force-dynamic";
export const runtime     = "nodejs";
export const maxDuration = 60;

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env["CRON_SECRET"];
  if (process.env["NODE_ENV"] !== "production" && !secret) return true;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const deadline = Date.now() + 20_000;
  try {
    const status = await syncLetterStatuses(Date.now() + 6_000);
    const follow = await runFollowUps(Date.now() + 4_000);
    const auto   = await sendAutoLetters(deadline);
    return NextResponse.json({
      ok: true, checked: status.checked, changed: status.changed,
      reminded: follow.reminded, emailed: follow.emailed, sent: auto.sent, failed: auto.failed,
    });
  } catch (err) {
    logger.error("[cron/abm-letters] failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ ok: false, error: "abm_letters_failed" }, { status: 500 });
  }
}
