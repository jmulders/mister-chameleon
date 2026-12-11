/**
 * GET /api/admin/platform/print-orders/{orderId}/pdf[?part=N]
 *
 * The print-ready PDF of a Mister Chameleon print order, for the print shop:
 * one A4 page per letter, the address in the window of a C5 or DL window
 * envelope (window on the left), in parts of PDF_PART_SIZE. Superadmin only.
 */

import { NextRequest, NextResponse } from "next/server";
import { guardSuperAdminRoute }      from "@/lib/admin-auth/route-guard";
import { getPrintOrder, orderLetters } from "@/lib/abm/letters/print-service";
import { partOf }                    from "@/lib/abm/letters/print-orders";
import { PDF_PART_SIZE }             from "@/lib/abm/letters/letter-core";
import { letterTextsForCampaign, renderLetterBatch } from "@/lib/abm/letters/letter-texts";
import { setLetterVariants }         from "@/lib/abm/letters/letter-results";
import { withPdfRenderer }           from "@/lib/abm/letters/letter-pdf";

export const runtime     = "nodejs";
export const dynamic     = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
): Promise<NextResponse> {
  const guard = await guardSuperAdminRoute();
  if (!guard.ok) return guard.response;
  const { orderId } = await params;

  const order = await getPrintOrder(orderId);
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const found = await orderLetters(order);
  if (!found || found.letters.length === 0) return NextResponse.json({ error: "No letters in this order" }, { status: 404 });

  const part  = partOf(found.letters, Number(req.nextUrl.searchParams.get("part") ?? "1"), PDF_PART_SIZE);
  const texts = await letterTextsForCampaign(order.tenantId, { ...found.data, letters: part.items });
  const html  = await renderLetterBatch(order.tenantId, found.data, part.items, texts);
  const pdf   = await withPdfRenderer((render) => render(html));

  // Which text each letter had, for the results per variant.
  await setLetterVariants(order.tenantId, new Map(part.items.flatMap((l) => {
    const t = texts.get(l.recipient.id);
    return t ? [[l.recipient.id, t.variant] as [string, string]] : [];
  })));

  const suffix = part.parts > 1 ? `-deel-${part.part}-van-${part.parts}` : "";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type":        "application/pdf",
      "content-disposition": `attachment; filename="printorder-${order.tenantId}-${orderId.slice(0, 8)}${suffix}.pdf"`,
      "cache-control":       "no-store",
      "x-letters":           String(part.items.length),
      "x-parts":             String(part.parts),
    },
  });
}
