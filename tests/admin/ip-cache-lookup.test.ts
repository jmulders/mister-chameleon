/**
 * IP cache: look up one address (owner, 2 Dec 2026). The store holds only a
 * keyed hash, so the lookup hashes the typed address on the server and the
 * address never reaches storage, logs or the URL.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ipLookupCandidates } from "../../app/admin/platform/ip-cache/ip-lookup.ts";

test("accepts IPv4 and IPv6, trimmed, with a lowercase IPv6 form", () => {
  assert.deepEqual(ipLookupCandidates(" 203.0.113.7 "), ["203.0.113.7"]);
  assert.deepEqual(ipLookupCandidates("2001:DB8::1"), ["2001:DB8::1", "2001:db8::1"]);
  assert.deepEqual(ipLookupCandidates("2001:db8::1"), ["2001:db8::1"]);
});

test("rejects anything that is not an IP address", () => {
  for (const bad of ["", "  ", "steets.nl", "999.1.1.1", "1.2.3", "203.0.113.7, 10.0.0.1", "http://1.2.3.4"]) {
    assert.equal(ipLookupCandidates(bad), null, bad);
  }
});

const actions = readFileSync("app/admin/platform/ip-cache/actions.ts", "utf8");

test("the lookup queries by hash only and never returns or logs the address", () => {
  const fn = actions.slice(actions.indexOf("export async function lookupIpCacheAction"));
  assert.match(fn, /requireSuperAdminAction\(\)/);
  assert.match(fn, /isSuperAdmin\(session\)/);
  assert.match(fn, /\.in\("ip_hash", candidates\.map\(ipHash\)\)/);
  assert.match(fn, /\.select\(SAFE_COLS\)/);
  assert.doesNotMatch(fn, /console\.|logger|ip_hash:|ipHash\(ip\)/);
  assert.doesNotMatch(actions.match(/const SAFE_COLS =[^;]+;/)![0], /ip_hash/);
});

test("the address stays in the form: no URL, no storage", () => {
  const client = readFileSync("app/admin/platform/ip-cache/_components/IpLookup.tsx", "utf8");
  assert.match(client, /lookupIpCacheAction\(ip\)/);
  assert.doesNotMatch(client, /router\.|searchParams|localStorage|sessionStorage|location\./);
  assert.match(readFileSync("app/admin/platform/ip-cache/_components/IpCacheClient.tsx", "utf8"), /<IpLookup \/>/);
});
