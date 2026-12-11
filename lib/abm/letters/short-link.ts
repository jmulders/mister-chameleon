/**
 * ABM letters — a short, typeable link per lead for the letter ("of ga naar
 * acme.nl/steets"). Without one the letter would print /go/<identifier>, which
 * nobody types over. The short link is the lead's vanity path: the [slug]
 * route forwards it to /go/<identifier> when no page has that address.
 *
 * Made from the company name, else the person's name. Never one of the app's
 * own top-level routes (those would win over the vanity path), never one that
 * another lead of the tenant already has: then a number is added.
 */

import type { AbmLeadProfile } from "../abm-store";

/** Top-level addresses the app or a tenant site already uses. */
export const RESERVED_SLUGS = new Set([
  "admin", "api", "assets", "brand", "dashboard", "demo", "go", "preview", "print-order", "robots.txt", "sitemap.xml",
  "share-image", "tenant-block-preview", "block-coverage", "blog", "book-demo", "careers", "cart", "cases",
  "checkout", "companies", "contact", "cookies", "de", "demo-controls", "engine-debug", "events", "jobs",
  "mc-preview", "news", "order", "prijzen", "pricing", "search", "team", "vacancies", "vacatures",
  "about", "over", "over-ons", "home", "login", "privacy", "voorwaarden", "terms", "nieuws", "werken-bij",
]);

const MAX = 40;

/** "Steets B.V." → "steets", "Café de Kroon BV" → "cafe-de-kroon". Empty when nothing usable is left. */
export function slugForLead(profile: AbmLeadProfile): string {
  const source = (profile.company || profile.name || profile.firstName || "").trim();
  return source
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    // Legal forms say nothing on a letter: "Steets BV" → "steets".
    .replace(/\b(b\.?\s?v\.?|n\.?\s?v\.?|v\.?\s?o\.?\s?f\.?|holding|groep|group|gmbh|ltd|inc)\b\.?/g, " ")
    .replace(/&/g, " en ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX)
    .replace(/-+$/g, "");
}

/**
 * The first free short link for a lead: "/steets", else "/steets-2", "/steets-3", ...
 * `taken` holds the vanity paths already in use (with leading slash). Null when
 * the lead has no name to make one from.
 */
export function pickShortLink(profile: AbmLeadProfile, taken: ReadonlySet<string>): string | null {
  const base = slugForLead(profile);
  if (!base || base.length < 2) return null;
  for (let n = 1; n < 1000; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (RESERVED_SLUGS.has(slug)) continue;
    if (!taken.has(`/${slug}`)) return `/${slug}`;
  }
  return null;
}
