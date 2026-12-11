/**
 * GET /admin/login/ended — clear a session that is signed but no longer valid,
 * then show the login page. See ADMIN_SESSION_ENDED in lib/admin-auth/session.ts
 * for why plain /admin/login loops for such a session.
 *
 * Checks the session itself before clearing anything, so a link to this
 * address cannot sign out someone whose session is still good: they go back
 * to /admin instead.
 */

import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_TOKEN_COOKIE,
  adminSessionEnded,
  sessionCookieOptions,
  verifySession,
} from "@/lib/admin-auth/session";
import { getAdminSessionEpoch } from "@/data/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token   = request.cookies.get(ADMIN_TOKEN_COOKIE)?.value ?? null;
  const session = token ? await verifySession(token) : null;
  const epoch   = session ? await getAdminSessionEpoch(session.sub) : null;

  if (!adminSessionEnded(session, epoch)) {
    return NextResponse.redirect(new URL("/admin", request.url));
  }

  const response = NextResponse.redirect(new URL("/admin/login", request.url));
  // Same name, path and flags as when it was set, plus an Expires in the past:
  // some browsers keep a cookie that only gets Max-Age=0.
  const isSecure = process.env.NODE_ENV === "production";
  response.cookies.set(ADMIN_TOKEN_COOKIE, "", { ...sessionCookieOptions(0, isSecure), expires: new Date(0) });
  response.cookies.set("mc_editor", "", { path: "/", maxAge: 0, expires: new Date(0) });
  return response;
}
