/** Breadcrumb hrefs for the admin top bar (components/admin/AdminShell.tsx). */

/**
 * Tenant sections that have no page of their own: their crumb points at the
 * first sub-tab instead of a 404 (/admin/tenants/x/personalization did not exist).
 */
const TENANT_SECTION_LANDING: Record<string, string> = {
  personalization: "blocks",
  audience:        "interests",
};

/**
 * Path segments with no page and no single landing page: /admin/platform only
 * groups URLs whose pages sit in four different menu groups. Their crumb is
 * plain text (it linked to a 404).
 */
const NO_PAGE = new Set<string>(["/admin/platform"]);

/** True when the crumb for parts[0..i] has no page to link to. */
export function crumbHasNoPage(parts: string[], i: number): boolean {
  return NO_PAGE.has("/" + parts.slice(0, i + 1).join("/"));
}

/** The href of the crumb for parts[0..i], with indexless sections redirected. */
export function crumbHref(parts: string[], i: number): string {
  const href = "/" + parts.slice(0, i + 1).join("/");
  const landing = TENANT_SECTION_LANDING[parts[i] ?? ""];
  const isTenantSection = i === 3 && parts[0] === "admin" && parts[1] === "tenants";
  return landing && isTenantSection ? `${href}/${landing}` : href;
}
