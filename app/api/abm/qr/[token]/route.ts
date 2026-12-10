/**
 * GET /api/abm/qr/{token}[?c=<campaign>][&format=png]
 *
 * The QR code for a lead's personal link, for a printed letter. It encodes
 * https://<tenant site>/go/<token>?c=<campaign>, so a scan lands on /go, which
 * records the visit for the campaign (lib/abm/letters).
 *
 * SVG by default (vector, sharp at any print size); PNG at 1200 px for tools
 * that need a bitmap. Only for a live lead of this tenant: anything else is a
 * plain 404, so the endpoint is not a QR generator for arbitrary text and does
 * not say why it refused.
 */

import { NextRequest, NextResponse } from "next/server";
import QRCode                        from "qrcode";
import { getActiveTenant }           from "@/tenant/get-active-tenant";
import { getTenantById }             from "@/tenant/server";
import { getAbmLeadByHandle }        from "@/lib/abm/abm-store";
import { buildLeadLinks }            from "@/lib/abm/letters/letter-core";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await ctx.params;
  const notFound = new NextResponse("Not found", { status: 404 });

  let tenantId: string;
  try {
    tenantId = (await getActiveTenant()).tenantId;
  } catch {
    return notFound;
  }

  const lead = await getAbmLeadByHandle(tenantId, token);
  // The QR always encodes the opaque identifier, also when asked by vanity path.
  if (!lead) return notFound;

  // The same base as the links in the admin and the print file.
  const tenant = await getTenantById(tenantId).catch(() => null);
  const { purl } = buildLeadLinks({
    baseUrl:      tenant?.primaryDomain || req.nextUrl.origin,
    identifier:   lead.identifier,
    campaignCode: req.nextUrl.searchParams.get("c"),
  });

  // M (15% recovery) keeps the code small and survives a fold or a smudge.
  const opts = { errorCorrectionLevel: "M" as const, margin: 4, color: { dark: "#000000", light: "#ffffff" } };
  const headers = {
    "cache-control":          "private, max-age=3600",
    "x-content-type-options": "nosniff",
    "x-robots-tag":           "noindex",
  };

  if (req.nextUrl.searchParams.get("format") === "png") {
    const png = await QRCode.toBuffer(purl, { ...opts, type: "png", width: 1200 });
    return new NextResponse(new Uint8Array(png), { headers: { ...headers, "content-type": "image/png" } });
  }
  const svg = await QRCode.toString(purl, { ...opts, type: "svg" });
  return new NextResponse(svg, { headers: { ...headers, "content-type": "image/svg+xml; charset=utf-8" } });
}
