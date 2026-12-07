/**
 * Which panel a nav item's dropdown gets.
 *
 * The feature-column panel is built for a title, a description and an image
 * per child. Children with only a title made it four nearly empty boxes in a
 * row (frissel, Dec 2026), so without any of that content, and without a
 * column menu or a CTA, the item gets the compact list instead.
 *
 * Only "simple" counts as a choice. The CMS nav blueprint defaults
 * `dropdown_style` to "mega", so every item arrives as "mega" whether anyone
 * picked it or not; a mega panel with nothing to show is never what was meant.
 */

interface DropdownChild {
  description?: string | null;
  imageUrl?:    string | null;
}

interface DropdownItem {
  dropdownStyle?:       "mega" | "simple" | null;
  megaMenu?:            { columns?: unknown[] | null } | null;
  megaCta?:             unknown;
  megaShowImage?:       boolean | null;
  megaShowDescription?: boolean | null;
  children?:            DropdownChild[] | null;
}

export function prefersSimpleDropdown(item: DropdownItem): boolean {
  if (item.dropdownStyle === "simple") return true;
  if (item.megaMenu?.columns?.length) return false;
  if (item.megaCta) return false;

  const children = item.children ?? [];
  const showImages       = item.megaShowImage       !== false;
  const showDescriptions = item.megaShowDescription !== false;
  const hasRichChild = children.some(
    (c) => (showDescriptions && Boolean(c.description?.trim())) || (showImages && Boolean(c.imageUrl?.trim())),
  );
  return !hasRichChild;
}
