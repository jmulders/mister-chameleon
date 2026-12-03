/**
 * Which section tab of the triband header is active, and what that means for
 * the header. A tab can bring its own main menu (navHandle) and its own
 * header button (cta): inside /werken-bij the button is "Solliciteer" instead
 * of the site's default.
 *
 * Pure: no I/O. Shared by TriBandNav (menu, phone menu) and UtilityBar (button).
 */
import type { HeaderCtaData, SectionTabData } from "@/cms/types";

/** The tab whose href the pathname falls under; the most specific one wins. */
export function findActiveTab(
  tabs:     readonly SectionTabData[],
  pathname: string,
): SectionTabData | undefined {
  const sorted = [...tabs].sort((a, b) => b.href.length - a.href.length);
  return sorted.find((tab) => {
    if (tab.href === "/") return pathname === "/";
    return pathname === tab.href || pathname.startsWith(`${tab.href.replace(/\/+$/, "")}/`);
  });
}

/** The header button for this pathname: the active tab's own, else the default. */
export function sectionHeaderCta(
  tabs:     readonly SectionTabData[] | null | undefined,
  pathname: string,
  fallback: HeaderCtaData | null,
): HeaderCtaData | null {
  if (!tabs?.length) return fallback;
  return findActiveTab(tabs, pathname)?.cta ?? fallback;
}
