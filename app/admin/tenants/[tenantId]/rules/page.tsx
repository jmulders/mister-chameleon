/**
 * Admin — Tenant Rules Editor
 *
 * Mounts the shared RulesEditor client component scoped to a specific tenant.
 * Rules are stored in the `rules_config` table under the key
 * "homepage_<tenantId>" — isolated from the global "homepage" key used by
 * the legacy /dashboard/rules page.
 *
 * ─── Data flow ─────────────────────────────────────────────────────────────────
 *
 *   1. Server loads initial config via getTenantRulesAction(tenantId).
 *   2. RulesEditor receives:
 *        - initialConfig — the loaded (or seed-fallback) StoredRulesConfig
 *        - saveAction    — saveTenantRulesAction.bind(null, tenantId)
 *        - resetAction   — resetTenantRulesAction.bind(null, tenantId)
 *      Both bound actions are server actions that scope their writes to this
 *      tenant's row.  The RulesEditor never sees nor passes tenantId itself.
 *
 * ─── No duplication ────────────────────────────────────────────────────────────
 *
 *   The RulesEditor component is re-used as-is from its original location at
 *   app/dashboard/rules/_components/RulesEditor.tsx.  No code is copied.
 */

import { notFound }      from "next/navigation";
import { getTenantById } from "@/tenant/server";
import { normalizeTenant } from "@/tenant/normalize";
import { getTenantRulesAction, saveTenantRulesAction, resetTenantRulesAction, setTenantRulesEnabledAction, seedPresetRulesAction, exportTenantDataAction, suggestRuleAction } from "./actions";
import { RulesEditor }         from "@/app/dashboard/rules/_components/RulesEditor";
import { GlobalRulesToggle }   from "./_components/GlobalRulesToggle";
import { ExportTenantDataButton } from "./_components/ExportTenantDataButton";
import { SeedPresetRulesButton } from "./_components/SeedPresetRulesButton";
import { fetchVariantCatalogue }      from "@/decision/rules/fetch-variant-catalogue";
import { getRuleFireStats }        from "@/lib/observability/rule-fire-stats";
import { listAdaptiveBlocks }      from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { buildPageAudienceMatrix, pagesPerAudience, type AudienceCoverage } from "@/lib/adaptive-blocks/page-audience-matrix";
import { ADAPTIVE_SLOT_REGISTRY }  from "@/decision/types";
import type { AdaptiveBlockData }  from "@/cms/types";

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function TenantRulesPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  /** `?rule=<id>`: scroll to that rule and outline it (linked from Pages × audiences). */
  searchParams?: Promise<{ rule?: string }>;
}) {
  const { tenantId } = await params;
  const { rule: ruleParam } = (await searchParams) ?? {};
  const focusRuleId = typeof ruleParam === "string" && /^[A-Za-z0-9_.:-]{1,120}$/.test(ruleParam) ? ruleParam : undefined;

  // Verify the tenant exists before rendering anything.
  const rawTenant = await getTenantById(tenantId);
  if (!rawTenant) notFound();

  const tenant = normalizeTenant(rawTenant);

  // Load this tenant's rules and variant catalogue in parallel. The diagnostic
  // panels (usage, matrix, score distribution, rule-fire) now live on the Stats
  // sub-tab (../stats).
  const [result, variantCatalogue, fireStats, audiencePages] = await Promise.all([
    getTenantRulesAction(tenantId),
    fetchVariantCatalogue(tenantId),
    getRuleFireStats(tenantId), // config-health never-fired (fails open)
    loadAudiencePages(tenantId),
  ]);

  // Bind the tenant-scoped server actions so RulesEditor can call them without
  // knowing the tenantId.  The bound values are serialised into the client
  // bundle as opaque server-action references — tenantId is never exposed to
  // the client as a prop.
  const boundSave           = saveTenantRulesAction.bind(null, tenantId);
  const boundReset          = resetTenantRulesAction.bind(null, tenantId);
  const boundSetEnabled     = setTenantRulesEnabledAction.bind(null, tenantId);
  const boundSeedPresets    = seedPresetRulesAction.bind(null, tenantId);
  const boundExport         = exportTenantDataAction.bind(null, tenantId);
  const boundSuggest        = suggestRuleAction.bind(null, tenantId);

  if (!result.ok) {
    return (
      <div className="p-4 sm:p-8">
        <PageHeader tenant={tenant} />
        <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <strong>Error loading rules:</strong> {result.error}
        </div>
      </div>
    );
  }

  // rulesEnabled defaults to true when absent (backward compatible).
  const rulesEnabled = result.config.rulesEnabled !== false;

  return (
    <div className="p-4 sm:p-8">
      {result.unknownKeys && result.unknownKeys.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <p className="font-semibold">Some rules name a variant the CMS does not offer now.</p>
          <p className="mt-0.5">They are shown as they run on the site. Pick an existing variant for these before saving:</p>
          <ul className="mt-1 list-disc pl-5">{result.unknownKeys.slice(0, 10).map((k) => <li key={k}>{k}</li>)}</ul>
        </div>
      )}
      <RulesEditor
        toolbar={
          // Under the page title: the master switch, then the data actions.
          <div className="flex flex-col gap-3">
            <GlobalRulesToggle
              initialEnabled={rulesEnabled}
              setEnabledAction={boundSetEnabled}
            />
            <div className="flex flex-wrap items-start justify-end gap-3">
              <ExportTenantDataButton exportAction={boundExport} />
              <SeedPresetRulesButton seedAction={boundSeedPresets} />
            </div>
          </div>
        }
        initialConfig={result.config}
        unsavedSeed={result.seed}
        variantCatalogue={variantCatalogue}
        saveAction={boundSave}
        resetAction={boundReset}
        attributeCatalogue={rawTenant.customAttributes}
        fireStats={fireStats}
        suggestAction={boundSuggest}
        audiencePages={{
          coverage:  audiencePages,
          matrixHref: `/admin/tenants/${tenantId}/personalization/blocks?view=matrix`,
        }}
        focusRuleId={focusRuleId}
      />
    </div>
  );
}

// ── Pages per audience ─────────────────────────────────────────────────────────

/**
 * Per hero key (the audience a rule picks), the pages that have their own text
 * for it. Shown under each rule in the editor. Fails open: no blocks, no line.
 */
async function loadAudiencePages(tenantId: string): Promise<Record<string, AudienceCoverage>> {
  try {
    const blocks = await listAdaptiveBlocks(tenantId, true);
    const byKey = new Map<string, AdaptiveBlockData>();
    for (const b of blocks) if (!b.tenantId && !byKey.has(b.key)) byKey.set(b.key, b);
    for (const b of blocks) if (b.tenantId === tenantId) byKey.set(b.key, b);
    const active = [...byKey.values()].filter((b) => b.isActive !== false);
    const matrix = buildPageAudienceMatrix(ADAPTIVE_SLOT_REGISTRY.map((s) => s.id), active, {}, null);
    return pagesPerAudience(matrix);
  } catch {
    return {};
  }
}

// ── Page header ────────────────────────────────────────────────────────────────

function PageHeader({
  tenant,
}: {
  tenant: { tenantId: string; name?: string };
}) {
  return (
    <div className="mb-6 flex flex-col gap-1">
      <h1 className="text-xl font-semibold text-neutral-900">Decision Rules</h1>
      <p className="text-sm text-neutral-500">
        Rules that map visitor signals to content variants, adaptive slots, and
        theme overrides for{" "}
        <span className="font-medium text-neutral-700">
          {tenant.name ?? tenant.tenantId}
        </span>
        .{" "}
        Rules fire across all page templates, not just the homepage, and are
        evaluated in priority order; first match wins.
      </p>
    </div>
  );
}
