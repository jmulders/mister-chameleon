/**
 * GET /api/admin/tenants/{tenantId}/letters/{campaignId}/print-pdf[?part=N]
 *
 * The print-ready PDF for a print shop: one A4 page per letter, the address in
 * the window of a C5 or DL window envelope (window on the left, DIN 5008 form
 * B). Only letters that may go out and were not handed to Stannp or posted
 * yet, in parts of PDF_PART_SIZE (x-parts says how many). The letters in it
 * are marked "In print file". Admin of this tenant only.
 */

import { NextRequest, NextResponse } from "next/server";
import { guardTenantRoute }          from "@/lib/admin-auth/route-guard";
import { loadCampaignLetters }       from "@/lib/abm/letters/campaign-letters";
import { markExported }              from "@/lib/abm/letters/campaign-store";
import { pdfPart }                   from "@/lib/abm/letters/letter-core";
import { letterTextsForCampaign, renderLetterBatch } from "@/lib/abm/letters/letter-texts";
import { setLetterVariants }         from "@/lib/abm/letters/letter-results";
import { withPdfRenderer }           from "@/lib/abm/letters/letter-pdf";
import { logger }                    from "@/lib/logger";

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

  const part = pdfPart(data.letters, Number(req.nextUrl.searchParams.get("part") ?? "1"));
  if (part.letters.length === 0) return NextResponse.json({ error: "No letters to print" }, { status: 404 });

  const texts = await letterTextsForCampaign(tenantId, { ...data, letters: part.letters });
  const html  = await renderLetterBatch(tenantId, data, part.letters, texts);
  let pdf: Uint8Array;
  try {
    pdf = await withPdfRenderer((render) => render(html));
  } catch (err) {
    // Say why, instead of a bare 500: the admin shows it, and nothing was marked.
    const detail = err instanceof Error ? err.message : String(err);
    logger.error("[print-pdf] could not make the PDF", { tenantId, campaignId, detail });
    return NextResponse.json({ error: "Could not make the PDF", detail }, { status: 500 });
  }

  const ids = part.letters.map((l) => l.recipient.id);
  await markExported(tenantId, ids);
  await setLetterVariants(tenantId, new Map(ids.flatMap((id) => {
    const t = texts.get(id);
    return t ? [[id, t.variant] as [string, string]] : [];
  })));

  const suffix = part.parts > 1 ? `-deel-${part.part}-van-${part.parts}` : "";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type":        "application/pdf",
      "content-disposition": `attachment; filename="brieven-${data.campaign.code}${suffix}.pdf"`,
      "cache-control":       "no-store",
      "x-letters":           String(ids.length),
      "x-parts":             String(part.parts),
    },
  });
}
