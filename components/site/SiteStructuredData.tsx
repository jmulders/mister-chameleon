/**
 * The business behind the site, as structured data on every page (schema.org
 * LocalBusiness or the type the site settings name). Filled from the site
 * settings: address, phone, e-mail, opening hours, logo and public profiles.
 */
import { JsonLd } from "@/components/site/JsonLd";
import { getSiteFacts } from "@/lib/seo/site-facts";
import { businessJsonLd } from "@/lib/seo/structured-data";

export async function SiteStructuredData() {
  const { origin, business } = await getSiteFacts().catch(() => ({ origin: null, business: null }));
  if (!origin || !business?.siteName) return null;
  return <JsonLd json={businessJsonLd(business, origin)} />;
}
