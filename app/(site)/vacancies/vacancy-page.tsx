/**
 * A vacancy detail page, for both addresses a vacancy can have.
 *
 *   /vacancies/<slug>                  the platform's own route
 *   /<section>/<page>/<slug>           when the tenant's CMS puts vacancies
 *                                      under a page, e.g. /werken-bij/vacatures/<slug>
 *
 * Which one is the vacancy's address comes from the CMS (PageData.path, made
 * by lib/page-path.ts vacancyPath). One vacancy, one address: /vacancies/<slug>
 * sends a vacancy that lives elsewhere on with a 308, and the deeper route only
 * renders a vacancy that lives at exactly its address.
 */

import { cache }       from "react";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { createCMSProvider }        from "@/cms";
import { mapPageDataToPageConfig }  from "@/cms/mappers/page-config-mapper";
import { TemplateRenderer }         from "@/components/platform/TemplateRenderer";
import { pageNeedsTitleHeading }   from "@/lib/page-title";
import { PageTitleHeader }         from "@/components/site/PageTitleHeader";
import { getSiteLocale } from "@/lib/site-texts/server";
import { PAGE_TEXTS } from "@/lib/site-texts/pages";
import { getActiveTenant, getTenantForRender } from "@/tenant/server";
import { ownCanonical, ownOpenGraph } from "@/lib/seo/page-metadata";
import { getSiteFacts } from "@/lib/seo/site-facts";
import { jobPostingJsonLd } from "@/lib/seo/structured-data";
import { JsonLd } from "@/components/site/JsonLd";

const getVacancy = cache(async (slug: string, tenantId: string | null) => {
  const tenant = await getTenantForRender(tenantId ?? "");
  return createCMSProvider(tenant?.cms, tenantId).getPageBySlug(`vacancies/${slug}`);
});

/**
 * `at` is the address of the request. A vacancy is shown only at its own
 * address; a page without a known address belongs to /vacancies/<slug>.
 */
function livesAt(path: string | undefined, slug: string, at: string): boolean {
  return (path ?? `/vacancies/${slug}`) === at;
}

export async function vacancyMetadata(slug: string, at: string): Promise<Metadata> {
  const { tenantId } = await getActiveTenant();
  const page         = await getVacancy(slug, tenantId);

  if (!page || !livesAt(page.path, slug, at)) {
    return { title: PAGE_TEXTS[await getSiteLocale()].missing.vacancy };
  }

  return {
    title:       page.seoTitle ?? page.title,
    description: page.seoDescription,
    robots:      (page.robots?.noindex || page.robots?.nofollow)
                   ? { index: !page.robots.noindex, follow: !page.robots.nofollow }
                   : undefined,
    // Only what the editor filled in. Without it the page keeps the layout's:
    // its own address as canonical, and Open Graph from its title and description.
    ...ownCanonical(page),
    ...ownOpenGraph(page),
  };
}

/**
 * `redirectToOwn`: on /vacancies/<slug>, send a vacancy that lives elsewhere
 * to its own address. On the deeper route a mismatch is a 404 instead.
 */
export async function renderVacancy(slug: string, at: string, redirectToOwn: boolean) {
  const { tenantId } = await getActiveTenant();
  const page         = await getVacancy(slug, tenantId);

  if (!page) notFound();
  if (!livesAt(page.path, slug, at)) {
    if (redirectToOwn && page.path) permanentRedirect(page.path);
    notFound();
  }

  const pageConfig = mapPageDataToPageConfig(page);
  // JobPosting, so Google for Jobs can show the vacancy.
  const { origin, business } = await getSiteFacts();
  const jobJson = origin && page.job
    ? jobPostingJsonLd({
        title:           page.title,
        path:            page.path ?? at,
        descriptionHtml: page.job.descriptionHtml,
        datePosted:      page.publishedAt ?? null,
        validThrough:    page.job.closingDate ?? null,
        employmentType:  page.job.employmentType,
        location:        page.job.location,
        salaryMin:       page.job.salaryMin,
        salaryMax:       page.job.salaryMax,
        salaryPeriod:    page.job.salaryPeriod,
        business,
      }, origin)
    : null;

  return (
    <main>
      {jobJson && <JsonLd json={jobJson} />}
      {pageNeedsTitleHeading(pageConfig.contextSlots, pageConfig.contentBlocks) && page.title && (
        <PageTitleHeader title={page.title} />
      )}
      <TemplateRenderer pageConfig={pageConfig} />
    </main>
  );
}
