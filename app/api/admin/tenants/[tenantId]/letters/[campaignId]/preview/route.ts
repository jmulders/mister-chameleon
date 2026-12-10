/**
 * GET /api/admin/tenants/{tenantId}/letters/{campaignId}/preview[?recipient=<id>][&format=pdf]
 *
 * One letter of a campaign as it will be printed: HTML (A4, opens in the
 * browser) or a PDF. Without ?recipient the first letter that may go out.
 * Admin of this tenant only.
 */

import { NextRequest, NextResponse } from "next/server";
import { guardTenantRoute }          from "@/lib/admin-auth/route-guard";
import { loadCampaignLetters }       from "@/lib/abm/letters/campaign-letters";
import { renderLetter }              from "@/lib/abm/letters/letter-texts";
import { letterHtmlToPdf }           from "@/lib/abm/letters/letter-pdf";
import { SKIP_LABELS }               from "@/lib/abm/letters/letter-core";

export const runtime     = "nodejs";
export const dynamic     = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ tenantId: string; campaignId: string }> },
): Promise<NextResponse> {
  const { tenantId, campaignId } = await params;
  const guard = await guardTenantRoute(tenantId);
  if (!guard.ok) return guard.response;

  const data = await loadCampaignLetters(tenantId, campaignId);
  if (!data) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

  const wanted = req.nextUrl.searchParams.get("recipient");
  const letter = wanted
    ? data.letters.find((l) => l.recipient.id === wanted)
    : data.letters.find((l) => !l.skip);
  if (!letter) return NextResponse.json({ error: "No letter to preview yet" }, { status: 404 });
  if (letter.skip) return NextResponse.json({ error: `No letter for this lead: ${SKIP_LABELS[letter.skip]}` }, { status: 422 });

  const html = await renderLetter(tenantId, data, letter);

  if (req.nextUrl.searchParams.get("format") === "pdf") {
    try {
      const pdf = await letterHtmlToPdf(html);
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "content-type":        "application/pdf",
          "content-disposition": `inline; filename="brief-${data.campaign.code}.pdf"`,
          "cache-control":       "no-store",
        },
      });
    } catch (err) {
      return NextResponse.json({ error: `PDF failed: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
    }
  }

  return new NextResponse(html, {
    headers: {
      "content-type":            "text/html; charset=utf-8",
      "cache-control":           "no-store",
      // The page is ours and fully inline: no scripts, no outside requests.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    },
  });
}
