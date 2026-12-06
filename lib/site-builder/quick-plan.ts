/**
 * The quick Initialize site choice (QuickSiteInit): what each kind of site
 * sets up. Pages and modules follow the wizard's own pre-selection for the
 * site type, so the quick route and the wizard agree. Pure, for the tests.
 */

import { getAllSitePresets, getDefaultSelectedTemplates } from "@/page-config";
import type { FunctionalityModuleKey, SiteType } from "@/page-config";
import type { TemplateCatalogKey } from "@/tenant";

export type QuickKind = "company" | "careers" | "blank";

interface KindSpec {
  label:       string;
  description: string;
  siteType:    SiteType;
  blueprint?:  string;
  modules:     FunctionalityModuleKey[];
}

/** What each kind of site sets up. Blueprints are the wizard's starters for it. */
export const QUICK_KINDS: Record<QuickKind, KindSpec> = {
  company: {
    label:       "Company site",
    description: "Services, cases and contact, built to bring in requests: call, quote, appointment.",
    siteType:    "corporate",
    blueprint:   "clean_corporate_saas",
    modules:     ["contact_forms", "appointment_booking", "google_maps", "lead_capture"],
  },
  careers: {
    label:       "Careers site",
    description: "Vacancies, culture and applying, for recruiting staff.",
    siteType:    "recruitment",
    blueprint:   "careers_platform",
    modules:     ["vacancy_apply", "contact_forms", "appointment_booking", "google_maps"],
  },
  blank: {
    label:       "Start blank",
    description: "Only the basic pages. Everything else you add yourself.",
    siteType:    "corporate",
    modules:     ["contact_forms"],
  },
};

function recommendedPages(siteType: SiteType): TemplateCatalogKey[] {
  const preset = getAllSitePresets().find((p) => p.type === siteType);
  if (preset?.recommendedTemplates && preset.recommendedTemplates.length > 0) {
    return [...preset.recommendedTemplates] as TemplateCatalogKey[];
  }
  return getDefaultSelectedTemplates(siteType);
}

/** The pages and modules a quick choice sets up. Pure, for the tests. */
export function quickPlan(kind: QuickKind, withCareers: boolean): {
  siteType: SiteType;
  blueprint?: string;
  pages:    TemplateCatalogKey[];
  modules:  FunctionalityModuleKey[];
} {
  const spec = QUICK_KINDS[kind];
  const pages = kind === "blank"
    ? getDefaultSelectedTemplates(spec.siteType).filter((k) => k === "home" || k === "about" || k === "contact")
    : recommendedPages(spec.siteType)
        // A company site has no events calendar; the wizard can still add one.
        .filter((k) => kind !== "company" || !k.startsWith("event-"));
  const modules = [...spec.modules];
  if (kind === "company" && withCareers) {
    for (const p of recommendedPages("recruitment")) if (!pages.includes(p)) pages.push(p);
    if (!modules.includes("vacancy_apply")) modules.push("vacancy_apply");
  }
  return { siteType: spec.siteType, ...(spec.blueprint ? { blueprint: spec.blueprint } : {}), pages, modules };
}

