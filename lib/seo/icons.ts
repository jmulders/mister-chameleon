/**
 * lib/seo/icons.ts
 *
 * Browser and search-result icons for the <head> (via generateMetadata, so they
 * are in the server-rendered HTML that Google reads).
 *
 * A tenant with its own favicon keeps it. The platform default is the Mister
 * Chameleon dot mark, in the sizes Google and the browsers ask for:
 *   /favicon.svg          scalable
 *   /favicon-96.png       96x96 (Google wants a multiple of 48, at least 48)
 *   /favicon-192.png      192x192 (Android, PWA)
 *   /favicon.ico          16/32/48
 *   /apple-touch-icon.png 180x180, white background (iOS fills transparency black)
 *
 * The files live in public/ on purpose: an app/icon.* or app/favicon.ico file is
 * linked by Next on every page, next to a tenant's own favicon, and a browser
 * may pick the platform's (Frissel demo, 8 Dec 2026).
 */

import type { Metadata } from "next";

export const DEFAULT_FAVICON_PATH = "/favicon.ico";

export function tenantIcons(faviconPath: string | undefined): Metadata["icons"] {
  if (faviconPath && faviconPath !== DEFAULT_FAVICON_PATH) return { icon: faviconPath };
  return {
    icon: [
      { url: "/favicon.svg",       type: "image/svg+xml" },
      { url: "/favicon-96.png",    sizes: "96x96",   type: "image/png" },
      { url: "/favicon-192.png",   sizes: "192x192", type: "image/png" },
      { url: DEFAULT_FAVICON_PATH, sizes: "48x48" },
    ],
    apple: { url: "/apple-touch-icon.png", sizes: "180x180" },
  };
}

/**
 * The icons of a site whose settings name a favicon of its own (the favicon
 * field in the CMS site settings). An SVG says so in its type, so browsers
 * that read SVG icons take it; an Apple device gets the same file, since a
 * tenant seldom has a separate touch icon. Null when there is none: the
 * root layout's icons then stay.
 */
export function siteFaviconIcons(faviconUrl: string | null | undefined): Metadata["icons"] | null {
  const url = faviconUrl?.trim();
  if (!url) return null;
  const type = /\.svg(\?|#|$)/i.test(url) ? "image/svg+xml" : /\.png(\?|#|$)/i.test(url) ? "image/png" : undefined;
  return { icon: [{ url, ...(type ? { type } : {}) }], apple: { url } };
}
