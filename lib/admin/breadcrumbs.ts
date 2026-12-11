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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What an id segment is called, by the list it sits under. */
const ID_LABEL: Record<string, string> = {
  partners: "Partner",
  users:    "User",
  letters:  "Campaign",
};

/**
 * The label of the crumb for parts[i]. A record id (a UUID such as
 * /admin/platform/partners/555afff6-…) reads as "Partner" instead of the id;
 * any other segment is humanized ("ip-cache" → "Ip Cache").
 */
export function crumbLabel(parts: string[], i: number): string {
  const seg = parts[i] ?? "";
  if (UUID.test(seg)) return ID_LABEL[parts[i - 1] ?? ""] ?? "Details";
  return seg.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
