/**
 * A vacancy under a page: /<section>/<page>/<slug>, e.g.
 * /werken-bij/vacatures/marketingstrateeg. The tenant's CMS decides where its
 * vacancies live (lib/page-path.ts vacancyPath). Only a vacancy that lives at
 * exactly this address renders here; anything else is a 404.
 */
import type { Metadata } from "next";
import { renderVacancy, vacancyMetadata } from "../../../vacancies/vacancy-page";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string; sub: string; item: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, sub, item } = await params;
  return vacancyMetadata(item, `/${slug}/${sub}/${item}`);
}

export default async function NestedVacancyPage({ params }: PageProps) {
  const { slug, sub, item } = await params;
  return renderVacancy(item, `/${slug}/${sub}/${item}`, false);
}
