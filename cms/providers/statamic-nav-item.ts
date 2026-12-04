import type { NavigationItemData } from "../types";
import type { StatamicNavTreeItem } from "./statamic-client";

/**
 * Map a Statamic nav tree item to NavigationItemData, keeping everything the
 * mega menu can show: the child page's excerpt and card images, the
 * show-image/description toggles, the dropdown style and the CTA card.
 *
 * Shared by the main navigation and the section-tab navigations (such as the
 * werken-bij menu), so a section menu renders the same rich dropdown as the
 * main menu instead of bare links.
 *
 * Assets are served at {cmsBaseUrl}/assets/{filename}. The file reader yields a
 * bare filename; the REST API yields an absolute permalink or a root-relative
 * "/assets/..." path. All three resolve to an absolute URL.
 */
export function mapStatamicNavItem(item: StatamicNavTreeItem, cmsBaseUrl: string): NavigationItemData {
  const base = cmsBaseUrl.replace(/\/$/, "");
  const assetUrl = (f: string): string =>
    /^https?:\/\//.test(f) ? f
      : f.startsWith("/") ? `${base}${f}`
      : `${base}/assets/${f}`;

  return {
    id:            item.id,
    label:         item.title,
    href:          item.url,
    openInNewTab:  false,
    headerVariant: item.header_variant ?? null,
    ...(item.excerpt        ? { description: item.excerpt }                    : {}),
    ...(item.imageFile      ? { imageUrl: assetUrl(item.imageFile) }           : {}),
    ...(item.imageFileHover ? { imageUrlHover: assetUrl(item.imageFileHover) } : {}),
    ...(item.showMegaImage !== undefined       ? { megaShowImage: item.showMegaImage }             : {}),
    ...(item.showMegaDescription !== undefined ? { megaShowDescription: item.showMegaDescription } : {}),
    ...(item.dropdownStyle ? { dropdownStyle: item.dropdownStyle } : {}),
    ...(item.megaCta
      ? { megaCta: {
          position: item.megaCta.position,
          heading:  item.megaCta.heading,
          href:     item.megaCta.url,
          ...(item.megaCta.text   ? { text: item.megaCta.text }      : {}),
          ...(item.megaCta.label  ? { ctaLabel: item.megaCta.label } : {}),
          ...(item.megaCta.newTab ? { openInNewTab: true }           : {}),
          ...(item.megaCta.imageFile ? { imageUrl: assetUrl(item.megaCta.imageFile) } : {}),
        } }
      : {}),
    ...(item.children && item.children.length > 0
      ? { children: item.children.map((c) => mapStatamicNavItem(c, cmsBaseUrl)) }
      : {}),
  };
}
