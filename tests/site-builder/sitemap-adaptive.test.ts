/**
 * [adaptief:<place> blok=<key>] places an adaptive block somewhere other than
 * the hero (owner, 9 Dec 2026: Frissel has features, quotes and a closer as
 * adaptive blocks on the home page and Werken bij).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSitemap } from "@/lib/site-builder/sitemap/parse";
import { sitemapToStatamic, adaptiveKeyFor } from "@/lib/site-builder/sitemap/to-statamic";

const TEXT = [
  "Home /   [hero:video beeld=frissel-hero-v1.mp4] [adaptief:features blok=feature_page_home] [stats] [adaptief:testimonials blok=proof_page_home] [adaptief:cta]",
  "Werken bij /werken-bij   [hero:split] [adaptief:afsluiter]",
].join("\n");

test("the word parses to a slot of the right type", () => {
  const sm = parseSitemap(TEXT);
  assert.deepEqual(sm.issues.filter((i) => i.level === "error"), []);
  const home = sm.pages.find((p) => p.path === "/")!;
  assert.deepEqual(home.blocks.filter((b) => b.type === "context_slot").map((b) => b.target), ["hero", "feature", "proof", "cta"]);
});

test("each slot shows its named block, or <slot>_page_<page>", () => {
  const sm = parseSitemap(TEXT);
  const home = sm.pages.find((p) => p.path === "/")!;
  const [, feat, proof, cta] = home.blocks.filter((b) => b.type === "context_slot");
  assert.equal(adaptiveKeyFor(home, feat!), "feature_page_home");
  assert.equal(adaptiveKeyFor(home, proof!), "proof_page_home");
  assert.equal(adaptiveKeyFor(home, cta!), "cta_page_home");
  const wb = sm.pages.find((p) => p.path === "/werken-bij")!;
  assert.equal(adaptiveKeyFor(wb, wb.blocks[1]!), "cta_page_werken_bij");
});

test("only the hero becomes a hero block; the other slots land in the page", () => {
  const build = sitemapToStatamic(parseSitemap(TEXT), { cmsBaseUrl: "https://cms.example.nl", content: "none" });
  assert.deepEqual(build.heroBundle.blocks.map((b) => b.key), ["hero_page_home", "hero_page_werken_bij"]);
  const home = build.files["content/collections/pages/nl/home.md"]!;
  assert.match(home, /slot_type: feature\n\s+variant_key: feature_page_home/);
  assert.match(home, /slot_type: cta\n\s+variant_key: cta_page_home/);
});

test("an adaptive block without a place is an error", () => {
  const sm = parseSitemap("Home /  [adaptief]");
  assert.ok(sm.issues.some((i) => i.level === "error" && /needs its place/.test(i.message)));
});
