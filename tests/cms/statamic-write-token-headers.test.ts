/**
 * A write to a tenant's CMS carries the token in both headers the template's
 * write route accepts, and a failed write says what it most likely means.
 */

import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";

import { StatamicClient, writeFailureHint } from "@/cms/providers/statamic-client";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function capture(status: number, body: unknown) {
  const seen: { headers?: Record<string, string> } = {};
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    seen.headers = init?.headers as Record<string, string>;
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return seen;
}

describe("Statamic writes: token headers", () => {
  it("sends the token as Bearer and as X-MC-Write-Token", async () => {
    const seen = capture(201, { data: { id: "1", slug: "home" } });
    await new StatamicClient("https://cms.example.test", "tok").upsertEntry("pages", "home", { title: "Home" });
    assert.equal(seen.headers?.["Authorization"], "Bearer tok");
    assert.equal(seen.headers?.["X-MC-Write-Token"], "tok");
  });

  it("sends neither without a token", async () => {
    const seen = capture(201, { data: { id: "1", slug: "home" } });
    await new StatamicClient("https://cms.example.test", undefined).upsertEntry("pages", "home", {});
    assert.equal(seen.headers?.["Authorization"], undefined);
    assert.equal(seen.headers?.["X-MC-Write-Token"], undefined);
  });

  it("explains a rejected token in the error", async () => {
    capture(401, { error: "Unauthorized" });
    await assert.rejects(
      new StatamicClient("https://cms.example.test", "tok").upsertEntry("pages", "home", {}),
      /MISTER_CHAMELEON_CMS_WRITE_TOKEN differs/,
    );
  });
});

describe("writeFailureHint", () => {
  it("tells a wrong token from a missing one and from an unconfigured CMS", () => {
    assert.match(writeFailureHint(401, true),  /differs from the Statamic API key/);
    assert.match(writeFailureHint(401, false), /No write token was sent/);
    assert.match(writeFailureHint(503, true),  /no write token configured, or is still deploying/);
    assert.equal(writeFailureHint(500, true), "");
  });
});
