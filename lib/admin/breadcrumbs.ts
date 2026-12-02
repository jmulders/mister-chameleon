/** Breadcrumb hrefs for the admin top bar (components/admin/AdminShell.tsx). */

/**
 * Tenant sections that have no page of their own: their crumb points at the
 * first sub-tab instead of a 404 (/admin/tenants/x/personalization did not exist).
 */
const TENANT_SECTION_LANDING: Record<string, string> = {
  personalization: "blocks",
  audience:        "interests",
};

/** The href of the crumb for parts[0..i], with indexless sections redirected. */
export function crumbHref(parts: string[], i: number): string {
  const href = "/" + parts.slice(0, i + 1).join("/");
  const landing = TENANT_SECTION_LANDING[parts[i] ?? ""];
  const isTenantSection = i === 3 && parts[0] === "admin" && parts[1] === "tenants";
  return landing && isTenantSection ? `${href}/${landing}` : href;
}
