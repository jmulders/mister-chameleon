/**
 * lib/seo/site-facts.ts
 *
 * What structured data needs to know about the site on this request: its
 * address, its name and its logo. Read once per request.
 */

import { cache } from "react";
import { headers } from "next/headers";
import { getActiveTenant, getTenantForRender } from "@/tenant/server";
import { getTenantSiteSettings } from "@/cms/providers/tenant-site-settings";
import { getSiteLanguage } from "@/lib/site-texts/server";
import { requestOrigin } from "@/lib/seo/site-identity";
import type { BusinessFacts } from "@/lib/seo/structured-data";

export interface SiteFacts {
  /** Null when the request carries no usable host. Structured data needs absolute addresses, so nothing is written then. */
  origin:   string | null;
  siteName: string;
  /** The logo as the header shows it, or null. May be root-relative. */
  logoUrl:  string | null;
  /** The business as the site settings describe it, for the structured data on every page. */
  business: BusinessFacts;
  /** The site's own favicon from the site settings, or null: the platform's icons then. */
  faviconUrl: string | null;
}

export const getSiteFacts = cache(async (): Promise<SiteFacts> => {
  const [tenant, origin] = await Promise.all([getActiveTenant(), headers().then(requestOrigin)]);
  const siteName = tenant.name || tenant.theme.meta.name;
  // The site settings are nice to have. A CMS that does not answer must not cost the page.
  const settings = await getTenantForRender(tenant.tenantId).catch(() => null);
  const site = await getTenantSiteSettings(tenant.tenantId, settings, await getSiteLanguage()).catch(() => null);
  const logoUrl = settings?.branding?.logo?.url ?? site?.logo?.url ?? null;
  const business: BusinessFacts = {
    siteName,
    logoUrl,
    businessType: site?.businessType ?? null,
    telephone:    site?.contactPhone ?? null,
    email:        site?.contactEmail ?? null,
    address:      site?.address ?? null,
    openingHours: site?.openingHours ?? null,
    socials:      (site?.socialLinks ?? []).filter((l) => (l as { enabled?: boolean }).enabled !== false).map((l) => l.url),
  };
  return { origin, siteName, logoUrl, business, faviconUrl: site?.faviconUrl ?? null };
});
