/**
 * Without analytics consent the client-context endpoint answered 204 with a
 * JSON body, which the Response constructor rejects, so the route threw and
 * every visitor without consent got a 500 (seen live on 8-12-2026).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("client-context without consent", () => {
  it("answers 204 without a body", () => {
    const src = readFileSync(new URL("../../app/api/client-context/route.ts", import.meta.url), "utf8");
    assert.match(src, /return new NextResponse\(null, \{ status: 204 \}\);/);
    assert.doesNotMatch(src, /NextResponse\.json\([^)]*\{ status: 204 \}\)/);
  });

  it("a 204 with a body is invalid", () => {
    assert.throws(() => new Response(JSON.stringify({ ok: true }), { status: 204 }));
    assert.doesNotThrow(() => new Response(null, { status: 204 }));
  });
});
