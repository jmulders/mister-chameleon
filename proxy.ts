/**
 * Next.js Proxy — Session, Attribution & Admin Route Guard
 *
 * Runs at the Edge before any route handler or Server Component.
 * Responsibilities:
 *
 *   1. Read mc_session_id and mc_seen from the incoming Cookie header.
 *   2. Generate a new session UUID if mc_session_id is absent.
 *   3. Resolve UTM attribution from URL params + mc_attr cookie.
 *   4. Write any new or refreshed cookies onto the response.
 *   5. Forward mc_session_id in the request headers so Server Components
 *      can read the session ID without a second cookie parse.
 *   6. Forward the current pathname as x-pathname so the Admin layout can
 *      detect login routes and skip the auth shell without a DB call.
 *   7. Guard /admin/* routes — redirect to login when the session JWT is
 *      absent, expired, or in a pre-2FA state.
 *
 * ─── Admin route guard ────────────────────────────────────────────────────────
 *
 *   Public admin paths (no token required):
 *     /admin/login        — password form
 *     /admin/login/2fa    — TOTP / backup-code challenge
 *
 *   Protected admin paths (all others under /admin):
 *     • No valid token          → redirect to /admin/login
 *     • Token present but 2FA pending (twoFaEnabled && !twoFaVerified)
 *                               → redirect to /admin/login/2fa
 *     • Fully authenticated     → allow
 *
 *   The proxy performs zero DB I/O — it only verifies the JWT signature
 *   using the ADMIN_SESSION_SECRET environment variable (Web Crypto, HMAC-256).
 *
 * ─── Cookie forwarding strategy ───────────────────────────────────────────────
 *
 *   mc_session_id is injected into the forwarded request headers so the
 *   homepage Server Component always sees a populated session ID, even on
 *   the very first request before the browser receives the Set-Cookie response.
 *
 *   mc_seen is deliberately NOT injected into the forwarded request headers
 *   on a first visit — its absence is what signals "new" to detectVisitorContext().
 *   On subsequent visits the browser sends mc_seen itself, so the forwarded
 *   Cookie header naturally includes it and visitType resolves to "returning".
 *
 *   mc_attr is NOT injected into the forwarded request headers because:
 *   - On first visit with UTM, detectVisitorContext() reads from the URL directly.
 *   - On subsequent visits, the browser sends mc_attr itself in the Cookie header
 *     and detectVisitorContext() reads it as a fallback.
 *
 * ─── Attribution persistence ──────────────────────────────────────────────────
 *
 *   When the URL contains UTM params, or when an external referrer arrives with
 *   no existing mc_attr cookie, the attribution data is serialised and written
 *   to the mc_attr cookie (30-day lifetime, refreshed on each UTM touch).
 *
 *   Only with personalization consent. Without it the campaign of the current
 *   request is still forwarded (x-mc-utm-*), but nothing is stored and a stored
 *   cookie is neither read nor kept. See lib/consent/visitor-cookies.ts.
 *
 * ─── Performance ──────────────────────────────────────────────────────────────
 *
 *   Zero I/O — reads/writes only cookies, headers, and JWT (Web Crypto).
 *
 * ─── Matcher ──────────────────────────────────────────────────────────────────
 *
 *   Runs on all site pages. Excluded paths (see `config.matcher`):
 *     - Next.js internals (_next/*)
 *     - API routes (api/*)
 *     - Static files (anything with a file extension)
 *
 * ─── Dev tenant override via ?tenant= ────────────────────────────────────────
 *
 *   In development, if a `?tenant=<tenantId>` query parameter is present,
 *   the proxy injects it as an `x-tenant-override` request header so
 *   Server Components can resolve the correct tenant without carrying the
 *   query param through every internal link.
 */

import { type NextRequest, NextResponse } from "next/server";
import { buildContentSecurityPolicy, cspHeaderName } from "@/lib/security/csp";
import { resolveSession, SESSION_COOKIE, WEB_SESSION_COOKIE } from "@/data/session";
import { resolveConsent } from "@/lib/consent/server-consent";
import { planVisitorCookies } from "@/lib/consent/visitor-cookies";
import { resolveAttribution } from "@/context/attribution";
import {
  verifySession,
  ADMIN_SESSION_ENDED,
  ADMIN_TOKEN_COOKIE,
} from "@/lib/admin-auth/session";
import {
  checkRateLimit,
  extractClientIp,
  endpointFromPath,
} from "@/lib/rate-limiting";
import {
  LOCALE_COOKIE,
  isSupportedLocale,
} from "@/lib/locale";
import {
  DEV_TENANT_COOKIE,
  DEV_TENANT_COOKIE_MAX_AGE,
  isTenantOverrideEnabled,
} from "@/tenant/dev-tenant-cookie";

// ── Admin route helpers ───────────────────────────────────────────────────────

const ADMIN_PREFIX       = "/admin";
const DASHBOARD_PREFIX   = "/dashboard";
const ADMIN_LOGIN        = "/admin/login";
const ADMIN_LOGIN_2FA    = "/admin/login/2fa";
const ADMIN_FORGOT_PW    = "/admin/forgot-password";
const ADMIN_RESET_PW     = "/admin/reset-password";

/** True for any /admin/* path that does NOT require a session. */
function isAdminPublicPath(pathname: string): boolean {
  return pathname === ADMIN_LOGIN ||
         pathname.startsWith(ADMIN_LOGIN + "/") ||
         pathname === ADMIN_LOGIN_2FA ||
         pathname.startsWith(ADMIN_LOGIN_2FA + "/") ||
         pathname === ADMIN_FORGOT_PW ||
         pathname === ADMIN_RESET_PW;
}

/**
 * True for any path behind the admin login: /admin/* (public or protected) and
 * /dashboard/*. The dashboard shows visitor sessions, analytics and billing for
 * every tenant and was reachable by anyone who typed the URL; it has no public
 * pages of its own, so all of it is protected.
 */
function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_PREFIX ||
         pathname.startsWith(ADMIN_PREFIX + "/") ||
         pathname === DASHBOARD_PREFIX ||
         pathname.startsWith(DASHBOARD_PREFIX + "/");
}

// ── Proxy ─────────────────────────────────────────────────────────────────────

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  // ── Rate limiting (API routes only) ────────────────────────────────────────
  //
  // API routes are matched separately (see config.matcher below).  For every
  // /api/* request we check a per-minute counter in Supabase before anything
  // else.  Fails open on any infra error so legitimate traffic is never blocked
  // due to a transient DB issue.
  // /api/statamic-draft is internal Live Preview infrastructure, called
  // server-side (in bursts) by the CMS render-proxy. Exempt it from public
  // rate limiting so the editor preview is never 429'd.
  //
  // /api/health is the deploy pipeline's liveness probe: polled repeatedly right
  // after a release, from a small pool of GitHub-runner IPs. Under the public
  // limiter that shared IP is exhausted instantly, so the check returned 429 and
  // a healthy deploy was reported as failed. A health endpoint exists to be
  // polled — it must never be rate-limited. (First observed 18 Jul 2026: five
  // straight 429s on the post-deploy check while the site itself was fine.)
  //
  // /api/wp-plugin/update is the self-hosted WordPress plugin's update manifest.
  // WordPress polls it on every admin page load, on cron, and on every forced
  // "Check again" — and many tenant sites (or several sites behind one agency /
  // shared-host IP) hit it from the same address. Under the public limiter that
  // shared IP is exhausted, the server-side wp_remote_get gets a 429 with an
  // empty body, and WordPress therefore never sees a new version — so plugin
  // updates silently never appeared. It is a public, side-effect-free, cacheable
  // manifest (Cache-Control public), so it must never be rate-limited. (Diagnosed
  // 21 Jul 2026: the plugin's own update-diagnostics panel reported HTTP 429.)
  //
  // /api/snippet/decide and /api/v1/slot are rate-limited INSIDE their routes,
  // where the siteKey is known: decide per siteKey + visitor IP, v1/slot per
  // siteKey. A per-IP limit here was wrong for both — v1/slot is called
  // server-to-server by the CMS adapter, so every visitor of a site shares the
  // CMS host's IP and a whole site was throttled at ~20 pageviews/min.
  //
  // /api/plugin/wp/update and /api/plugin/wp/download are the update proxy for
  // the WordPress plugin, where a site identifies itself by its siteKey. They
  // are called by the site's server like the manifest above, so they share its
  // problem with one hosting IP. Unlike the manifest they do work per call (a tenant lookup, and
  // the download fetches the ZIP from GitHub), so they are not left unlimited:
  // each is rate-limited INSIDE its route, per siteKey.
  const RATE_LIMIT_EXEMPT = new Set([
    "/api/statamic-draft",
    "/api/health",
    "/api/wp-plugin/update",
    "/api/plugin/wp/update",
    "/api/plugin/wp/download",
    "/api/snippet/decide",
    "/api/v1/slot",
    // The snippet script itself: the same file for everyone, served from the
    // CDN. Counting it cost a database write before every load, and the
    // per-IP limit could refuse the script to a whole office behind one IP.
    "/api/snippet.js",
  ]);
  if (pathname.startsWith("/api/") && !RATE_LIMIT_EXEMPT.has(pathname)) {
    const endpoint  = endpointFromPath(pathname);
    const clientIp  = extractClientIp(request.headers);
    const rl        = await checkRateLimit(endpoint, clientIp);

    const rlHeaders: Record<string, string> = {
      "X-RateLimit-Limit":     String(rl.limit),
      "X-RateLimit-Remaining": String(Math.max(0, rl.limit - rl.count)),
      "X-RateLimit-Reset":     String(
        Math.floor(Date.now() / 1000) + rl.retryAfterSeconds,
      ),
    };

    if (!rl.allowed) {
      return new NextResponse(
        JSON.stringify({
          error:   "Too Many Requests",
          message: `Rate limit exceeded. Retry after ${rl.retryAfterSeconds} seconds.`,
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After":  String(rl.retryAfterSeconds),
            ...rlHeaders,
          },
        },
      );
    }

    // Allowed — forward with rate-limit headers attached.
    const response = NextResponse.next();
    for (const [k, v] of Object.entries(rlHeaders)) {
      response.headers.set(k, v);
    }
    return response;
  }

  // An exempt API path is done here too. It used to fall through to the page
  // logic below and came back with a visitor cookie and the page CSP: a
  // Set-Cookie on /api/snippet.js keeps the CDN from caching the script, and
  // on the cross-origin decide and slot calls the cookie had no use at all.
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const cookieHeader = request.headers.get("cookie");

  // ── Visitor session (public pages) ─────────────────────────────────────────
  const session      = resolveSession(cookieHeader);
  const attribution  = resolveAttribution(request);
  // Anonymity boundary: the cookies that remember a visitor across visits
  // (mc_session_id 30d, mc_seen 365d, mc_attr 30d) are only set with
  // personalization consent (read from mc_consent). The billing web-session
  // cookie (mc_ws, 30min) stays essential. Without consent the render paths
  // already fall back to an ephemeral per-request id, and resolveAttribution()
  // above leaves a stored mc_attr unread.
  const consent = resolveConsent(cookieHeader);

  // Build modified request headers
  const requestHeaders = new Headers(request.headers);

  // Always forward the current pathname so layouts can detect route segments
  // without needing usePathname() (which is client-only).
  requestHeaders.set("x-pathname", pathname);

  // ── Content-Security-Policy (per-request nonce) ────────────────────────────
  //
  // Fresh nonce each request, authorising the inline scripts (Next hydration +
  // the GTM snippet) without a bare 'unsafe-inline'. Forwarded two ways:
  //   • x-nonce            — the root layout reads it to nonce the GTM snippet.
  //   • Content-Security-Policy request header — Next reads it to auto-nonce its
  //     own hydration scripts.
  // The browser-facing header (report-only by default, enforced when CSP_ENFORCE
  // is set) is attached to every page/redirect response below. This is the SINGLE
  // source of truth for the CSP (next.config.mjs no longer sets one).
  const cspNonce = btoa(crypto.randomUUID());
  const csp = buildContentSecurityPolicy({
    nonce: cspNonce,
    isDev: process.env.NODE_ENV === "development",
  });
  requestHeaders.set("x-nonce", cspNonce);
  requestHeaders.set("Content-Security-Policy", csp);

  if (session.isNewSession) {
    const existing  = requestHeaders.get("cookie") ?? "";
    const separator = existing.length > 0 ? "; " : "";
    requestHeaders.set(
      "cookie",
      `${existing}${separator}${SESSION_COOKIE}=${session.sessionId}`,
    );
  }

  // Same trick for the billable web-session cookie: on the first request of a
  // visit the browser has not received the Set-Cookie yet, so inject it into the
  // forwarded request. Without this the very first pageview of every visit — the
  // one that actually gets personalised — would be counted under a value the
  // next pageview no longer carries, billing each visit twice.
  if (session.isNewWebSession) {
    const existing  = requestHeaders.get("cookie") ?? "";
    const separator = existing.length > 0 ? "; " : "";
    requestHeaders.set(
      "cookie",
      `${existing}${separator}${WEB_SESSION_COOKIE}=${session.webSessionId}`,
    );
  }

  // ── /home → / canonical redirect ────────────────────────────────────────────
  //
  // "/home" is the CMS slug that maps to the homepage document in Sanity.
  // It is reachable as a URL because app/(site)/[slug]/page.tsx catches all
  // CMS-backed slugs including "home".  However "/" is the canonical homepage
  // URL — served by app/(site)/page.tsx which runs the full adaptive decision
  // engine (rules, experiments, AI).  The [slug]/page.tsx path is a "no-engine"
  // path: context slots resolve from static CMS fallback keys only.
  //
  // Redirecting /home → / ensures:
  //   1. There is one canonical URL for the homepage (SEO: no duplicate content).
  //   2. Visitors on /home get the decision-engine-powered experience.
  //   3. Contextual theme rules triggered by ?utm_source=google (or any other
  //      campaign/season/device rule) work identically on both paths — the
  //      theme is decided in app/layout.tsx which runs for all routes, but
  //      the homepage decision engine (hero/proof/cta variants) only runs on /.
  //   4. All query params (?utm_source=google etc.) are preserved so the
  //      attribution pipeline fires correctly on the canonical URL.
  //
  // 301 (permanent) redirect: signals to search engines that "/" is canonical.
  if (pathname === "/home") {
    const canonicalUrl = new URL("/", request.url);
    // Preserve every query param (UTM, debug, preview, etc.)
    for (const [key, value] of request.nextUrl.searchParams.entries()) {
      canonicalUrl.searchParams.set(key, value);
    }
    return NextResponse.redirect(canonicalUrl, { status: 301 });
  }

  // ── UTM forwarding ──────────────────────────────────────────────────────────
  // App Router layouts cannot read searchParams directly — forward UTM query
  // params as x-mc-utm-* request headers so the root layout (app/layout.tsx)
  // can read them via next/headers for contextual theme decisioning.
  //
  // Fallback strategy: URL params take precedence (first touch wins within a
  // request), but if the URL has no UTM params we fall back to the mc_attr
  // attribution cookie (already parsed into attribution.data above).  This
  // ensures contextual theme rules keep firing on every navigation after the
  // landing page — not just on the initial UTM-bearing URL.
  const { searchParams } = request.nextUrl;
  const UTM_ATTRIBUTION_MAP: ReadonlyArray<
    readonly [string, string, keyof NonNullable<typeof attribution.data>]
  > = [
    ["utm_source",   "x-mc-utm-source",   "utmSource"],
    ["utm_medium",   "x-mc-utm-medium",   "utmMedium"],
    ["utm_campaign", "x-mc-utm-campaign", "utmCampaign"],
    ["utm_content",  "x-mc-utm-content",  "utmContent"],
    ["utm_term",     "x-mc-utm-term",     "utmTerm"],
  ];
  for (const [param, header, attrKey] of UTM_ATTRIBUTION_MAP) {
    const fromUrl    = searchParams.get(param) ?? null;
    const fromCookie = attribution.data?.[attrKey] ?? null;
    const value      = fromUrl ?? fromCookie;
    if (value) requestHeaders.set(header, value);
  }

  // ── Dev / preview tenant override ───────────────────────────────────────────
  //
  // When ?tenant=<id> is present, inject it as x-tenant-override so the current
  // request resolves immediately.  Also write mc_dev_tenant cookie onto the
  // response so the override persists across all subsequent navigations without
  // carrying the query param in every link.
  //
  // Active in local dev AND on Vercel preview/staging (never production) — see
  // isTenantOverrideEnabled(). Lets a staging deploy be pointed at any real
  // tenant for testing.
  let devTenantCookieToSet: string | null = null;
  if (isTenantOverrideEnabled()) {
    const tenantParam = request.nextUrl.searchParams.get("tenant")?.trim();
    if (tenantParam) {
      requestHeaders.set("x-tenant-override", tenantParam);
      // Persist as cookie so navigation links don't need to carry ?tenant=
      const existing = request.cookies.get(DEV_TENANT_COOKIE)?.value ?? null;
      if (existing !== tenantParam) {
        devTenantCookieToSet = tenantParam;
      }
    }
  }

  // ── Admin route guard ───────────────────────────────────────────────────────
  //
  // All /admin/* routes are guarded here at the Edge so that even a direct
  // URL visit never renders protected server components.
  //
  // ── Server Action exemption ───────────────────────────────────────────────
  //
  // Server Action requests (POST + `next-action` header) are excluded from
  // HTTP-level proxy redirects.  React's fetch call does not survive a
  // mid-flight 307 redirect: the followed response loses both the
  // `x-action-redirect` header and the `text/x-component` content-type that
  // the client router requires, which triggers the E394 runtime error
  // "An unexpected response was received from the server".
  //
  // The individual Server Actions and the Next.js action handler are
  // responsible for their own auth checks and routing when invoked directly.
  if (isAdminPath(pathname)) {
    const isServerAction =
      request.method === "POST" && !!request.headers.get("next-action");

    const tokenCookie = request.cookies.get(ADMIN_TOKEN_COOKIE)?.value ?? null;
    const adminSession = tokenCookie ? await verifySession(tokenCookie) : null;

    if (!isAdminPublicPath(pathname)) {
      // Protected route — require a valid, fully-verified session.
      // Server Actions are exempt: they carry their own auth-check logic.
      if (!isServerAction) {
        if (!adminSession) {
          // No valid token → login page, preserving the intended destination.
          const loginUrl = new URL(ADMIN_LOGIN, request.url);
          loginUrl.searchParams.set("next", pathname);
          return NextResponse.redirect(loginUrl);
        }

        if (adminSession.twoFaEnabled && !adminSession.twoFaVerified) {
          // Valid pre-2FA token — send to the TOTP challenge.
          const twoFaUrl = new URL(ADMIN_LOGIN_2FA, request.url);
          return NextResponse.redirect(twoFaUrl);
        }
      }
    } else {
      // Public login/2fa route — if the user is already fully authenticated,
      // send them to the admin home so they don't have to go back manually.
      // Skip for Server Action requests (see exemption note above).
      // Not for the ended route: it exists for tokens that are signed but no
      // longer valid, which this JWT-only check cannot tell from good ones.
      if (
        !isServerAction &&
        pathname !== ADMIN_SESSION_ENDED &&
        adminSession &&
        (!adminSession.twoFaEnabled || adminSession.twoFaVerified)
      ) {
        return NextResponse.redirect(new URL(ADMIN_PREFIX, request.url));
      }
    }
  }

  // ── Build response ──────────────────────────────────────────────────────────
  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  // Browser-facing CSP: report-only by default, enforced when CSP_ENFORCE is set.
  // (Redirect responses above are not HTML and carry no scripts, so they don't
  // need it; the redirect target re-enters the proxy and gets its own CSP.)
  response.headers.set(cspHeaderName(), csp);

  // The admin and the dashboard may not be shown inside another site's frame.
  // The policy above does carry frame-ancestors, but it is report-only unless
  // CSP_ENFORCE is set, and a report-only frame-ancestors blocks nothing. This
  // one line is always enforced, so a hostile page cannot lay the admin under
  // an invisible frame and have an admin click through it. Site pages are left
  // out on purpose: the CMS live preview frames those.
  if (isAdminPath(pathname)) {
    response.headers.append("Content-Security-Policy", "frame-ancestors 'self'");
    response.headers.set("X-Frame-Options", "SAMEORIGIN");
  }

  const isSecure = process.env.NODE_ENV === "production";

  // ── Visitor session + attribution cookies ─────────────────────────────────
  // One plan for this response and for the ?lang= redirect below: which cookies
  // may be set under the visitor's consent, and which stored ones must go.
  const visitorCookies = planVisitorCookies({
    session,
    attribution,
    consent,
    cookieHeader,
    secure: isSecure,
  });
  const applyVisitorCookies = (target: NextResponse) => {
    for (const spec of visitorCookies.set) {
      target.cookies.set(spec.name, spec.value, {
        maxAge:   spec.maxAge,
        path:     spec.path,
        httpOnly: spec.httpOnly,
        sameSite: spec.sameSite,
        secure:   spec.secure,
      });
    }
    for (const name of visitorCookies.expire) {
      // Expires as well as Max-Age: on a rendered page Next emits the proxy's
      // cookies a second time and drops a Max-Age of 0 there, which would leave
      // an empty session cookie behind. The past date survives that copy.
      target.cookies.set(name, "", {
        maxAge:   0,
        expires:  new Date(0),
        path:     "/",
        httpOnly: true,
        sameSite: "lax",
        secure:   isSecure,
      });
    }
  };
  applyVisitorCookies(response);

  // ── Dev tenant cookie (development only) ─────────────────────────────────
  if (devTenantCookieToSet) {
    response.cookies.set({
      name:     DEV_TENANT_COOKIE,
      value:    devTenantCookieToSet,
      maxAge:   DEV_TENANT_COOKIE_MAX_AGE,
      path:     "/",
      httpOnly: true,
      sameSite: "lax",
      secure:   false, // always dev
    });
  }

  // ── Locale cookie + redirect ───────────────────────────────────────────────
  //
  // When ?lang=<code> is present in the URL and the code is a supported locale,
  // we REDIRECT to the same URL without the ?lang= param, with the locale cookie
  // already set on the redirect response.
  //
  // Why redirect instead of just setting the cookie on the NextResponse.next()?
  //   Next.js middleware can only pass data to server components via request
  //   headers (not response cookies).  Setting the cookie on the NextResponse.next()
  //   response stores it in the browser for the NEXT request, but the *current*
  //   page still reads the old locale from the incoming request.  A redirect
  //   causes the browser to make a second request that already carries the new
  //   cookie, so getLocale() immediately returns the correct locale and the page
  //   renders in the chosen language on the very first navigation.
  //
  // Supported codes: "en" | "nl" | "de"
  const langParam = request.nextUrl.searchParams.get("lang");
  if (langParam && isSupportedLocale(langParam)) {
    // Build the redirect target — same URL, ?lang= removed, other params kept.
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.searchParams.delete("lang");

    const redirectResponse = NextResponse.redirect(redirectUrl);

    // ── Set locale cookie on the redirect response ──────────────────────────
    redirectResponse.cookies.set({
      name:     LOCALE_COOKIE,
      value:    langParam,
      maxAge:   60 * 60 * 24 * 365,   // 1 year
      path:     "/",
      httpOnly: false,                 // readable by client JS (language switcher)
      sameSite: "lax",
      secure:   isSecure,
    });

    // ── Forward session + attribution cookies onto the redirect ─────────────
    // These were computed above for the original response.  They must also be
    // attached to the redirect response so that a new-session visitor doesn't
    // lose their session ID between the redirect and the following GET.
    // Same plan as above, so the redirect follows the same consent rule.
    applyVisitorCookies(redirectResponse);

    return redirectResponse;
  }

  return response;
}

// ── Route matcher ─────────────────────────────────────────────────────────────

export const config = {
  matcher: [
    /*
     * Pattern 1 — Page routes:
     *   Match all request paths EXCEPT:
     *   - _next/static   (static assets bundled by Next.js)
     *   - _next/image    (Next.js Image Optimisation API)
     *   - api/*          (handled by pattern 2 below)
     *   - favicon.ico    (browser default icon request)
     *   - Any path ending in a file extension (e.g. .png, .svg, .js, .css)
     *     These are public assets served from /public — no session needed.
     */
    "/((?!_next/static|_next/image|api/|favicon.ico|.*\\..*).*)",

    /*
     * Pattern 2 — API routes:
     *   All /api/* paths are matched for rate limiting.
     *   The proxy short-circuits after the rate-limit check and never
     *   touches session cookies or admin auth for these paths.
     */
    "/api/:path*",

    /*
     * Pattern 3 — Everything behind the admin login, dots included:
     *   Pattern 1 skips any path with a dot in it, to leave public assets
     *   alone. That also skipped /admin/pages/some.id, so the guard never ran
     *   for it. No static file lives under these two prefixes.
     */
    "/admin/:path*",
    "/dashboard/:path*",
  ],
};
