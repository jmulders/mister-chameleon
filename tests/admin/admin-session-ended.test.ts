/**
 * A session that is signed but no longer valid (its admin was deleted, or a
 * password reset bumped session_epoch) must end at the login page, not loop.
 *
 * The loop: the proxy only checks the JWT, finds it good and bounces
 * /admin/login to /admin; the page's session check finds no user and sends the
 * visitor to /admin/login again, dozens of times a second. The fix sends such
 * a session to /admin/login/ended, which clears the cookie first.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import fs               from "node:fs";

import { adminSessionEnded, ADMIN_SESSION_ENDED } from "../../lib/admin-auth/session.ts";

const read = (f: string) => fs.readFileSync(f, "utf8");

describe("adminSessionEnded", () => {
  it("is false only when the stored epoch matches the token's", () => {
    assert.equal(adminSessionEnded({ epoch: 3 }, 3), false);
  });

  it("is true for a deleted user (no stored epoch)", () => {
    assert.equal(adminSessionEnded({ epoch: 3 }, null), true);
  });

  it("is true after a password reset (epoch moved on)", () => {
    assert.equal(adminSessionEnded({ epoch: 3 }, 4), true);
  });

  it("is true without a valid token", () => {
    assert.equal(adminSessionEnded(null, null), true);
  });
});

describe("the ended route", () => {
  const file = "app/admin/login/ended/route.ts";

  it("lives at the address the constant names", () => {
    assert.equal(ADMIN_SESSION_ENDED, "/admin/login/ended");
    assert.ok(fs.existsSync(file));
  });

  it("clears the session cookie with an Expires in the past and shows the login page", () => {
    const src = read(file);
    assert.match(src, /cookies\.set\(ADMIN_TOKEN_COOKIE, "",[^\n]*expires: new Date\(0\)/);
    assert.match(src, /redirect\(new URL\("\/admin\/login", request\.url\)\)/);
  });

  it("does not sign out a session that is still good", () => {
    const src = read(file);
    assert.match(src, /if \(!adminSessionEnded\(session, epoch\)\) \{\s*return NextResponse\.redirect\(new URL\("\/admin", request\.url\)\)/);
  });
});

describe("the session check and the proxy", () => {
  it("getRequiredAdminSession sends an ended session to the ended route, not to /admin/login", () => {
    const src = read("lib/admin-auth/authorization.ts");
    const fn  = src.slice(src.indexOf("export async function getRequiredAdminSession"));
    assert.match(fn, /if \(adminSessionEnded\(session, currentEpoch\)\) \{\s*redirect\(ADMIN_SESSION_ENDED\)/);
  });

  it("the security page does the same for a missing user", () => {
    assert.match(read("app/admin/account/security/page.tsx"), /if \(!user\) redirect\(ADMIN_SESSION_ENDED\)/);
  });

  it("the proxy does not bounce the ended route to /admin", () => {
    const src    = read("proxy.ts");
    const bounce = src.slice(src.indexOf("Public login/2fa route"), src.indexOf("return NextResponse.redirect(new URL(ADMIN_PREFIX"));
    assert.match(bounce, /pathname !== ADMIN_SESSION_ENDED/);
  });
});
