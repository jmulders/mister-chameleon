/**
 * Ad rate card: euro input, percentage parsing and the revenue split example.
 * IP cache page: intro uses the real TTL constants instead of hard-coded days.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseEuroToCents, centsToEuroInput, parsePercent, splitRevenue,
} from "../../app/admin/platform/ad-pricing/_components/rate-card-math.ts";

test("euro input becomes whole cents", () => {
  assert.equal(parseEuroToCents("0.50"), 50);
  assert.equal(parseEuroToCents("0,5"), 50);
  assert.equal(parseEuroToCents("1"), 100);
  assert.equal(parseEuroToCents(" 2.05 "), 205);
  assert.equal(parseEuroToCents("0.10"), 10);
  for (const bad of ["", "-1", "abc", "1.234", "1e3", "€1"]) assert.equal(parseEuroToCents(bad), null, bad);
});

test("cents go back into the input with two decimals", () => {
  assert.equal(centsToEuroInput(50), "0.50");
  assert.equal(centsToEuroInput(10), "0.10");
  assert.equal(centsToEuroInput(500), "5.00");
});

test("percentage accepts 0 to 100", () => {
  assert.equal(parsePercent("5"), 5);
  assert.equal(parsePercent("12,5"), 12.5);
  assert.equal(parsePercent("0"), 0);
  assert.equal(parsePercent("100"), 100);
  for (const bad of ["", "101", "-1", "x"]) assert.equal(parsePercent(bad), null, bad);
});

test("publisher gets its share, platform keeps the rest", () => {
  assert.deepEqual(splitRevenue(50, 5), { advertiserCents: 50, publisherCents: 2.5, platformCents: 47.5 });
  assert.deepEqual(splitRevenue(10, 0), { advertiserCents: 10, publisherCents: 0, platformCents: 10 });
});

test("rate card form saves only valid, changed values", () => {
  const src = readFileSync("app/admin/platform/ad-pricing/_components/AdPricingForm.tsx", "utf8");
  assert.match(src, /disabled=\{pending \|\| !dirty \|\| !valid\}/);
  assert.match(src, /htmlFor=\{id\}/);
});

test("IP cache intro reads the TTLs from the cache module", () => {
  const src = readFileSync("app/admin/platform/ip-cache/page.tsx", "utf8");
  for (const c of ["MATCH_TTL_MS", "NO_MATCH_TTL_MS", "HARD_RETENTION_MATCH_MS", "HARD_RETENTION_NO_MATCH_MS"]) {
    assert.ok(src.includes(`days(${c})`), c);
  }
  assert.ok(!/max-w-3xl/.test(src), "intro should use the full width");
});
