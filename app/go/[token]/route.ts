/**
 * ABM personalized-URL entry point — GET /go/{token}
 *
 * The opaque handle a lead is sent to (e.g. /go/ax93z). Resolves the lead for
 * the active tenant, stamps its id into the `mc_lead` cookie, records the visit,
 * and 307-redirects to the lead's target page. The Node-side AbmLeadEnricher then
 * personalizes subsequent pages from the cookie.
 *
 * Consent: the cookie is only set when the visitor allowed personalization
 * (mc_consent). Without it the redirect still happens, to the same page, but
 * nothing is stored and the page is the one every visitor gets. The reasoning
 * is in lib/abm/lead-cookie.ts.
 *
 * Fail-open: unknown / paused / expired handles silently redirect to "/" — never
 * a 404 or an error that reveals the mechanism. Vanity paths (e.g.
 * /offer-for-john) reach here too: the (site)/[slug] route detects a vanity
 * match on a page miss and forwards to /go/{identifier}.
 *
 * See docs/abm-personalized-urls.md.
 */

import { NextRequest, NextResponse, after } from "next/server";
import { getActiveTenant }           from "@/tenant/get-active-tenant";
import { getAbmLeadByHandle, recordAbmVisit } from "@/lib/abm/abm-store";
import { fireAbmVisitWebhook }        from "@/lib/abm/abm-webhook";
import { resolveConsent }             from "@/lib/consent/server-consent";
import { LEAD_COOKIE, LEAD_COOKIE_MAX_AGE, leadCookieAllowed } from "@/lib/abm/lead-cookie";
import { normaliseCampaignCode }     from "@/lib/abm/letters/letter-core";
import { recordLetterScan }          from "@/lib/abm/letters/letter-results";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await ctx.params;
  // ?c=<campaign code>: the QR code on a printed letter carries it, so the scan
  // counts for that campaign (lib/abm/letters). Not passed on to the target page.
  const campaignCode = normaliseCampaignCode(req.nextUrl.searchParams.get("c"));
  const origin    = req.nextUrl.origin;
  const home      = NextResponse.redirect(new URL("/", origin));

  let tenantId: string;
  try {
    tenantId = (await getActiveTenant()).tenantId;
  } catch {
    return home;
  }

  const lead = await getAbmLeadByHandle(tenantId, token);
  if (!lead) return home; // fail-open

  // Only allow internal redirect targets (never an open redirect).
  const target = lead.targetPath.startsWith("/") ? lead.targetPath : "/";

  const res = NextResponse.redirect(new URL(target, origin), { status: 307 });

  // Remember the lead only when the visitor allowed personalization. The
  // visitor's own choice is read here; the tenant's privacy ceiling is applied
  // where the cookie is read (the page pipelines).
  if (leadCookieAllowed(resolveConsent(req.headers.get("cookie")))) {
    res.cookies.set(LEAD_COOKIE, lead.id, {
      httpOnly: true,
      sameSite: "lax",
      secure:   true,
      path:     "/",
      maxAge:   LEAD_COOKIE_MAX_AGE,
    });
  }

  // After the redirect is sent: record the visit (with the landing path) and
  // fan out the optional outbound webhook. Runs post-response via after() so it
  // never blocks the redirect, yet still executes reliably on the platform.
  after(async () => {
    await recordAbmVisit(lead.id, target, campaignCode);
    await fireAbmVisitWebhook(lead, target, campaignCode);
    // A letter: the QR code (with ?c=) or the short link typed from it. The
    // first scan is noted on the letter and alerts sales.
    await recordLetterScan(tenantId, lead.id, campaignCode);
  });

  return res;
}
