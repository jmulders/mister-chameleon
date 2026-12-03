/**
 * A CMS page under another page in the tree: /<parent>/<slug>, e.g.
 * /werken-bij/missie-en-waarden. Renders only a page that lives at exactly
 * this address (lib/page-path.ts); anything else is a 404.
 */
import type { Metadata } from "next";
import { cmsPageMetadata, renderCmsPage } from "../cms-page";

export const dynamic = "force-dynamic";

type PageProps = {
  params:       Promise<{ slug: string; sub: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug, sub } = await params;
  return cmsPageMetadata(sub, await searchParams, slug);
}

export default async function NestedCmsPage({ params, searchParams }: PageProps) {
  const { slug, sub } = await params;
  return renderCmsPage(sub, await searchParams, slug);
}
