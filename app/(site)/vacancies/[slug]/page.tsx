/**
 * Vacancy detail page  —  app/vacancies/[slug]/page.tsx
 *
 * Renders a vacancy detail page by its slug. A vacancy that the CMS puts
 * under a page (/werken-bij/vacatures/<slug>) is sent on to that address;
 * see ../vacancy-page.tsx.
 *
 * ─── Data flow ────────────────────────────────────────────────────────────────
 *
 *   /vacancies/senior-consultant-london
 *     → getPageBySlug("vacancies/senior-consultant-london")
 *     → SanityCMSProvider fetches the page document at slug "vacancies/senior-consultant-london",
 *       returns vacancyMeta + articleBody + applyPanel sections
 *     → mapPageDataToPageConfig()  — infers "detail-page" template
 *     → <TemplateRenderer pageConfig={…} />
 *
 * ─── Tenant scoping ───────────────────────────────────────────────────────────
 *
 *   getActiveTenant() resolves the active tenant from the Host header so the
 *   GROQ query is scoped to this tenant's documents only.  Prevents cross-tenant
 *   page exposure in multi-tenant deployments sharing one Sanity dataset.
 *
 * ─── Note ─────────────────────────────────────────────────────────────────────
 *
 *   The legacy app/careers/[slug]/page.tsx route uses a "careers/" prefix and
 *   was built for the mock provider path.  This route uses the "vacancies/"
 *   prefix that matches the provisioned page slugs and listing block hrefs.
 */

import type { Metadata } from "next";
import { renderVacancy, vacancyMetadata } from "../vacancy-page";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return vacancyMetadata(slug, `/vacancies/${slug}`);
}

export default async function VacancyDetailPage({ params }: PageProps) {
  const { slug } = await params;
  return renderVacancy(slug, `/vacancies/${slug}`, true);
}
