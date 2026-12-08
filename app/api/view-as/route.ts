/**
 * GET /api/view-as?rule=<ruleId>&label=<label>&path=/page
 *
 * Opens a page of the site as if that rule matched (see lib/scenario/view-as.ts).
 * Writes the scenario cookie for this session and redirects to the page, on
 * this host only. What it shows is what any visitor that rule matches sees, so
 * it needs no sign-in; it counts no rule fire and stores nothing about the
 * visit (scenario requests are kept out of the stores).
 */

import { NextResponse, type NextRequest } from "next/server";
import { VIEW_AS_COOKIE, isViewAsRuleId, viewAsCookieValue, viewAsTarget } from "@/lib/scenario/view-as";

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const rule   = params.get("rule");
  const target = new URL(viewAsTarget(params.get("path")), request.nextUrl.origin);
  const res    = NextResponse.redirect(target, 303);
  res.headers.set("Cache-Control", "no-store");
  if (!isViewAsRuleId(rule)) return res;
  // Not HttpOnly: the bar on the site clears it, as the scenario panel does.
  res.headers.append(
    "Set-Cookie",
    `${VIEW_AS_COOKIE}=${viewAsCookieValue(rule, params.get("label"))}; Path=/; SameSite=Lax; Secure`,
  );
  return res;
}
