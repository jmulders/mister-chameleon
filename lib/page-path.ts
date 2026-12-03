/**
 * Where a CMS page lives, and whether a request for it came to that address.
 *
 * A page in the Statamic pages collection has a place in the page tree. A page
 * under "werken-bij" gets the address /werken-bij/<slug> (the collection route
 * is "{parent_uri}/{slug}"). The site route /[slug] fetches a page by its slug
 * alone, so without a check the same page would also answer at /<slug>, and
 * any top-level page at /werken-bij/<slug>. One page, one address: the nested
 * route only renders a page that really lives under its parent, and /[slug]
 * sends a nested page on to its own address.
 *
 * The path comes from the entry's `uri`: the address in its tree without a
 * site prefix (an English copy has url /en-gb/… but the same uri).
 *
 * Pure: no I/O.
 */

/** "/werken-bij/" → "/werken-bij"; anything that is not a root-relative path → null. */
export function normalisePagePath(path: unknown): string | null {
  if (typeof path !== "string") return null;
  const trimmed = path.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  const clean = trimmed.replace(/\/+$/, "");
  return clean === "" ? "/" : clean;
}

/**
 * For /[slug]: the address to send the visitor to when the page lives
 * somewhere else in the tree, or null to render it here. A page without a
 * known path renders as it always did.
 */
export function slugPageRedirect(slug: string, pagePath: string | undefined): string | null {
  const path = normalisePagePath(pagePath);
  if (path === null || path === "/") return null;
  return path === `/${slug}` ? null : path;
}

/**
 * For /[parent]/[sub]: whether the page with slug `sub` may be rendered here.
 * Only when its path is exactly that address. In development the file reader
 * knows no paths (the tree is a separate file), so a page without a path is
 * allowed there and nowhere else.
 */
export function nestedPageAllowed(
  parent:   string,
  sub:      string,
  pagePath: string | undefined,
  isDev:    boolean,
): boolean {
  const path = normalisePagePath(pagePath);
  if (path === null) return isDev;
  return path === `/${parent}/${sub}`;
}
