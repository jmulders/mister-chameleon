/**
 * GET|POST /api/ad/view?ad=<id>&pub=<host>&sid=<visitor>&m=<minute>
 *
 * Viewability beacon: the snippet calls this once when at least half of an ad
 * has been in view for one second. Stored as a "viewable" ad event, at most
 * one per impression (the key mirrors the impression's), and only when that
 * impression exists. Reporting only, never billed. Always answers 204 so the
 * page never waits on it and a probe learns nothing.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAdById, recordAdEvent, impressionRecorded } from "@/lib/ads/serve";
import { impressionKey, parseViewBeacon, viewKey } from "@/lib/ads/viewability";

const HEADERS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control":                "no-store",
};

async function handle(request: NextRequest): Promise<NextResponse> {
  const beacon = parseViewBeacon(request.nextUrl.searchParams, Date.now());
  if (beacon && await impressionRecorded(impressionKey(beacon.adId, beacon.sessionId, beacon.minuteBucket))) {
    const ad = await getAdById(beacon.adId);
    if (ad) {
      await recordAdEvent({
        tenantId:        ad.ad_tenant_id,
        adId:            ad.id,
        publisherDomain: beacon.publisher,
        eventType:       "viewable",
        sessionId:       beacon.sessionId,
        eventKey:        viewKey(beacon.adId, beacon.sessionId, beacon.minuteBucket),
        metadata:        { m: beacon.minuteBucket },
      });
    }
  }
  return new NextResponse(null, { status: 204, headers: HEADERS });
}

export const GET  = handle;
export const POST = handle;

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: HEADERS });
}
