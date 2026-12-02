/**
 * Which manual section the "?" on a tenant admin page opens.
 *
 * The admin path after /admin/tenants/<id> picks the section; on the Design
 * page the ?tab= picks the sub-section. The ids are anchors in
 * docs/handleiding.md (see lib/help/manual.ts).
 *
 * Pure: no I/O.
 */

/** The first section of the manual: what the workspace is and how it is laid out. */
export const HELP_START = "begin";

/** Longest prefix first. `exact` matches only that path. */
const ROUTES: { path: string; id: string; exact?: boolean }[] = [
  { path: "",                                   id: "overview", exact: true },

  { path: "/theme-switching",                   id: "theme-switching" },

  { path: "/content/pages",                     id: "content-pages" },
  { path: "/content/blueprints",                id: "content-blueprints" },
  { path: "/content/forms",                     id: "content-forms" },
  { path: "/content/email",                     id: "content-email" },
  { path: "/content/assets",                    id: "content-assets" },
  { path: "/content/status",                    id: "content-status" },
  { path: "/content",                           id: "content-cms" },

  { path: "/personalization/blocks",            id: "blocks" },
  { path: "/personalization/variants",          id: "variants" },
  { path: "/personalization/performance",       id: "performance" },
  { path: "/personalization/experiments",       id: "experiments" },
  { path: "/personalization/ai-logs",           id: "ai" },
  { path: "/personalization/ai-policy",         id: "ai" },
  { path: "/personalization/ai",                id: "ai" },
  { path: "/personalization/field-fill",        id: "ai" },
  { path: "/personalization/context-variables", id: "ai" },

  { path: "/rules/attributes",                  id: "rules-attributes" },
  { path: "/rules/variables",                   id: "rules-variables" },
  { path: "/rules/firings",                     id: "rules-firings" },
  { path: "/rules",                             id: "rules" },

  { path: "/audience/interests",                id: "interests" },
  { path: "/audience/segments",                 id: "segments" },
  { path: "/audience/accounts",                 id: "accounts" },
  { path: "/audience/leads/suppression",        id: "suppression" },
  { path: "/audience/leads",                    id: "leads" },
  { path: "/audience/retargeting",              id: "retargeting" },
  { path: "/audience/journey",                  id: "journey" },
  { path: "/audience/scoring",                  id: "scoring" },

  { path: "/integrations/pipeline",             id: "pipeline" },
  { path: "/integrations/calendar",             id: "calendar" },
  { path: "/integrations/webhooks",             id: "webhooks" },
  { path: "/integrations",                      id: "integrations" },
  { path: "/snippet",                           id: "snippet" },
  { path: "/search",                            id: "search" },
  { path: "/storage",                           id: "storage" },
  { path: "/debug",                             id: "debug" },

  { path: "/setup",                             id: "setup" },
  { path: "/settings",                          id: "settings" },
  { path: "/billing",                           id: "billing" },
  { path: "/users",                             id: "users" },

  { path: "/ads",                               id: "ads" },
  { path: "/publishers",                        id: "publishers" },
];

const DESIGN_TABS = new Set(["customize", "layout", "typography", "block-styles"]);

/** The tabs inside the Snippet page, by the id the page uses for them. */
export const SNIPPET_TAB_SECTIONS: Record<string, string> = {
  install:   "snippet-install",
  selectors: "snippet-selectors",
  security:  "snippet-security",
  timing:    "snippet-timing",
  consent:   "snippet-consent",
  "how-it-works": "snippet-how",
};

/** The tabs inside the Billing page, by the id the page uses for them. */
export const BILLING_TAB_SECTIONS: Record<string, string> = {
  credits:      "billing-credits",
  wallet:       "billing-wallet",
  subscription: "billing-plan",
  sessions:     "billing-sessions",
  payments:     "billing-payments",
  debug:        "billing-debug",
};

/**
 * The section for an admin path. `pathname` is the full path
 * (/admin/tenants/acme/rules), `tab` the ?tab= value if any.
 */
export function helpSectionFor(pathname: string, tenantId: string, tab?: string | null): string {
  const base = `/admin/tenants/${tenantId}`;
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return HELP_START;
  const sub = pathname.slice(base.length).replace(/\/+$/, "");

  if (sub === "/design" || sub.startsWith("/design/")) {
    return tab && DESIGN_TABS.has(tab) ? `design-${tab}` : "design-theme";
  }
  for (const r of ROUTES) {
    if (r.exact ? sub === r.path : sub === r.path || sub.startsWith(`${r.path}/`)) return r.id;
  }
  return HELP_START;
}

/** Every id helpSectionFor and the in-page links can return (for the tests). */
export function allHelpSectionIds(): string[] {
  return [...new Set([
    HELP_START,
    "design-theme",
    ...[...DESIGN_TABS].map((t) => `design-${t}`),
    ...ROUTES.map((r) => r.id),
    ...Object.values(SNIPPET_TAB_SECTIONS),
    ...Object.values(BILLING_TAB_SECTIONS),
  ])];
}
