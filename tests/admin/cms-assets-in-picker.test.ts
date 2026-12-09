/**
 * The image picker shows the CMS's files next to the library (owner, 9 Dec
 * 2026): most block images live on the CMS host, not in the library.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the picker has a CMS files tab, shown only when the tenant has a CMS", () => {
  const src = read("components/admin/AssetPickerModal.tsx");
  assert.match(src, /\.\.\.\(cmsAvailable \? \[\{ key: "cms" as Tab, label: "CMS files" \}\] : \[\]\)/);
  assert.match(src, /data-testid="asset-picker-cms"/);
  assert.match(src, /publicUrl: asset\.url,/, "a CMS file is picked by its URL on the CMS host");
  assert.match(src, /isVideo \? a\.kind === "video" : a\.kind === "image"/);
});

test("the files come from Statamic's assets API, read only and tenant-guarded", () => {
  const src = read("lib/assets/cms-assets-action.ts");
  assert.match(src, /^"use server";/);
  assert.match(src, /await requireTenantAction\(tenantId\);/);
  assert.match(src, /\/api\/assets\/assets\?/);
  assert.match(src, /filter\[path:contains\]/);
  assert.match(src, /if \(!base\) return \{ available: false \};/);
  assert.doesNotMatch(src, /export (interface|type) /, "a use-server file exports functions only");
});
