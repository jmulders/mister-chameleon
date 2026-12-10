/**
 * POST /api/webhooks/stannp/{tenantId} — Stannp's mailpiece_status events.
 *
 * Set up in the tenant's Stannp account (Settings › Webhooks) with this URL and
 * the secret from the admin (Letters › Sending). Every event must carry a valid
 * X-Stannp-Signature; only Stannp's "test_url" check, which changes nothing,
 * is answered 200 without one, because Stannp refuses to save a webhook whose
 * check fails. Lives under /api/webhooks/, which the firewall lets through.
 */

import { NextRequest, NextResponse } from "next/server";
import { verifyStannpSignature } from "@/lib/abm/letters/stannp";
import { applyStannpWebhook, getStannpWebhookSecret } from "@/lib/abm/letters/letter-sending";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> },
): Promise<NextResponse> {
  const { tenantId } = await params;
  const raw = await req.text();
  if (raw.length > 1_000_000) return NextResponse.json({ error: "Too large" }, { status: 413 });

  let payload: { event?: string } = {};
  try { payload = JSON.parse(raw) as { event?: string }; } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  if (payload.event === "test_url") return NextResponse.json({ ok: true });

  const secret = await getStannpWebhookSecret(tenantId);
  if (!verifyStannpSignature(raw, req.headers.get("x-stannp-signature"), secret)) {
    return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  }
  const changed = await applyStannpWebhook(tenantId, payload);
  return NextResponse.json({ ok: true, changed });
}
