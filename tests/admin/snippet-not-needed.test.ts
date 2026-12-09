/**
 * The Mister Chameleon site is served by the platform, so its snippet is off,
 * and that is right. The page said "Disabled · Integration is paused", which
 * read as a fault (owner, 9 Dec 2026).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("a platform-served tenant is told it does not need the snippet", () => {
  const page = read("app/admin/tenants/[tenantId]/snippet/page.tsx");
  assert.match(page, /resolveSiteMode\(tenant\) !== "embed"/);
  assert.match(page, /This site does not need the snippet\./);
});

test("an off snippet with a key reads as ready, not paused", () => {
  const client = read("app/admin/tenants/[tenantId]/snippet/_components/SnippetPageClient.tsx");
  assert.doesNotMatch(client, /Integration is paused/);
  assert.match(client, /: "Off"\}/);
});
