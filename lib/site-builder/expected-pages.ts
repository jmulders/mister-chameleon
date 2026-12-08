/**
 * Which pages Initialize site should have put in the CMS, and which are not
 * there.
 *
 * The guided setup marked step 4 done as soon as Initialize site had run, also
 * when not one page was written (owner, 6 Dec 2026, frissel: the CMS refused
 * every write, step 4 said Done). This works out the page slugs from the
 * templates the tenant chose, the same way StatamicProvider.provisionSite does:
 * collection detail templates are not pages, and the homepage is slug "home".
 *
 * Pure: no I/O.
 */

import { getPreset, templateKeysToPageEntries } from "@/page-config";

export function expectedPageSlugs(templates: readonly string[], siteType: string): string[] {
  const slugs: string[] = [];
  for (const page of templateKeysToPageEntries(templates, siteType)) {
    const preset = getPreset(page.presetKey);
    const isDetail =
      page.presetKey.startsWith("detail_") ||
      preset?.templateKey === "detail-page" ||
      preset?.templateKey === "article-page";
    if (isDetail) continue;
    const slug = page.slug === "" ? "home" : page.slug;
    if (!slugs.includes(slug)) slugs.push(slug);
  }
  return slugs;
}

/** Statamic slugs for sitemap paths: the last segment, "/" becomes "home". */
export function sitemapSlugs(paths: readonly string[]): string[] {
  const out: string[] = [];
  for (const p of paths) {
    const seg = p.split("/").filter(Boolean).pop() ?? "";
    const slug = seg === "" ? "home" : seg;
    if (!out.includes(slug)) out.push(slug);
  }
  return out;
}

export function missingPageSlugs(expected: readonly string[], present: readonly string[]): string[] {
  const have = new Set(present.map((s) => s.toLowerCase()));
  return expected.filter((s) => !have.has(s.toLowerCase()));
}
