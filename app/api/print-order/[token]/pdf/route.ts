/**
 * GET /api/print-order/{token}/pdf[?part=N] — the PDF of a Mister Chameleon
 * print order, for the print shop that holds the link. Only while the order is
 * open (ordered or printing): after "posted" the names and addresses are no
 * longer handed out. In parts of PDF_PART_SIZE.
 */

import { NextRequest, NextResponse } from "next/server";
import { orderForShopToken } from "@/lib/abm/letters/print-shop-service";
import { orderLetters } from "@/lib/abm/letters/print-service";
import { partOf } from "@/lib/abm/letters/print-orders";
import { PDF_PART_SIZE } from "@/lib/abm/letters/letter-core";
import { letterTextsForCampaign, renderLetterBatch } from "@/lib/abm/letters/letter-texts";
import { setLetterVariants } from "@/lib/abm/letters/letter-results";
import { withPdfRenderer } from "@/lib/abm/letters/letter-pdf";

export const runtime     = "nodejs";
export const dynamic     = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }): Promise<NextResponse> {
  const { token } = await params;
  const found = await orderForShopToken(token);
  if (!found || (found.order.status !== "ordered" && found.order.status !== "printing")) {
    return NextResponse.json({ error: "This link no longer works" }, { status: 404 });
  }
  const { order } = found;
  const letters = await orderLetters(order);
  if (!letters || letters.letters.length === 0) return NextResponse.json({ error: "No letters in this order" }, { status: 404 });

  const part  = partOf(letters.letters, Number(req.nextUrl.searchParams.get("part") ?? "1"), PDF_PART_SIZE);
  const texts = await letterTextsForCampaign(order.tenantId, { ...letters.data, letters: part.items });
  const html  = await renderLetterBatch(order.tenantId, letters.data, part.items, texts);
  const pdf   = await withPdfRenderer((render) => render(html));
  await setLetterVariants(order.tenantId, new Map(part.items.flatMap((l) => {
    const t = texts.get(l.recipient.id);
    return t ? [[l.recipient.id, t.variant] as [string, string]] : [];
  })));

  const suffix = part.parts > 1 ? `-deel-${part.part}-van-${part.parts}` : "";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type":        "application/pdf",
      "content-disposition": `attachment; filename="printopdracht-${order.id.slice(0, 8)}${suffix}.pdf"`,
      "cache-control":       "no-store",
      "referrer-policy":     "no-referrer",
      "x-robots-tag":        "noindex",
    },
  });
}
