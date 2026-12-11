/**
 * A page left open during a deploy fails on its next Server Action with an
 * unknown action id (HTTP 409). Without Vercel Skew Protection (not on Hobby)
 * the admin's error screen reloads the page once instead of showing "This page
 * could not load", and never loops.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  isStaleDeploymentError, shouldAutoReload, STALE_RELOAD_WINDOW_MS,
} from "../../lib/stale-deployment.ts";

describe("isStaleDeploymentError", () => {
  it("knows the unknown Server Action error, by name and by message", () => {
    const e = new Error('Server Action "404aef27e421af11a0536533dd6ba7114a1ca63506" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action');
    assert.ok(isStaleDeploymentError(e));
    assert.ok(isStaleDeploymentError(Object.assign(new Error("x"), { name: "UnrecognizedActionError" })));
  });

  it("knows a script of the old build that is gone", () => {
    assert.ok(isStaleDeploymentError(Object.assign(new Error("Loading chunk 3794 failed."), { name: "ChunkLoadError" })));
  });

  it("leaves every other error to the normal error screen", () => {
    assert.equal(isStaleDeploymentError(new Error("An error occurred in the Server Components render.")), false);
    assert.equal(isStaleDeploymentError(new TypeError("Cannot read properties of undefined")), false);
    assert.equal(isStaleDeploymentError(null), false);
    assert.equal(isStaleDeploymentError("Server Action"), false);
  });
});

describe("shouldAutoReload", () => {
  const now = 1_800_000_000_000;
  it("reloads the first time", () => {
    assert.equal(shouldAutoReload(null, now), true);
  });
  it("does not reload twice within the window, so a real fault cannot loop", () => {
    assert.equal(shouldAutoReload(now - 5_000, now), false);
  });
  it("reloads again after the window, e.g. at the next deploy", () => {
    assert.equal(shouldAutoReload(now - STALE_RELOAD_WINDOW_MS - 1, now), true);
  });
  it("ignores a stored time in the future (clock change)", () => {
    assert.equal(shouldAutoReload(now + 60_000, now), true);
  });
});

describe("the admin error screen", () => {
  const src = readFileSync(new URL("../../components/admin/RouteError.tsx", import.meta.url), "utf8");
  it("reloads once for a stale page and remembers it in sessionStorage", () => {
    assert.match(src, /if \(!shouldAutoReload\(last, now\)\) \{ setReloading\(false\); return; \}/);
    assert.match(src, /sessionStorage\.setItem\(STALE_RELOAD_KEY, String\(now\)\)/);
    assert.match(src, /window\.location\.reload\(\)/);
  });
  it("wraps storage in try/catch (private windows can throw)", () => {
    assert.match(src, /try \{ last = Number\(window\.sessionStorage\.getItem/);
  });
  it("is the error screen of the admin and the dashboard", () => {
    for (const f of ["app/admin/error.tsx", "app/dashboard/error.tsx"]) {
      assert.match(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"), /<RouteError /);
    }
  });
});
