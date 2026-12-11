/**
 * GET /api/cron/abm-letters — nightly, the last job of /api/cron/daily.
 *
 * 1. Asks Stannp (a net under the webhook) and Print.one how letters in
 *    transit are doing.
 *    Mister Chameleon print orders at a Print.one shop follow its status and
 *    are posted once Print.one sent every letter; orders still "ordered" go
 *    to Print.one (tenants could cancel during the day).
 * 2. Follows up letters (letter-results): a scan without conversion (Slack,
 *    email or a second letter) and a letter nobody scanned (a second letter).
 * 3. Sends the automatic letters: leads that qualified during the day
 *    (queueAutoLetter) and the follow-up letters of step 2, when Stannp is
 *    connected (letter-sending: sendAutoLetters).
 *
 * Keeps itself to 20 seconds, so it can never eat the budget of the daily run.
 */

import { NextRequest, NextResponse } from "next/server";
import { syncLetterStatuses, sendAutoLetters } from "@/lib/abm/letters/letter-sending";
import { runFollowUps } from "@/lib/abm/letters/letter-results";
import { syncPrintoneStatuses } from "@/lib/abm/letters/printone-sending";
import { pushDuePrintoneOrders, syncPrintoneShopOrders } from "@/lib/abm/letters/print-shop-service";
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
    const status = await syncLetterStatuses(Date.now() + 3_000);
    const p1     = await syncPrintoneStatuses(Date.now() + 2_000);
    const shopP1 = await syncPrintoneShopOrders(Date.now() + 2_000);
    const follow = await runFollowUps(Date.now() + 3_000);
    // Mister Chameleon print orders for a Print.one shop that tenants did not cancel today.
    const pushed = await pushDuePrintoneOrders(Date.now() + 4_000);
    const auto   = await sendAutoLetters(deadline);
    return NextResponse.json({
      ok: true, checked: status.checked + p1.checked + shopP1.checked, changed: status.changed + p1.changed,
      reminded: follow.reminded, emailed: follow.emailed, lettered: follow.lettered, sent: auto.sent, failed: auto.failed,
      printOrdersPushed: pushed.orders, printOrdersPosted: shopP1.posted,
    });
  } catch (err) {
    logger.error("[cron/abm-letters] failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ ok: false, error: "abm_letters_failed" }, { status: 500 });
  }
}
