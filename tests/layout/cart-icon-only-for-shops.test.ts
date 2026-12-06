/**
 * The header shows a cart only for a tenant that sells, or once the cart holds
 * something. Before, every tenant's header carried a cart (Frissel demo).
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import { tenantHasShop, CART_MODULE_KEY } from "@/lib/cart/tenant-has-shop";
import { FUNCTIONALITY_MODULES }          from "@/page-config/functionality-modules";

const strip  = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const button = strip(readFileSync("components/layout/CartIconButton.tsx", "utf8"));
const header = strip(readFileSync("components/layout/Header.tsx", "utf8"));

describe("cart icon only for shops", () => {
  it("a shop site type or the cart module makes a shop", () => {
    assert.equal(tenantHasShop({ siteType: "shop" }), true);
    assert.equal(tenantHasShop({ selectedModules: ["contact_forms", CART_MODULE_KEY] }), true);
  });

  it("anything else does not", () => {
    assert.equal(tenantHasShop({ siteType: "corporate", selectedModules: ["contact_forms", "vacancy_apply"] }), false);
    assert.equal(tenantHasShop({}), false);
    assert.equal(tenantHasShop(null), false);
  });

  it("the module key is the real one", () => {
    assert.ok(FUNCTIONALITY_MODULES.some((m) => m.key === CART_MODULE_KEY));
  });

  it("the button hides an empty cart unless told to always show", () => {
    assert.match(button, /if \(!alwaysShow && count === 0\) return null;/);
  });

  it("every cart in the header follows the tenant", () => {
    assert.doesNotMatch(header, /<CartIconButton \/>/);
    assert.equal((header.match(/<CartIconButton alwaysShow=\{showCart\} \/>/g) ?? []).length, 3);
    assert.match(header, /const showCart = tenantHasShop\(tenantSettings\);/);
  });
});
