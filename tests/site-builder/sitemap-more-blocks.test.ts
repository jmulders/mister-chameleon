/**
 * The sitemap reaches the whole block library (Korvex demo, 9 Dec 2026: "gebruik
 * zoveel mogelijk relevante content blokken"): pricing tiers and the photo
 * slider had no word, and "listing" always meant a collection listing.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSitemap } from "@/lib/site-builder/sitemap/parse";
import { STATAMIC_SETS } from "@/lib/site-builder/sitemap/vocabulary";
import { readFileSync } from "node:fs";

test("pricing, gallery and floating contact have words, with their variants", () => {
  const s = parseSitemap("Home / [hero]\nSamenwerken /samenwerken [hero:banner] [prijzen] [galerij:listing_slider] [zwevend-contact] [pricing_section]", "s.txt");
  assert.deepEqual(s.issues.filter((i) => i.level === "error"), []);
  const blocks = s.pages[1]!.blocks.map((b) => `${b.type}${b.variant ? ":" + b.variant : ""}`);
  assert.deepEqual(blocks, ["context_slot:banner", "pricing_section", "listing:listing_slider", "floating_contact", "pricing_section"]);
});

test("every set the sitemap accepts is a set in mc_page_blocks", () => {
  const pageBlocks = readFileSync("provisioning/statamic/fieldsets/mc_page_blocks.yaml", "utf8");
  for (const set of STATAMIC_SETS) assert.match(pageBlocks, new RegExp(`^\\s+${set}:$`, "m"), set);
});
