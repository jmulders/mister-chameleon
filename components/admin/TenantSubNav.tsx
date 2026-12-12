"use client";

import Link        from "next/link";
import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn }      from "@/lib/utils";
import { HelpLink } from "@/components/admin/help/HelpProvider";
import { NotificationBell } from "@/components/admin/NotificationBell";
import { helpSectionFor } from "@/lib/help/help-sections";
import { hiddenNavItems, type SiteMode } from "@/lib/site-mode";

/**
 * TenantSubNav
 *
 * Two-row navigation for the tenant workspace (/admin/tenants/[tenantId]).
 *
 * Primary row (7 grouped tabs, always visible):
 *   Overview, Design, Content, Personalization, Audience, Platform, Admin.
 *
 * Secondary row shows the sub-items of the active primary group, and only
 * appears when that group has more than one page.
 *
 * Tab ownership (actual):
 *   Content         CMS, Pages, Blueprints, Forms, Email, Assets, Status.
 *   Personalization Adaptive blocks, Variants, Rules, Attributes, Variables,
 *                   Stats, Performance, Experiments, AI.
 *   Audience        Interests, Segments, Target accounts, Leads, Retargeting,
 *                   Suppression, Webhooks, Journey, Scoring.
 *
 * The /behavior/* URL tree is split across tabs by concept. behavior/journey
 * and behavior/ (Scoring) belong to Audience, behavior/slots to
 * Personalization. /forms/context is a Personalization surface even
 * though it lives under /forms (see isGroupActive).
 */

interface TenantSubNavProps {
  tenantId:   string;
  tenantName: string;
  /**
   * When the tenant is an ad account, the workspace shows only the pages that
   * apply to an advertiser (Overview · Ads · Billing · Admin) and hides the
   * personalisation surfaces (Design, Content, Personalization, Audience, most
   * of Platform).
   */
  isAdvertiser?: boolean;
  /**
   * True when the platform itself manages this tenant's pages (CMS provider
   * "platform"). External-CMS tenants do not get platform-only surfaces like the
   * page-variants diagnostics, so the "Variants" item is hidden for them.
   */
  platformCms?: boolean;
  /**
   * The tenant's way of working (lib/site-mode.ts). Items that do nothing in
   * that mode are left out: Pages on a site whose pages live in Statamic, or
   * Layout and Theme switching for a customer that only adds blocks to their
   * own site.
   */
  siteMode?: SiteMode;
  /**
   * The Users page is super-admin only (requireSuperAdmin), so the tab is
   * hidden for everyone else instead of leading to a redirect.
   */
  isSuperAdmin?: boolean;
}

interface SubItem {
  label:        string;
  href:         string;
  exact?:       boolean;
  activePrefix: string;
  /**
   * For tab-style sub-items that live on ONE route and switch via ?tab=…
   * (Design). When set, active detection compares the `tab` search param
   * instead of matching a pathname prefix.
   */
  tab?:         string;
  /** The `tab` value that applies when the param is absent (the default tab). */
  tabDefault?:  boolean;
}

interface PrimaryGroup {
  key:      string;
  label:    string;
  href:     string;           // landing page for the group
  prefix:   string;           // pathname prefix that activates this group
  icon:     React.ReactNode;
  items:    SubItem[];        // sub-items (empty = no secondary row)
}

// ── Inline SVG icons ──────────────────────────────────────────────────────────

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4 shrink-0"
    >
      {children}
    </svg>
  );
}

const ICONS = {
  overview: (
    <Svg>
      <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
      <rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
    </Svg>
  ),
  configure: (
    <Svg>
      <circle cx="12" cy="12" r="3"/>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
    </Svg>
  ),
  content: (
    <Svg>
      <ellipse cx="12" cy="5" rx="9" ry="3"/>
      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/>
      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>
    </Svg>
  ),
  audience: (
    <Svg>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
      <circle cx="9" cy="7" r="4"/>
      <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
      <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    </Svg>
  ),
  platform: (
    <Svg>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
    </Svg>
  ),
  admin: (
    <Svg>
      <rect x="1" y="4" width="22" height="16" rx="2" ry="2"/>
      <line x1="1" y1="10" x2="23" y2="10"/>
    </Svg>
  ),
  design: (
    <Svg>
      <path d="M12 2a7 7 0 0 0 0 14 3 3 0 0 1 0 6 10 10 0 1 1 0-20z"/>
      <circle cx="7.5" cy="10.5" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16.5" cy="10.5" r="1"/>
    </Svg>
  ),
  personalization: (
    <Svg>
      <circle cx="12" cy="12" r="3"/>
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
    </Svg>
  ),
  rules: (
    <Svg>
      <path d="M4 6h16M4 12h10M4 18h7"/>
    </Svg>
  ),
};

export function TenantSubNav({ tenantId, tenantName, isAdvertiser = false, platformCms = false, siteMode, isSuperAdmin = false }: TenantSubNavProps) {
  const pathname     = usePathname();
  const searchParams = useSearchParams();
  const base         = `/admin/tenants/${tenantId}`;
  const navRef       = useRef<HTMLElement>(null);
  const subNavRef    = useRef<HTMLDivElement>(null);

  // On a phone the tab bars scroll sideways: keep the current tab in view. Only
  // scrolls the bar itself, never the page.
  useEffect(() => {
    for (const bar of [navRef.current, subNavRef.current]) {
      const tab = bar?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!bar || !tab) continue;
      const b = bar.getBoundingClientRect(), t = tab.getBoundingClientRect();
      bar.scrollLeft += t.left - b.left - (b.width - t.width) / 2;
    }
  }, [pathname]);

  // ── Group definitions ───────────────────────────────────────────────────────

  const fullGroups: PrimaryGroup[] = [
    {
      key:    "overview",
      label:  "Overview",
      href:   base,
      prefix: base,
      icon:   ICONS.overview,
      items:  [],   // no secondary row — single page
    },
    {
      key:    "design",
      label:  "Design",
      href:   `${base}/design`,
      prefix: `${base}/design|${base}/theme-switching`,
      icon:   ICONS.design,
      // Design switches panels via ?tab=… rather than separate routes, but the
      // items render in the shared secondary row so they sit and size exactly
      // like the sub-nav on Content, Personalization, etc.
      items: [
        { label: "Theme",       href: `${base}/design`,                  activePrefix: `${base}/design`, tab: "theme", tabDefault: true },
        { label: "Customize",   href: `${base}/design?tab=customize`,     activePrefix: `${base}/design`, tab: "customize" },
        { label: "Header & footer", href: `${base}/design?tab=layout`,        activePrefix: `${base}/design`, tab: "layout" },
        { label: "Typography",  href: `${base}/design?tab=typography`,    activePrefix: `${base}/design`, tab: "typography" },
        { label: "Block styles", href: `${base}/design?tab=block-styles`, activePrefix: `${base}/design`, tab: "block-styles" },
        { label: "Motion",      href: `${base}/design?tab=motion`,       activePrefix: `${base}/design`, tab: "motion" },
        { label: "Theme switching", href: `${base}/theme-switching`,     activePrefix: `${base}/theme-switching` },
      ],
    },
    {
      key:    "content",
      label:  "Content",
      href:   `${base}/content`,
      prefix: `${base}/content`,
      icon:   ICONS.content,
      items: [
        { label: "CMS",        href: `${base}/content`,            activePrefix: `${base}/content`, exact: true },
        { label: "Pages",      href: `${base}/content/pages`,      activePrefix: `${base}/content/pages` },
        { label: "Forms",      href: `${base}/content/forms`,      activePrefix: `${base}/content/forms` },
        { label: "Email",      href: `${base}/content/email`,      activePrefix: `${base}/content/email` },
        { label: "Letters",    href: `${base}/content/letters`,    activePrefix: `${base}/content/letters` },
        { label: "Assets",     href: `${base}/content/assets`,     activePrefix: `${base}/content/assets` },
        { label: "Status",     href: `${base}/content/status`,     activePrefix: `${base}/content/status` },
      ],
    },
    {
      key:    "personalization",
      label:  "Personalization",
      href:   `${base}/personalization/blocks`,
      // All personalisation surfaces now live under one /personalization/*
      // namespace (see next.config redirects for the old-path 301s).
      prefix: `${base}/personalization`,
      icon:   ICONS.personalization,
      items: [
        { label: "Adaptive blocks",  href: `${base}/personalization/blocks`,           activePrefix: `${base}/personalization/blocks` },
        { label: "Variants",         href: `${base}/personalization/variants`,         activePrefix: `${base}/personalization/variants` },
        { label: "Performance",      href: `${base}/personalization/performance`,      activePrefix: `${base}/personalization/performance` },
        { label: "Experiments",      href: `${base}/personalization/experiments`,      activePrefix: `${base}/personalization/experiments` },
        { label: "AI",               href: `${base}/personalization/ai`,               activePrefix: `${base}/personalization/ai`, exact: true },
      ],
    },
    {
      key:    "rules",
      label:  "Rules",
      href:   `${base}/rules`,
      // Own top-level namespace, split out of the overloaded Personalization tab.
      // Old /personalization/{rules,attributes,variables,stats} URLs 301 here (see
      // next.config redirects). prefix ${base}/rules does not overlap
      // ${base}/personalization, so no double group activation.
      prefix: `${base}/rules`,
      icon:   ICONS.rules,
      items: [
        // "Rules" is the group index — exact so it doesn't also light up on the
        // /rules/attributes|variables|firings sub-routes (which startsWith /rules).
        { label: "Rules",        href: `${base}/rules`,            activePrefix: `${base}/rules`,            exact: true },
        { label: "Attributes",   href: `${base}/rules/attributes`, activePrefix: `${base}/rules/attributes` },
        { label: "Variables",    href: `${base}/rules/variables`,  activePrefix: `${base}/rules/variables` },
        { label: "Rule firings", href: `${base}/rules/firings`,    activePrefix: `${base}/rules/firings` },
      ],
    },
    {
      key:    "audience",
      label:  "Audience",
      href:   `${base}/audience/interests`,
      // All audience surfaces now live under one /audience/* namespace
      // (see next.config redirects for the old-path 301s).
      prefix: `${base}/audience`,
      icon:   ICONS.audience,
      items: [
        { label: "Interests",       href: `${base}/audience/interests`,         activePrefix: `${base}/audience/interests` },
        { label: "Segments",        href: `${base}/audience/segments`,          activePrefix: `${base}/audience/segments` },
        { label: "Target accounts", href: `${base}/audience/accounts`,          activePrefix: `${base}/audience/accounts` },
        { label: "Leads",           href: `${base}/audience/leads`,             activePrefix: `${base}/audience/leads`, exact: true },
        { label: "Retargeting",     href: `${base}/audience/retargeting`,       activePrefix: `${base}/audience/retargeting` },
        { label: "Suppression",     href: `${base}/audience/leads/suppression`, activePrefix: `${base}/audience/leads/suppression` },
        { label: "Journey",         href: `${base}/audience/journey`,           activePrefix: `${base}/audience/journey` },
        { label: "Scoring",         href: `${base}/audience/scoring`,           activePrefix: `${base}/audience/scoring`, exact: true },
      ],
    },
    {
      key:    "platform",
      label:  "Platform",
      href:   `${base}/integrations`,
      prefix: `${base}/integrations|${base}/snippet|${base}/search|${base}/storage|${base}/debug`,
      icon:   ICONS.platform,
      items: [
        { label: "Integrations", href: `${base}/integrations`,          activePrefix: `${base}/integrations`, exact: true },
        { label: "Pipeline",     href: `${base}/integrations/pipeline`, activePrefix: `${base}/integrations/pipeline` },
        { label: "Calendar",     href: `${base}/integrations/calendar`, activePrefix: `${base}/integrations/calendar` },
        { label: "Webhooks",     href: `${base}/integrations/webhooks`, activePrefix: `${base}/integrations/webhooks` },
        { label: "Snippet",      href: `${base}/snippet`,               activePrefix: `${base}/snippet`, exact: true },
        { label: "Search",       href: `${base}/search`,                activePrefix: `${base}/search` },
        { label: "Storage",      href: `${base}/storage`,               activePrefix: `${base}/storage` },
        { label: "Debug",        href: `${base}/debug`,                 activePrefix: `${base}/debug` },
      ],
    },
    {
      key:    "admin",
      label:  "Admin",
      href:   `${base}/setup`,
      prefix: `${base}/setup|${base}/settings|${base}/billing|${base}/users`,
      icon:   ICONS.admin,
      items: [
        { label: "Setup",    href: `${base}/setup`,    activePrefix: `${base}/setup` },
        { label: "Settings", href: `${base}/settings`, activePrefix: `${base}/settings` },
        { label: "Billing",  href: `${base}/billing`,  activePrefix: `${base}/billing` },
        { label: "Users",    href: `${base}/users`,    activePrefix: `${base}/users` },
      ],
    },
  ];

  // ── Advertiser workspace: only the ad-relevant pages ───────────────────────
  const advertiserGroups: PrimaryGroup[] = [
    { key: "overview", label: "Overview", href: base, prefix: base, icon: ICONS.overview, items: [] },
    {
      key: "ads", label: "Ads", href: `${base}/ads`,
      prefix: `${base}/ads|${base}/publishers`, icon: ICONS.platform,
      items: [
        { label: "Ads",        href: `${base}/ads`,        activePrefix: `${base}/ads`, exact: true },
        { label: "Publishers", href: `${base}/publishers`, activePrefix: `${base}/publishers` },
      ],
    },
    {
      key: "billing", label: "Billing", href: `${base}/billing`,
      prefix: `${base}/billing|${base}/snippet`, icon: ICONS.admin,
      items: [
        { label: "Billing", href: `${base}/billing`, activePrefix: `${base}/billing` },
        { label: "SiteKey",  href: `${base}/snippet`, activePrefix: `${base}/snippet` },
      ],
    },
    {
      key: "admin", label: "Admin", href: `${base}/settings`,
      prefix: `${base}/settings|${base}/users|${base}/integrations`, icon: ICONS.admin,
      items: [
        { label: "Settings",     href: `${base}/settings`,     activePrefix: `${base}/settings` },
        { label: "Integrations", href: `${base}/integrations`, activePrefix: `${base}/integrations` },
        { label: "Users",        href: `${base}/users`,        activePrefix: `${base}/users` },
      ],
    },
  ];

  // Platform-CMS-only surfaces: hide their nav items for external-CMS tenants
  // (each route is guarded server-side too, so a hidden item is not reachable by
  // URL). "Variants" is the page-variants diagnostics (Personalization); "Status"
  // is the content-status inventory (Content). Both require the platform to own
  // the pages.
  const roleGroups = isAdvertiser ? advertiserGroups : fullGroups;
  const baseGroups = isSuperAdmin
    ? roleGroups
    : roleGroups.map((g) => ({ ...g, items: g.items.filter((it) => it.label !== "Users") }));
  const hidden = new Set<string>(hiddenNavItems(siteMode ?? (platformCms ? "platform-cms" : "hosted")));
  if (!platformCms) hidden.add("personalization/Variants").add("content/Status");
  const groups = isAdvertiser
    ? baseGroups
    : baseGroups.map((g) => ({ ...g, items: g.items.filter((it) => !hidden.has(`${g.key}/${it.label}`)) }));

  // ── Active group detection ─────────────────────────────────────────────────

  function isGroupActive(group: PrimaryGroup): boolean {
    if (group.key === "overview") {
      // Overview is active only at the exact base path or when NO other group matches
      const anyOtherActive = groups
        .filter((g) => g.key !== "overview")
        .some((g) => isGroupActive(g));
      return !anyOtherActive;
    }
    // Multi-prefix groups: check if pathname matches any segment
    return group.prefix.split("|").some((prefix) => pathname.startsWith(prefix));
  }

  function isSubItemActive(item: SubItem): boolean {
    // Tab-style items (Design): one route, panel chosen by ?tab=…
    if (item.tab) {
      if (pathname !== item.activePrefix) return false;
      const current = searchParams.get("tab");
      return current ? current === item.tab : item.tabDefault === true;
    }
    if (item.label === "AI") {
      // The AI item covers the AI page and its raw logs.
      return (
        pathname === `${base}/personalization/ai` ||
        pathname.startsWith(`${base}/personalization/ai-logs`)
      );
    }
    return item.exact ? pathname === item.activePrefix : pathname.startsWith(item.activePrefix);
  }

  const activeGroup = groups.find((g) => isGroupActive(g)) ?? groups[0];
  const helpSection = helpSectionFor(pathname, tenantId, searchParams.get("tab"));
  // The bell (notifications such as a scanned letter) sits next to the "?".
  const helpButton  = (
    <div className="flex items-center gap-1">
      <NotificationBell tenantId={tenantId} />
      <HelpLink section={helpSection} label="Uitleg bij deze pagina" className="my-1" tourDot tourTarget="help-button" />
    </div>
  );

  return (
    <div className="border-b border-neutral-200 bg-white shadow-sm">

      {/* Breadcrumb strip */}
      <div className="flex items-center gap-2 px-4 pt-3.5 pb-0 sm:px-6">
        <Link
          href="/admin/tenants"
          className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-indigo-600 transition-colors"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
          Tenants
        </Link>
        <span className="text-neutral-300 text-xs">/</span>
        <span className="text-sm font-semibold text-neutral-900 truncate max-w-[220px]">
          {tenantName || tenantId}
        </span>
        <code className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-mono text-neutral-500 border border-neutral-200">
          {tenantId}
        </code>
      </div>

      {/* Primary tab row */}
      <div className="flex items-end">
      <nav
        ref={navRef}
        data-tour="tenant-nav"
        className="mc-scroll-fade flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-4 pt-2 [scrollbar-width:none] sm:px-6"
        aria-label={`${tenantId} workspace navigation`}
      >
        {groups.map((group) => {
          const active = group.key === activeGroup.key;
          return (
            <Link
              key={group.key}
              href={group.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative -mb-px inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-t-lg border-b-2 px-4 py-2.5 text-sm font-medium transition-all",
                active
                  ? "border-indigo-600 bg-indigo-50/60 text-indigo-700"
                  : "border-transparent text-neutral-500 hover:bg-neutral-50 hover:text-neutral-800",
              )}
            >
              <span className={active ? "text-indigo-500" : "text-neutral-400"}>
                {group.icon}
              </span>
              {group.label}
            </Link>
          );
        })}
      </nav>
      {/* The "?" sits on the sub-nav row; a group without one (Overview) has it here. */}
      {activeGroup.items.length === 0 && <div className="shrink-0 pr-3 sm:pr-5">{helpButton}</div>}
      </div>

      {/* Secondary sub-nav row — shown only when the active group has items */}
      {activeGroup.items.length > 0 && (
        <div className="flex items-center border-t border-neutral-100 bg-neutral-50/50">
        <div ref={subNavRef} className="mc-scroll-fade flex min-w-0 flex-1 items-center gap-0 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6">
          {activeGroup.items.map((item) => {
            const active = isSubItemActive(item);
            return (
              <Link
                key={item.label}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center whitespace-nowrap px-3.5 py-2 text-xs font-medium transition-all border-b-2 -mb-px",
                  active
                    ? "border-indigo-500 text-indigo-700"
                    : "border-transparent text-neutral-500 hover:text-neutral-800",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
        <div className="shrink-0 pr-3 sm:pr-5">{helpButton}</div>
        </div>
      )}
    </div>
  );
}
