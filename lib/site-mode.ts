/**
 * How a tenant works with the platform ("werkwijze"), chosen on Setup.
 *
 *   hosted        The platform builds and hosts the site; a CMS (Statamic,
 *                 Sanity, Storyblok) is the content source. Setup is the
 *                 rollout route; Design and Content work on the whole site.
 *   embed         The tenant keeps its own site and only adds adaptive blocks
 *                 through the snippet or a CMS add-on. No rollout, no page
 *                 management, no header/footer layout.
 *   platform-cms  The platform's own CMS holds the pages; Pages is the main
 *                 content screen.
 *
 * The admin navigation and Setup follow this choice, so a tenant does not see
 * screens that do nothing for it (Pages on a Statamic site, rollout steps on
 * an existing site that only wants blocks).
 *
 * Pure: no server imports.
 */

import type { TenantSettings } from "@/tenant/types";

export const SITE_MODES = ["hosted", "embed", "platform-cms"] as const;
export type SiteMode = (typeof SITE_MODES)[number];

export function isSiteMode(value: unknown): value is SiteMode {
  return typeof value === "string" && (SITE_MODES as readonly string[]).includes(value);
}

/**
 * The tenant's mode: the stored choice, or what its setup implies when none
 * was made (the platform CMS means platform-cms, anything else was built as a
 * hosted site, which is how every tenant worked before the choice existed).
 */
export function resolveSiteMode(tenant: Pick<TenantSettings, "siteMode" | "cms"> | null | undefined): SiteMode {
  if (isSiteMode(tenant?.siteMode)) return tenant!.siteMode!;
  return tenant?.cms?.provider === "platform" ? "platform-cms" : "hosted";
}

export const SITE_MODE_TEXT: Record<SiteMode, { title: string; body: string }> = {
  "hosted": {
    title: "The platform builds and hosts the site",
    body:  "Pages and menus live in a CMS (for example Statamic); the platform shows the site and personalises it.",
  },
  "embed": {
    title: "Own site, adaptive blocks only",
    body:  "The customer keeps their existing site and adds adaptive blocks with the snippet or a CMS add-on.",
  },
  "platform-cms": {
    title: "The platform's own CMS",
    body:  "Pages are managed here in the admin, on the platform's built-in CMS.",
  },
};

/**
 * Navigation items that do nothing in a mode, as "group/label". Each route
 * still works by URL; the nav just stops offering it.
 */
export function hiddenNavItems(mode: SiteMode): ReadonlySet<string> {
  switch (mode) {
    case "embed":
      // No platform pages, no site chrome, no site-wide theme switch: the
      // customer's own site provides all of that. Blocks keep Block styles.
      return new Set(["content/Pages", "content/Blueprints", "content/Status", "design/Layout", "design/Theme switching", "personalization/Variants"]);
    case "hosted":
      // Pages come from the external CMS; Pages, Status and Variants are the
      // platform CMS's own screens.
      return new Set(["content/Pages", "content/Status", "personalization/Variants"]);
    case "platform-cms":
      return new Set();
  }
}
