/**
 * Tenant — Adaptive Blocks
 *
 * Per slot: list of all known block keys with their status:
 *   Customized      — this tenant has its own override
 *   Platform default — inheriting from the platform catalog
 *   Not configured  — no block defined at all
 *
 * Hover a row to Edit (customized) or Customize (platform default).
 * Customizing forks a tenant copy of the platform block and opens the edit drawer.
 */

import { SparklesIcon } from "@/components/admin/icons";
import Link                         from "next/link";
import { ADAPTIVE_SLOT_REGISTRY }   from "@/decision/types";
import { listAdaptiveBlocksAction }  from "@/lib/adaptive-blocks/adaptive-blocks-actions";
import { getAdaptiveBlockByKey }     from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { buildRuleUsageIndex, type RuleUsageRef } from "@/lib/adaptive-blocks/rules-usage";
import { tenantHasBlocksWithPrefix } from "@/lib/adaptive-blocks/resolve-slot-blocks";
import { loadTenantRulesConfig }     from "@/decision/rules/load-tenant-rules";
import { getTenantById }             from "@/tenant/server";
import { listDesignEffectSets }      from "@/lib/design-effect-sets/effect-sets-store";
import { getRuleFireStats }          from "@/lib/observability/rule-fire-store";
import { getFormDefinition, isFormKey } from "@/forms";
import { TenantBlocksClient }        from "./_components/TenantBlocksClient";
import { listDomainsForTenant }      from "@/tenant/domain-store";
import { listStatamicPagePaths }     from "@/lib/statamic/list-page-slugs";
import { resolveSiteMode }           from "@/lib/site-mode";
import { ImportBundlePanel }         from "./_components/ImportBundlePanel";

interface Props {
  params: Promise<{ tenantId: string }>;
  /** `?view=matrix&audience=<hero key>`: open Pages × audiences on that column (linked from the rules editor). */
  searchParams?: Promise<{ view?: string; audience?: string }>;
}

/**
 * Form types are adaptive slots too (forms-as-adaptive-blocks): each can carry
 * layout / copy / field variants, targeted by a rule via plan.formVariants —
 * exactly like the content slots above. They're surfaced here for a single
 * overview, but their variants and delivery config are edited on the form page
 * (Content › Forms), which also owns fields, email routing, storage, Turnstile.
 */
const FORM_SLOT_KEYS = ["contact", "application", "appointment"] as const;

/** The window the "picked N×" counts cover. */
const FIRE_WINDOW_DAYS = 30;

const HIGHLIGHT_SLOT = {
  id:          "highlight",
  label:       "Highlight",
  description: "A highlighted article or use case for one audience, picked by a highlight-only rule apart from the winning rule.",
  keyPrefix:   "highlight_",
  knownKeys:   [] as readonly string[],
};

export default async function TenantBlocksPage({ params, searchParams }: Props) {
  const { tenantId } = await params;
  const query = (await searchParams) ?? {};
  const initialView = query.view === "matrix" ? "matrix" : undefined;
  const initialAudience = typeof query.audience === "string" && /^[a-z0-9_]+$/.test(query.audience) ? query.audience : undefined;

  // Load both tenant-specific blocks AND platform blocks in one call
  const result = await listAdaptiveBlocksAction(tenantId, /* includePlatform */ true);
  const allBlocks = result.ok ? result.blocks : [];

  // Named block-token sets — passed to the editor drawer's token-set picker.
  const tenant = await getTenantById(tenantId);
  const blockTokenSets = tenant?.design?.blockTokenSets ?? [];

  // Named effect sets — passed to the drawer's per-block effect picker.
  const effectSets = await listDesignEffectSets(tenantId);

  const totalCustomized = allBlocks.filter((b) => b.tenantId === tenantId).length;

  // Cross-reference the tenant's rules so each block can show "used in N rules"
  // and the delete flow can warn before orphaning a rule. Serialise the index to
  // a plain record for the client component (a Map is not serialisable).
  const rulesConfig = await loadTenantRulesConfig(tenantId, undefined, { allowUnknownVariantKeys: true });
  const ruleUsage: Record<string, RuleUsageRef[]> = Object.fromEntries(
    buildRuleUsageIndex(rulesConfig),
  );

  // How often each rule fired in the last 30 days, so a block can show how
  // often it was picked. No counters at all (a failed read, or no traffic yet)
  // gives null: the list then leaves the counts out rather than call every
  // block unused.
  const fireStats = await getRuleFireStats(tenantId, FIRE_WINDOW_DAYS);
  const ruleFires: Record<string, number> | null = fireStats.total > 0
    ? Object.fromEntries(fireStats.byRule.map((r) => [r.ruleId, r.count]))
    : null;

  // "View as" links in Pages × audiences open the site itself as one rule's
  // audience. Only for a site the platform serves (not a customer's own site,
  // which has no /api/view-as), on its primary domain. The page paths come
  // from the CMS; a page the CMS does not list gets no link.
  let siteOrigin: string | null = null;
  let pagePaths: Record<string, string> = {};
  if (tenant && resolveSiteMode(tenant) !== "embed") {
    const domains = await listDomainsForTenant(tenantId).catch(() => []);
    const host = (domains.find((d) => d.is_primary) ?? domains.find((d) => d.hostname.startsWith("www.")) ?? domains[0])?.hostname;
    if (host) siteOrigin = `https://${host}`;
    const cmsBase = tenant.cms?.provider === "statamic" ? tenant.cms.statamicBaseUrl : null;
    if (siteOrigin && cmsBase) pagePaths = (await listStatamicPagePaths(cmsBase)) ?? {};
  }

  // Forms overview: each form type + how many variants it has authored.
  const formRows = await Promise.all(
    FORM_SLOT_KEYS.filter(isFormKey).map(async (key) => {
      const def   = getFormDefinition(key);
      const block = await getAdaptiveBlockByKey(`form:${key}`, tenantId);
      return { key, title: def?.title ?? key, variantCount: block?.adaptiveVariants?.length ?? 0 };
    }),
  );

  return (
    <div className="p-4 sm:p-8 space-y-8">

      {/* Header */}
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-neutral-900">Adaptive blocks</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Manage the personalised content for each adaptive slot on this tenant&apos;s site. Which
            variant a visitor sees is decided by the rules.
            Blocks marked <strong className="font-semibold text-neutral-700">Platform default</strong> inherit
            from the shared catalog. Click <em>Customize</em> to create a tenant-specific version.
            Tenant blocks take full precedence over platform defaults.
          </p>
        </div>
        <Link
          href={`/admin/tenants/${tenantId}/personalization/blocks/generate`}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <SparklesIcon />
          Generate variant
        </Link>
      </div>

      {/* Set up a tenant from a JSON bundle instead of SQL */}
      <ImportBundlePanel tenantId={tenantId} />

      {/* Error */}
      {!result.ok && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          Failed to load blocks: {result.error}
        </div>
      )}

      {/* Stats strip */}
      <div className="flex flex-wrap gap-3">
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Customized</p>
          <p className="mt-0.5 text-xl font-semibold text-neutral-900">{totalCustomized}</p>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Platform defaults</p>
          <p className="mt-0.5 text-xl font-semibold text-neutral-900">
            {allBlocks.filter((b) => !b.tenantId).length}
          </p>
        </div>
      </div>

      {/* Slot sections */}
      <TenantBlocksClient
        tenantId={tenantId}
        slots={[
          ...ADAPTIVE_SLOT_REGISTRY.map((s) => ({
            id:          s.id,
            label:       s.label,
            description: s.description,
            keyPrefix:   s.keyPrefix,
            knownKeys:   s.knownKeys,
          })),
          // Highlight blocks are the tenant's own (a highlight-only rule picks
          // one); the platform has no catalogue for them. Show the tab when the
          // tenant has any, so they can be seen and edited here.
          ...(tenantHasBlocksWithPrefix(HIGHLIGHT_SLOT.keyPrefix, tenantId, allBlocks) ? [HIGHLIGHT_SLOT] : []),
        ]}
        allBlocks={allBlocks}
        ruleUsage={ruleUsage}
        ruleFires={ruleFires}
        fireWindowDays={FIRE_WINDOW_DAYS}
        initialView={initialView}
        initialAudience={initialAudience}
        siteOrigin={siteOrigin}
        pagePaths={pagePaths}
        blockTokenSets={blockTokenSets}
        effectSets={effectSets}
        customAttributes={tenant?.customAttributes ?? []}
        copyVariables={tenant?.copyVariables}
      />

      {/* Forms — adaptive slots whose variants + config live on the form page */}
      <section className="space-y-3 border-t border-neutral-200 pt-8">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-neutral-900">Forms</h2>
            <span className="inline-flex items-center rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 ring-1 ring-neutral-200">
              managed under Content → Forms
            </span>
          </div>
          <p className="mt-0.5 text-xs text-neutral-400">
            Forms are adaptive too. Each type can have layout, copy, and field variants, targeted by a
            rule just like the slots above. Variants and delivery settings (fields, email, storage) are
            edited on each form&apos;s page.
          </p>
        </div>
        <div className="space-y-2">
          {formRows.map((f) => (
            <Link
              key={f.key}
              href={`/admin/tenants/${tenantId}/content/forms/${f.key}`}
              className="group flex items-center gap-3 rounded-lg border border-neutral-200 bg-white px-4 py-2.5 transition-colors hover:border-neutral-300"
            >
              <code className="shrink-0 text-xs font-mono font-semibold text-neutral-800">form:{f.key}</code>
              <span className="min-w-0 flex-1 truncate text-[11px] text-neutral-400">{f.title}</span>
              {f.variantCount > 0 ? (
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 ring-1 ring-indigo-200">
                  {f.variantCount} variant{f.variantCount === 1 ? "" : "s"}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 ring-1 ring-neutral-200">
                  No variants
                </span>
              )}
              <span className="shrink-0 text-[11px] font-medium text-neutral-400 group-hover:text-neutral-700">
                Manage →
              </span>
            </Link>
          ))}
        </div>
      </section>

    </div>
  );
}
