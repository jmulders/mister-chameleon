/**
 * Every section block the platform ships a fieldset for is a set in
 * mc_page_blocks. mrc_pricing_section shipped without one, so the platform's
 * copy of mc_page_blocks lacked the Pricing Section the CMS template has, and
 * syncing the template from the platform would have dropped it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const DIR = "provisioning/statamic/fieldsets";
const pageBlocks = readFileSync(`${DIR}/mc_page_blocks.yaml`, "utf8");

test("every mrc_*_section fieldset is imported by a set in mc_page_blocks", () => {
  const sections = readdirSync(DIR).filter((f) => /^mrc_.+_section\.yaml$/.test(f)).map((f) => f.replace(/\.yaml$/, ""));
  assert.ok(sections.includes("mrc_pricing_section"));
  const missing = sections.filter((h) => !new RegExp(`import: ${h}\\b`).test(pageBlocks));
  assert.deepEqual(missing, []);
});

test("every fieldset mc_page_blocks imports exists", () => {
  const imported = [...pageBlocks.matchAll(/import: (\w+)/g)].map((m) => m[1]!);
  assert.deepEqual(imported.filter((h) => !existsSync(`${DIR}/${h}.yaml`)), []);
});
