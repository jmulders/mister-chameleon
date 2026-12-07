/**
 * A nav item whose children have only a title gets the compact dropdown list,
 * not feature columns built for a description and an image (frissel's
 * Diensten menu showed four nearly empty boxes).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prefersSimpleDropdown } from "@/components/layout/nav/dropdown-style";

const titlesOnly = { children: [{}, { description: "" }, { imageUrl: "  " }] };

describe("prefersSimpleDropdown", () => {
  it("takes the compact list for children with only a title", () => {
    assert.equal(prefersSimpleDropdown(titlesOnly), true);
  });

  it("keeps the columns once a child has a description or an image", () => {
    assert.equal(prefersSimpleDropdown({ children: [{ description: "Nieuwe koelinstallaties" }] }), false);
    assert.equal(prefersSimpleDropdown({ children: [{ imageUrl: "/assets/installatie.jpg" }] }), false);
  });

  it("ignores content the item hides", () => {
    assert.equal(prefersSimpleDropdown({ megaShowDescription: false, children: [{ description: "x" }] }), true);
    assert.equal(prefersSimpleDropdown({ megaShowImage: false, children: [{ imageUrl: "/a.jpg" }] }), true);
  });

  it("keeps the mega panel for column menus and a CTA", () => {
    assert.equal(prefersSimpleDropdown({ ...titlesOnly, megaMenu: { columns: [{}] } }), false);
    assert.equal(prefersSimpleDropdown({ ...titlesOnly, megaCta: { label: "Bel ons" } }), false);
  });

  it("honours \"simple\" from the CMS", () => {
    assert.equal(prefersSimpleDropdown({ children: [{ description: "x" }], dropdownStyle: "simple" }), true);
  });

  it("treats \"mega\" as the blueprint default, not a choice", () => {
    // Every Statamic nav item arrives as "mega" (the field's default), so it
    // must not keep empty columns: frissel's Diensten menu did.
    assert.equal(prefersSimpleDropdown({ ...titlesOnly, dropdownStyle: "mega" }), true);
    assert.equal(prefersSimpleDropdown({ children: [{ description: "x" }], dropdownStyle: "mega" }), false);
  });
});

describe("NavMegaRich", () => {
  const src = readFileSync("components/layout/nav/NavMegaRich.tsx", "utf8");

  it("picks the panel through the helper", () => {
    assert.match(src, /\{prefersSimpleDropdown\(item\) \? \(/);
  });

  it("draws the column link in the panel's own text colour", () => {
    const at = src.indexOf("Ontdekken ›");
    const before = src.slice(Math.max(0, at - 500), at);
    assert.match(before, /text-\[var\(--nav-dropdown-text,var\(--text\)\)\]/);
    assert.doesNotMatch(before, /"text-\[var\(--text-brand\)\]"/);
  });

  it("draws child descriptions in the panel's own text colour", () => {
    assert.match(src, /const CHILD_DESC = "opacity-75 text-\[var\(--nav-dropdown-text,var\(--text\)\)\]";/);
    assert.equal((src.match(/line-clamp-3", CHILD_DESC\)/g) ?? []).length, 1);
    assert.equal((src.match(/leading-snug", CHILD_DESC\)/g) ?? []).length, 1);
  });
});
