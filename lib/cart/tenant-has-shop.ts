/**
 * Whether a tenant sells through the site, so its header shows a cart.
 *
 * The cart icon used to show on every tenant's header. A climate-control firm
 * or a careers site then carried a shopping cart it has no use for (Frissel
 * demo, 6 Dec 2026). A tenant counts as a shop when its site type is "shop"
 * or it picked the "cart_checkout" module (page-config/functionality-modules.ts).
 *
 * The header also shows the cart once the visitor has something in it, so a
 * tenant that sells without either setting never hides a filled cart.
 */

import type { TenantSettings } from "@/tenant/types";

export const CART_MODULE_KEY = "cart_checkout";

export function tenantHasShop(
  tenant: Pick<TenantSettings, "siteType" | "selectedModules"> | null | undefined,
): boolean {
  if (!tenant) return false;
  return tenant.siteType === "shop" || (tenant.selectedModules ?? []).includes(CART_MODULE_KEY);
}
