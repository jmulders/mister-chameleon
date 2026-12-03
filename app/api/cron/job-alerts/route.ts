/**
 * GET /api/cron/job-alerts
 *
 * Sends job alerts: a new open vacancy goes to the subscribers of its field
 * (lib/job-alerts/run.ts). Invoked by /api/cron/daily.
 *
 * Security: CRON_SECRET Bearer header (optional in non-production), like the
 * other daily jobs.
 */

import { NextRequest, NextResponse } from "next/server";
import { runJobAlerts } from "@/lib/job-alerts/run";
import { logger }       from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env["CRON_SECRET"];
  if (process.env["NODE_ENV"] !== "production" && !cronSecret) return true;
  if (!cronSecret) return false;
  return (request.headers.get("authorization") ?? "") === `Bearer ${cronSecret}`;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorized(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const startedAt = Date.now();
  try {
    const result = await runJobAlerts();
    logger.info("[job-alerts] Completed", { ...result, errors: result.errors.length, durationMs: Date.now() - startedAt });
    return NextResponse.json({ ok: true, ...result, durationMs: Date.now() - startedAt, runAt: new Date().toISOString() });
  } catch (err) {
    logger.error("[job-alerts] Unexpected error", { error: String(err) });
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
