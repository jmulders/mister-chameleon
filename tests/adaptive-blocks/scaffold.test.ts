/**
 * Sitemap hero placeholders give way to a starter's real heroes (second
 * frissel-test rollout, 9 Dec 2026: with the sitemap first, every page hero
 * showed the page title because the starter kept the placeholders).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blockFingerprint, isUntouchedScaffold } from "@/lib/adaptive-blocks/scaffold";

const placeholder = {
  isActive: true,
  defaultVariant: { title: "Diensten", layoutVariant: "hero_page_banner", media: { kind: "image", url: "https://cms.example/assets/a.jpg", alt: "Diensten", fit: "cover" } },
  adaptiveVariants: [],
};

test("the fingerprint ignores key order and missing optional fields", () => {
  const reordered = {
    adaptiveVariants: [],
    defaultVariant: { media: { fit: "cover", alt: "Diensten", url: "https://cms.example/assets/a.jpg", kind: "image" }, layoutVariant: "hero_page_banner", title: "Diensten", subtitle: undefined },
    isActive: true,
  };
  assert.equal(blockFingerprint(reordered), blockFingerprint(placeholder));
});

test("an untouched placeholder may be replaced, an edited one not", () => {
  const recorded = blockFingerprint(placeholder);
  assert.equal(isUntouchedScaffold(placeholder, recorded), true);
  const edited = { ...placeholder, defaultVariant: { ...placeholder.defaultVariant, title: "Alles voor koeling en klimaat" } };
  assert.equal(isUntouchedScaffold(edited, recorded), false);
  const withVariant = { ...placeholder, adaptiveVariants: [{ variantKey: "hero_spoed", content: { title: "Storing?" } }] };
  assert.equal(isUntouchedScaffold(withVariant, recorded), false);
  assert.equal(isUntouchedScaffold({ ...placeholder, isActive: false }, recorded), false);
});

test("a block without a recorded fingerprint is never a placeholder", () => {
  assert.equal(isUntouchedScaffold(placeholder, undefined), false);
  assert.equal(isUntouchedScaffold(placeholder, ""), false);
});

test("the sitemap records the placeholders it creates, as stored", () => {
  const src = readFileSync("app/admin/tenants/[tenantId]/setup/sitemap-actions.ts", "utf8");
  assert.match(src, /scaffolds\[block\.key\] = blockFingerprint\(stored\)/);
  assert.match(src, /const stored = res\.ok \? await getAdaptiveBlockByKey\(block\.key, tenantId\) : null/);
  assert.match(src, /sitemapHeroScaffolds: \{ \.\.\.\(fresh\.sitemapHeroScaffolds \?\? \{\}\), \.\.\.scaffolds \}/);
});

test("the starter replaces an untouched placeholder and forgets it afterwards", () => {
  const src = readFileSync("blueprints/apply-blueprint.ts", "utf8");
  assert.match(src, /if \(current && !force && !isUntouchedScaffold\(current, scaffolds\[block\.key\]\)\) continue;/);
  assert.match(src, /delete scaffolds\[block\.key\]; replacedScaffold = true;/);
  assert.match(src, /saveTenant\(\{ \.\.\.fresh, sitemapHeroScaffolds: scaffolds \}\)/);
});
