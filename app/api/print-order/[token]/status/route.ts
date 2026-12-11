/**
 * POST /api/print-order/{token}/status — a print shop reports progress from
 * its order page (a plain form: step=printing|posted). The token in the link
 * is the key; the answer is a redirect back to the page.
 */

import { NextRequest, NextResponse } from "next/server";
import { shopAdvanceByToken } from "@/lib/abm/letters/print-shop-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }): Promise<NextResponse> {
  const { token } = await params;
  const form = await req.formData().catch(() => null);
  const step = form?.get("step") === "posted" ? "posted" : form?.get("step") === "printing" ? "printing" : null;
  const back = new URL(`/print-order/${encodeURIComponent(token)}`, req.url);
  if (!step) { back.searchParams.set("error", "1"); return NextResponse.redirect(back, 303); }
  const res = await shopAdvanceByToken(token, step);
  if (res.ok) back.searchParams.set("done", step); else back.searchParams.set("error", "1");
  const out = NextResponse.redirect(back, 303);
  out.headers.set("referrer-policy", "no-referrer");
  return out;
}
