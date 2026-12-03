/**
 * Dynamic CMS page route: /<slug>. The page itself is in ./cms-page.tsx, shared
 * with /<parent>/<slug> (./[sub]/page.tsx).
 */
import type { Metadata } from "next";
import { cmsPageMetadata, renderCmsPage } from "./cms-page";

export const dynamic = "force-dynamic";

type PageProps = {
  params:       Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return cmsPageMetadata(slug, await searchParams);
}

export default async function CmsPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  return renderCmsPage(slug, await searchParams);
}
