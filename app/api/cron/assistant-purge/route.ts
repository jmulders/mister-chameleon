/**
 * GET /api/cron/assistant-purge
 *
 * Retention for the admin AI assistant (docs/design/ai-assistent.md):
 * conversations with their messages after 30 days, proposals and their outcome
 * after 12 months.
 *
 * Security: CRON_SECRET Bearer header (optional in non-production). Mirrors the
 * other purge crons; invoked by /api/cron/daily.
 */

import { NextRequest, NextResponse } from "next/server";
import { purgeAssistantData } from "@/ai/assistant/store";
import { logger }             from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env["CRON_SECRET"];
  if (process.env["NODE_ENV"] !== "production" && !cronSecret) return true;
  if (!cronSecret) return false;
  const authHeader = request.headers.get("authorization") ?? "";
  return authHeader === `Bearer ${cronSecret}`;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorized(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  try {
    const deleted = await purgeAssistantData();
    const durationMs = Date.now() - startedAt;
    logger.info("[assistant-purge] Completed", { ...deleted, durationMs });
    return NextResponse.json({ ok: true, ...deleted, durationMs, runAt: new Date().toISOString() });
  } catch (err) {
    logger.error("[assistant-purge] Unexpected error", { error: String(err) });
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
