/**
 * Row values for the tenant overview's "At a glance" block (TenantStatusPanel).
 * Pure, no I/O, so the tests can check each row without rendering.
 */

import { getPackageDefinition } from "@/tenant";
import type { TenantSettings, PackageKey, ContentBlockKey, ThemeKey, ContextBlockKey } from "@/tenant";

// ── Types ─────────────────────────────────────────────────────────────────────

export type BadgeVariant = "default" | "primary" | "success" | "warning" | "error" | "outline";

/** Counts the overview page reads for the Personalization row. */
export interface TenantPersonalizationSummary {
  /** The tenant's own adaptive blocks (platform-wide blocks not counted). */
  blockCount:   number;
  /** Rules that are switched on. */
  activeRules:  number;
  totalRules:   number;
  /** The tenant's master switch; false means no rule runs. */
  rulesEnabled: boolean;
  /** False when the tenant has no stored rules config at all. */
  hasRulesConfig: boolean;
}

export interface Status {
  value:  string;
  sub?:   string;
  badge?: { text: string; variant: BadgeVariant };
}

// ── Display names ─────────────────────────────────────────────────────────────

export const PACKAGE_DISPLAY: Record<PackageKey, string> = {
  starter: "Starter",
  growth:  "Growth",
  pro:     "Pro",
};

export const CONTEXT_BLOCK_DISPLAY: Record<ContextBlockKey, string> = {
  hero:         "Hero",
  proof:        "Proof",
  cta:          "Call to action",
  feature:      "Feature",
  conversion:   "Conversion",
  notification: "Notification",
  highlight:    "Highlight",
};

const THEME_DISPLAY: Partial<Record<ThemeKey, string>> = {
  default: "Default",
  minimal: "Minimal",
  bold:    "Bold",
  custom:  "Custom",
};

/** "modern-green" → "Modern Green", with the few names that need more. */
export function themeLabel(key: ThemeKey | undefined): string {
  const k = key ?? "default";
  const known = THEME_DISPLAY[k];
  if (known) return known;
  return k
    .split("-")
    .map((w) => (w === "saas" ? "SaaS" : w === "ai" ? "AI" : w === "b2b" ? "B2B" : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

export const CONTENT_BLOCK_DISPLAY: Record<ContentBlockKey, string> = {
  textSection:        "Text section",
  richText:           "Rich text",
  image:              "Image",
  video:              "Video",
  slider:             "Slider",
  testimonialSection: "Testimonials",
  quote:              "Quote",
  logoStrip:          "Logo strip",
  stats:              "Stats",
  featureGrid:        "Feature grid",
  faqSection:         "FAQ",
  about:              "About",
  newsList:           "News list",
  caseHighlight:      "Case highlight",
  listing:            "Listing",
  articleBody:        "Article body",
  articleMeta:        "Article meta",
  relatedContent:     "Related content",
  vacancyMeta:        "Vacancy details",
  applyPanel:         "Apply panel",
  filterBar:          "Filter bar",
  searchResults:      "Search results",
  search:             "Search",
  ctaSection:         "Call to action",
  formSection:        "Form",
  processSteps:       "Process steps",
  recruiterPanel:     "Recruiter panel",
  pricingSection:     "Pricing",
  contentSection:     "Content section",
  teamSection:        "Team",
  timeline:           "Timeline",
  quickLinks:         "Quick links",
  textMedia:          "Text + media",
  contactSection:     "Contact",
  floatingContact:    "Floating contact button",
  productOverview:    "Product overview",
  productDetail:      "Product detail",
  cartSummary:        "Cart summary",
  checkoutBlock:      "Checkout",
  mapBlock:           "Map",
};

/** Rendered by the search page itself; an editor never picks it. */
export const INTERNAL_BLOCK: ContentBlockKey = "searchResults";
export const SELECTABLE_BLOCK_COUNT = Object.keys(CONTENT_BLOCK_DISPLAY).filter((k) => k !== INTERNAL_BLOCK).length;

export function limitDisplay(n: number, zeroLabel = "Not included"): string {
  if (n === Infinity) return "Unlimited";
  if (n === 0)        return zeroLabel;
  return `Up to ${n}`;
}

function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

// ── Row values (pure, exported for tests) ─────────────────────────────────────

/**
 * Where this tenant's content comes from. Each provider keeps its own
 * connection field: Statamic a base URL, Sanity and Storyblok a project id.
 * Without one the tenant reads the platform's shared instance, which is a
 * valid setup, not a missing one.
 */
export function describeCms(tenant: TenantSettings): Status {
  const cms = tenant.cms;
  switch (cms?.provider ?? "mock") {
    case "mock":
      return { value: "Mock (local dev)", badge: { text: "Dev only", variant: "warning" } };
    case "platform":
      return { value: "Managed in the platform", badge: { text: "Active", variant: "success" } };
    case "statamic":
      return cms?.statamicBaseUrl?.trim()
        ? { value: "Statamic", sub: hostOf(cms.statamicBaseUrl), badge: { text: "Own instance", variant: "success" } }
        : { value: "Statamic", badge: { text: "Shared platform CMS", variant: "outline" } };
    case "sanity":
    case "storyblok": {
      const name = cms!.provider === "sanity" ? "Sanity" : "Storyblok";
      return cms?.projectId?.trim()
        ? { value: name, sub: cms.projectId, badge: { text: "Own project", variant: "success" } }
        : { value: name, badge: { text: "Shared platform CMS", variant: "outline" } };
    }
    default:
      return { value: String(cms?.provider) };
  }
}

/** Adaptive slots in use out of what the package allows. */
export function describeAdaptiveSlots(tenant: TenantSettings): Status {
  const pkg     = getPackageDefinition(tenant.packageKey);
  const allowed = new Set<ContextBlockKey>(pkg.allowedBlocks.context);
  const active  = (tenant.blocks?.context ?? []).filter((k) => allowed.has(k));
  return {
    value: `${active.length} of ${allowed.size}`,
    sub:   active.length ? active.map((k) => CONTEXT_BLOCK_DISPLAY[k] ?? k).join(", ") : "none",
  };
}

export function describePersonalization(p: TenantPersonalizationSummary | undefined): Status {
  if (!p) return { value: "Unknown" };
  const blocks = `${p.blockCount} ${p.blockCount === 1 ? "block" : "blocks"}`;
  // No stored config: the decision layer runs the platform's built-in rules.
  if (!p.hasRulesConfig) {
    return { value: `${blocks}, no own rules`, badge: { text: "Platform rules", variant: "outline" } };
  }
  const rules = p.activeRules === p.totalRules
    ? `${p.totalRules} ${p.totalRules === 1 ? "rule" : "rules"}`
    : `${p.activeRules} of ${p.totalRules} rules on`;
  return {
    value: `${blocks}, ${rules}`,
    badge: p.rulesEnabled
      ? { text: "Rules on", variant: "success" }
      : { text: "Rules off", variant: "warning" },
  };
}

/**
 * AI in one row. Two settings decide it: the feature switch and the mode
 * (shadow or live, each with its own provider). They used to be two rows,
 * "AI mode" and "AI feature", which read as the same thing twice.
 */
export function describeAi(tenant: TenantSettings): Status {
  const pkg = getPackageDefinition(tenant.packageKey);
  if (!pkg.allowedFeatures.ai) return { value: "Not in this package" };
  const ai   = tenant.ai;
  const mode = ai?.mode ?? "disabled";
  if (!tenant.features?.ai || mode === "disabled") return { value: "Off" };
  const provider = mode === "live" ? ai?.liveProvider : ai?.shadowProvider;
  const label    = mode === "live" ? "Live" : "Shadow (logged, not shown)";
  return provider?.name
    ? { value: label, badge: { text: [provider.name, provider.model].filter(Boolean).join(" / "), variant: "success" } }
    : { value: label, badge: { text: "No provider set", variant: "warning" } };
}

export function describeFeature(allowed: boolean, on: boolean | undefined): Status {
  if (!allowed) return { value: "Not in this package" };
  return on ? { value: "On", badge: { text: "Active", variant: "success" } } : { value: "Off" };
}
