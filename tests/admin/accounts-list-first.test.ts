/**
 * Target accounts reads like Segments (owner, 9 Dec 2026): the list first,
 * "+ New lead" top right, and that opens the fields or a CSV import.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../app/admin/tenants/[tenantId]/audience/accounts/_components/AbmClient.tsx", import.meta.url), "utf8");

test("the add form and the CSV import are no longer open sections above the list", () => {
  assert.doesNotMatch(src, />Add a lead</);
  assert.doesNotMatch(src, /data-tour="accounts-import"/);
  assert.ok(src.indexOf('data-tour="accounts-add"') < src.indexOf('data-tour="accounts-list"'));
});

test("+ New lead opens a panel with both ways to add", () => {
  assert.match(src, /New lead\s*<\/button>/);
  assert.match(src, /\["form", "Fill in the fields"\], \["csv", "Import leads \(CSV\)"\]/);
  assert.match(src, /adding === "form" \?/);
  assert.match(src, /setAdding\(null\)/, "Cancel and a successful save close the panel");
});

test("the tour no longer points at the removed import section", () => {
  const tours = readFileSync(new URL("../../lib/help/tours.ts", import.meta.url), "utf8");
  assert.doesNotMatch(tours, /target: "accounts-import"/);
  assert.match(tours, /id: "accounts", version: 2/);
});
