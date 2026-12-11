/**
 * GET /api/admin/tenants/{tenantId}/letters/{campaignId}/printone-test
 *
 * A free test through the tenant's Print.one account: the first letter that
 * may go out, rendered by Print.one with the campaign's design (a design
 * preview, no item). Nothing is printed or charged. Print.one's warnings come
 * in the x-printone-warnings header.
 * Admin of this tenant only.
 */

import { NextResponse }       from "next/server";
import { guardTenantRoute }   from "@/lib/admin-auth/route-guard";
import { printoneTestLetter } from "@/lib/abm/letters/printone-sending";

export const runtime     = "nodejs";
export const dynamic     = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ tenantId: string; campaignId: string }> },
): Promise<NextResponse> {
  const { tenantId, campaignId } = await params;
  const guard = await guardTenantRoute(tenantId);
  if (!guard.ok) return guard.response;
  const res = await printoneTestLetter(tenantId, campaignId);
  if (!res.ok) return NextResponse.json({ error: "Test failed", detail: res.error }, { status: 502 });
  return new NextResponse(new Uint8Array(res.pdf), {
    headers: {
      "content-type":        "application/pdf",
      "content-disposition": `attachment; filename="printone-test.pdf"`,
      "cache-control":       "no-store",
      "x-printone-warnings": encodeURIComponent(res.warnings.join(" | ").slice(0, 1000)),
    },
  });
}
