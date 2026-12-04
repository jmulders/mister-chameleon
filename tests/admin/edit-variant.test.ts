/**
 * Audience variants can be edited, added and removed from the "Pages ×
 * audiences" view (owner, 4 Dec 2026: before this the variants of a block
 * could not be edited anywhere in the admin).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { withVariantContent, withoutVariant } from "../../lib/adaptive-blocks/edit-variant.ts";

const c = (title: string) => ({ title, subtitle: "" });
const variants = [
  { variantKey: "hero_role_bureau",    label: "Rol Bureau",    content: c("old bureau") },
  { variantKey: "hero_role_technisch", label: "Rol Technisch", content: c("technisch") },
];

describe("withVariantContent", () => {
  it("replaces the content of the variant with that key, in place, keeping its label", () => {
    const next = withVariantContent(variants, { key: "hero_role_bureau", label: "ignored" }, c("new bureau"));
    assert.deepEqual(next.map((v) => v.variantKey), ["hero_role_bureau", "hero_role_technisch"]);
    assert.equal(next[0].content.title, "new bureau");
    assert.equal(next[0].label, "Rol Bureau");
    assert.equal(next[1], variants[1]);
  });

  it("adds a variant that is not there yet at the end, with its label", () => {
    const next = withVariantContent(variants, { key: "hero_consideration", label: "Fase Vergelijkt" }, c("vergelijkt"));
    assert.equal(next.length, 3);
    assert.deepEqual(next[2], { variantKey: "hero_consideration", label: "Fase Vergelijkt", content: c("vergelijkt") });
  });

  it("leaves the input alone", () => {
    withVariantContent(variants, { key: "hero_role_bureau", label: "" }, c("x"));
    assert.equal(variants[0].content.title, "old bureau");
  });
});

describe("withoutVariant", () => {
  it("removes only the variant with that key", () => {
    assert.deepEqual(withoutVariant(variants, "hero_role_bureau").map((v) => v.variantKey), ["hero_role_technisch"]);
  });
});

describe("the editor and the grid", () => {
  const root = new URL("../../", import.meta.url);
  const read = (p: string) => readFileSync(new URL(p, root), "utf8");

  it("starts the form from the variant, or a copy of the default for a new one", () => {
    const drawer = read("components/admin/EditBlockDrawer.tsx");
    assert.match(drawer, /const source: AdaptiveVariantContent = existingVariant\?\.content \?\? block\.defaultVariant;/);
    // The form fields read `source`, not the default directly.
    assert.doesNotMatch(drawer, /useState\(block\.defaultVariant/);
  });

  it("saves a variant without touching the default or the active switch", () => {
    const drawer = read("components/admin/EditBlockDrawer.tsx");
    assert.match(drawer, /isActive:\s+block\.isActive,\s+defaultVariant:\s+block\.defaultVariant,\s+adaptiveVariants: withVariantContent\(/);
  });

  it("labels the live preview with the variant being edited", () => {
    const drawer = read("components/admin/EditBlockDrawer.tsx");
    assert.doesNotMatch(drawer, /"default variant · tenant theme"/);
    assert.match(drawer, /`variant for \$\{existingVariant\?\.label \?\? variant\.label\}`/);
  });

  it("opens the editor on a variant from the grid", () => {
    const client = read("app/admin/tenants/[tenantId]/personalization/blocks/_components/TenantBlocksClient.tsx");
    assert.match(client, /onEdit=\{\(t\) => openEditor\(t\.block, t\.variant\)\}/);
    assert.match(client, /variant=\{editingVariant\}/);
  });

  it("edits a platform block as an unsaved tenant copy", () => {
    const grid = read("app/admin/tenants/[tenantId]/personalization/blocks/_components/PageAudienceMatrix.tsx");
    assert.match(grid, /map\.set\(b\.key, \{ \.\.\.b, id: "", tenantId \}\)/);
  });
});
