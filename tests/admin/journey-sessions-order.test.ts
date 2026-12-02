/**
 * Journey's session list puts sessions without last_seen_at last (owner,
 * 2 Dec 2026: statamic's 87 stub rows filled the whole switcher, every option
 * read "Awareness · 21b8f9d9… · ·" and the recent visitors were not listed).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("journey session list order", () => {
  it("orders by last_seen_at descending with NULLS LAST", () => {
    const src = readFileSync("app/admin/tenants/[tenantId]/audience/journey/actions.ts", "utf8");
    assert.match(src, /\.order\("last_seen_at", \{ ascending: false, nullsFirst: false \}\)/);
    assert.doesNotMatch(src, /\.order\("last_seen_at", \{ ascending: false \}\)/);
  });
});
