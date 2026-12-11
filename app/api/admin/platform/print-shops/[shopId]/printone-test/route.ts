/**
 * GET /api/admin/platform/print-shops/{shopId}/printone-test
 *
 * A free test letter through a Print.one print shop, with made-up details:
 * a draft item, Print.one's PDF preview as the download, and the draft
 * cancelled. Shows where Print.one puts the address. Superadmin only.
 */

import { NextResponse }           from "next/server";
import { guardSuperAdminRoute }   from "@/lib/admin-auth/route-guard";
import { printoneShopTestLetter } from "@/lib/abm/letters/print-shop-service";

export const runtime     = "nodejs";
export const dynamic     = "force-dynamic";
export const maxDuration = 60;

export async function GET(_req: Request, { params }: { params: Promise<{ shopId: string }> }): Promise<NextResponse> {
  const guard = await guardSuperAdminRoute();
  if (!guard.ok) return guard.response;
  const { shopId } = await params;
  const res = await printoneShopTestLetter(shopId);
  if (!res.ok) return NextResponse.json({ error: "Test failed", detail: res.error }, { status: 502 });
  return new NextResponse(new Uint8Array(res.pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="printone-proefbrief.pdf"`, "cache-control": "no-store" },
  });
}
