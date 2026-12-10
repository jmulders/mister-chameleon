/**
 * GET /api/admin/tenants/{tenantId}/letters/{campaignId}/print-file[?sep=semicolon]
 *
 * Downloads the print file of a letter campaign: a zip with adressen.csv, the
 * QR codes and a LEESMIJ.txt (lib/abm/letters/print-file). Recipients in the
 * file are marked "exported". Admin of this tenant only.
 */

import { NextRequest, NextResponse } from "next/server";
import { guardTenantRoute }          from "@/lib/admin-auth/route-guard";
import { loadCampaignLetters }       from "@/lib/abm/letters/campaign-letters";
import { buildPrintZip }             from "@/lib/abm/letters/print-file";
import { markExported }              from "@/lib/abm/letters/campaign-store";
import { letterTextsForCampaign }    from "@/lib/abm/letters/letter-texts";
import { setLetterVariants }         from "@/lib/abm/letters/letter-results";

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

  const delim = req.nextUrl.searchParams.get("sep") === "semicolon" ? ";" : ",";
  // The letter text per lead (fase 2): the variant whose rule matches.
  const texts = await letterTextsForCampaign(tenantId, data);
  const out   = await buildPrintZip(data, delim, texts);
  await markExported(tenantId, out.recipientIds);
  // Which text each letter had, for the results per variant (fase 4). Not for
  // a letter already sent through Stannp: that one keeps the variant it was sent with.
  const viaProvider = new Set(data.letters.filter((l) => l.recipient.provider).map((l) => l.recipient.id));
  await setLetterVariants(tenantId, new Map(out.recipientIds.filter((id) => !viaProvider.has(id)).flatMap((id) => {
    const t = texts.get(id);
    return t ? [[id, t.variant] as [string, string]] : [];
  })));

  return new NextResponse(new Uint8Array(out.zip), {
    headers: {
      "content-type":        "application/zip",
      "content-disposition": `attachment; filename="brieven-${data.campaign.code}.zip"`,
      "cache-control":       "no-store",
      "x-letters":           String(out.recipientIds.length),
      "x-letters-skipped":   String(out.skipped),
    },
  });
}
