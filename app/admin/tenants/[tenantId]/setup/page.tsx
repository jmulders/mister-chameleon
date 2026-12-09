/**
 * Admin — Tenant Setup
 *
 * Consolidates all provisioning and connectivity concerns that an operator
 * must complete before a tenant site goes live:
 *
 *   1. TenantReadinessChecklist  — full item-by-item checklist
 *   2. Design link               — theme + tokens now live in the Design section
 *   3. SiteBuilderReadiness      — page-system infrastructure gates
 *   4. CmsCredentialsPanel       — write token for CMS provisioner (secret-safe)
 *   5. CreateSitePanel           — first-time bootstrap / re-initialise
 *   6. TenantDomainsPanel        — custom domain management + Vercel integration
 *
 * None of these panels expose secret values.  The CMS write-token is
 * represented as a boolean presence flag (hasCmsWriteToken) — the raw value
 * is stripped before crossing the server→client boundary.
 */

import { notFound }         from "next/navigation";
import { getTenantById }    from "@/tenant/server";
import { getRequiredAdminSession, isSuperAdmin } from "@/lib/admin-auth/authorization";
import { listDomainsForTenant } from "@/tenant/domain-store";
import { isVercelConfigured, getVercelRecommendedCname, loadVercelCredentials } from "@/lib/vercel-domains";
import { TenantSetupFlow, type SetupFlowDomain } from "@/components/admin/TenantSetupFlow";
import { QuickSiteInit } from "@/components/admin/QuickSiteInit";
import { ALL_BLUEPRINTS } from "@/blueprints/blueprint-registry";
import { DEMO_DOMAIN_SUFFIX, canDeployViaPloiApi, demoNaming, provisioningSlug, rolloutReuseConflict } from "@/lib/provisioning/cms-provisioner";
import { getPackageDefinition } from "@/tenant/packages";
import { dnsPointsAtVercel } from "@/lib/dns-points-at-vercel";
import { missingPageSlugs } from "@/lib/site-builder/expected-pages";
import { listStatamicPageSlugs } from "@/lib/statamic/list-page-slugs";
import { probeCmsWrite, type CmsWriteState } from "@/lib/statamic/cms-write-ready";
import Link                      from "next/link";
import { getPlatformSanitySettings, getPlatformForgeSettings, forgeFlags } from "@/platform/platform-store";
import { TenantReadinessChecklist } from "@/components/admin/TenantReadinessChecklist";
import { SiteBuilderReadiness }     from "@/components/admin/SiteBuilderReadiness";
import { CmsCredentialsPanel }      from "@/components/admin/CmsCredentialsPanel";
import { CreateSitePanel }          from "@/components/admin/CreateSitePanel";
import { SitemapPanel }             from "@/components/admin/SitemapPanel";
import { SiteImagesPanel }          from "@/components/admin/SiteImagesPanel";
import { SiteContentPanel }         from "@/components/admin/SiteContentPanel";
import { HouseStylePanel, PresetSwatch } from "@/components/admin/HouseStylePanel";
import { getHouseStyleSummary }    from "@/lib/admin/house-style-summary";
import { findActiveDesignPreset, designPresetHref } from "@/tenant/design-presets-gallery";
import { TenantDomainsPanel }       from "@/components/admin/TenantDomainsPanel";
import { StatamicDeployPanel }      from "@/components/admin/StatamicDeployPanel";
import { TenantCmsDeployCard }      from "@/components/admin/TenantCmsDeployCard";
import { StatamicSetupGuide }       from "@/components/admin/StatamicSetupGuide";
import { TenantAvatarCard }            from "./_components/TenantAvatarCard";
import { SiteModePicker }              from "@/components/admin/SiteModePicker";
import { EmbedSetupFlow }              from "@/components/admin/EmbedSetupFlow";
import { resolveSiteMode, isSiteMode } from "@/lib/site-mode";
import { listAdaptiveBlocks }          from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { parseAvatarConfig }           from "@/components/admin/avatar-util";
import type { TenantSettings } from "@/tenant/server";

// ── Secret masking ────────────────────────────────────────────────────────────

function hasCmsWriteTokenSet(tenant: TenantSettings): boolean {
  return Boolean(tenant.cms?.writeToken);
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function TenantSetupPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  const [tenant, initialDomains, platformSanity, platformForge] = await Promise.all([
    getTenantById(tenantId),
    listDomainsForTenant(tenantId),
    getPlatformSanitySettings(),
    getPlatformForgeSettings(),
  ]);

  if (!tenant) notFound();
  await loadVercelCredentials();
  // The Forge deploy is a platform admin action (deployStatamicSiteAction).
  const adminIsSuper = isSuperAdmin(await getRequiredAdminSession());

  // A platform-level write token is available when either the DB platform
  // settings or the env var fallbacks have a token.  The panel uses this to
  // suppress the false-alarm amber warning on tenants that have no per-tenant
  // token but don't need one because provisioning will use the platform token.
  const platformWriteTokenConfigured = Boolean(
    (platformSanity.ok ? platformSanity.data?.writeToken : null) ||
    process.env.SANITY_API_WRITE_TOKEN ||
    process.env.SANITY_WRITE_TOKEN,
  );

  // Show the Forge deploy panel when the tenant's CMS is explicitly set to Statamic.
  // The operator first selects "statamic" as the CMS provider in tenant Settings,
  // then comes here to deploy the Statamic site.
  const forgeData            = platformForge.ok ? platformForge.data : null;
  const forgeIsConfigured    = Boolean(forgeData?.apiKey);
  const forgeDefaultServerId = forgeData ? forgeFlags(forgeData).defaultServerId : null;
  // A customer with their own site (mode "embed") gets three steps instead of
  // the rollout route: nothing is built, hosted or deployed for them.
  const siteMode             = resolveSiteMode(tenant);
  const embed                = siteMode === "embed";
  const showDeployPanel      = !embed && tenant.cms?.provider === "statamic";
  const ownBlockCount        = embed ? (await listAdaptiveBlocks(tenantId, false)).length : 0;

  // ── The guided route (Statamic tenants) ───────────────────────────────────
  // The tenant's own demo host (what step 2 of the route maps), its domain row
  // once it exists, and the CNAME Vercel wants for it while DNS is pending.
  const expectedHost = `${provisioningSlug(tenantId)}.${DEMO_DOMAIN_SUFFIX}`;
  const domainRow =
    initialDomains.find((d) => d.hostname === expectedHost) ??
    initialDomains.find((d) => d.is_primary) ??
    // An existing site whose domains are not marked primary (the Mister
    // Chameleon site itself): its own domain, www first, not a demo host it
    // never had.
    initialDomains.find((d) => d.hostname.startsWith("www.")) ??
    initialDomains[0] ??
    null;
  // Step 2 must not rebuild a CMS that runs somewhere else (rolloutReuseConflict).
  const rolloutBlocked = showDeployPanel
    ? rolloutReuseConflict({ appName: demoNaming(tenantId, "").appName, statamicBaseUrl: tenant.cms?.statamicBaseUrl })
    : null;
  const flowDomain: SetupFlowDomain | null = domainRow
    ? { id: domainRow.id, hostname: domainRow.hostname, status: domainRow.status }
    : null;
  // DNS is done when the DNS says so, not when the domain row says "active":
  // the rollout writes the row as active before any record exists.
  const dnsPoints = showDeployPanel && flowDomain
    ? (await dnsPointsAtVercel(flowDomain.hostname)).points
    : false;
  let cnameTarget: string | null = null;
  if (showDeployPanel && flowDomain && !dnsPoints && isVercelConfigured()) {
    const lookup = await getVercelRecommendedCname(flowDomain.hostname).catch(() => null);
    cnameTarget = lookup && lookup.ok ? lookup.cname : null;
  }
  // Step 2 is done when the CMS can take pages, not when it merely has an
  // address: right after a redeploy it answers Ploi's 503 page for a while.
  // What the house style is now (preset, logos, favicon) for the route's panel;
  // started first so it runs alongside the write probe.
  const houseStylePending = showDeployPanel ? getHouseStyleSummary(tenant).catch(() => null) : Promise.resolve(null);
  const cmsWrite: CmsWriteState | null =
    showDeployPanel && tenant.cms?.statamicBaseUrl ? await probeCmsWrite(tenant.cms.statamicBaseUrl) : null;
  const houseStyle = await houseStylePending;
  const activePreset = findActiveDesignPreset(tenant.design);
  // The industry blueprints Initialize site offers (rules, scoring, sequences).
  const blueprintChoices = ALL_BLUEPRINTS.map((b) => ({
    key: b.key, name: b.name, industry: String(b.industry),
    ruleCount: b.rules.length, scoringCount: b.scoringRules.length, sequenceCount: b.sequencePatterns.length,
  }));

  // Step 4 is done when the chosen pages are really in the CMS, not merely when
  // Initialize site has run: it ran on frissel while the CMS refused every write.
  let pageCheck: { expected: string[]; missing: string[]; reachable: boolean } | null = null;
  const cmsBase = tenant.cms?.statamicBaseUrl ?? null;
  if (showDeployPanel && cmsBase && tenant.siteInitializedAt) {
    // Check the pages the last build actually wrote. A site built another way
    // (by hand in the CMS repo, or before this was recorded) has no list: then
    // the CMS only needs to have pages. Deriving the list from the templates
    // flagged frissel's Dutch pages as "about, news, jobs missing".
    const present  = await listStatamicPageSlugs(cmsBase);
    const recorded = tenant.siteInitializedSlugs;
    const expected = recorded && recorded.length > 0 ? [...recorded] : [];
    pageCheck = present === null
      ? { expected, missing: [], reachable: false }
      : expected.length > 0
        ? { expected, missing: missingPageSlugs(expected, present), reachable: true }
        : { expected: present, missing: present.length > 0 ? [] : ["home"], reachable: true };
  }

  let packageLabel: string = tenant.packageKey;
  try { packageLabel = getPackageDefinition(tenant.packageKey).displayName; } catch { /* keep the key */ }

  return (
    <div className="p-4 sm:p-8">

      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-neutral-900">Setup</h1>
        <p className="mt-1 text-sm text-neutral-500">
          {embed
            ? "The customer keeps their own site. Three steps put adaptive blocks on it."
            : showDeployPanel
            ? "Follow the steps to get the site running. Everything else is under Other settings."
            : "Complete the steps below to choose a theme, connect your CMS, initialise the site, and configure your custom domains."}
        </p>
      </div>

      <SiteModePicker tenantId={tenantId} mode={siteMode} chosen={isSiteMode(tenant.siteMode)} />

      {embed && (
        <EmbedSetupFlow
          tenantId={tenantId}
          siteKey={tenant.snippet?.siteKey ?? null}
          snippetEnabled={tenant.snippet?.enabled ?? false}
          allowedOrigins={tenant.snippet?.allowedSnippetOrigins ?? []}
          ownBlockCount={ownBlockCount}
        />
      )}

      {/* The guided route: one order, one button per step (Statamic tenants) */}
      {showDeployPanel && (
        <TenantSetupFlow
          tenantId={tenantId}
          tenantName={tenant.name ?? tenantId}
          packageLabel={packageLabel}
          statamicBaseUrl={tenant.cms?.statamicBaseUrl ?? null}
          siteInitializedAt={tenant.siteInitializedAt ?? null}
          cmsProvisionedAt={tenant.cmsProvisionedAt ?? null}
          rolloutBlocked={rolloutBlocked}
          canRollout={adminIsSuper}
          domain={flowDomain}
          dnsPoints={dnsPoints}
          pageCheck={pageCheck}
          cmsWrite={cmsWrite}
          expectedHost={flowDomain?.hostname ?? expectedHost}
          cnameTarget={cnameTarget}
        >
          <details className="group mb-3 rounded-lg border border-neutral-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium text-neutral-600">
              <span aria-hidden="true" className="text-[10px] text-neutral-400 transition-transform group-open:rotate-90">▶</span>
              House style: a preset, a token file or a website, plus logo and favicon
            </summary>
            <div className="border-t border-neutral-100 p-3">
              <HouseStylePanel tenantId={tenantId} summary={houseStyle} />
            </div>
          </details>
          <QuickSiteInit tenantId={tenantId} cmsReady={cmsWrite === "ready"} blueprints={blueprintChoices} />
          <details className="group mt-4 rounded-lg border border-neutral-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium text-neutral-600">
              <span aria-hidden="true" className="text-[10px] text-neutral-400 transition-transform group-open:rotate-90">▶</span>
              Choose the pages and modules yourself
            </summary>
            <div className="border-t border-neutral-100 p-3">
              <CreateSitePanel tenantId={tenantId} siteInitializedAt={tenant.siteInitializedAt} />
            </div>
          </details>
          <details className="group mt-2 rounded-lg border border-neutral-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium text-neutral-600">
              <span aria-hidden="true" className="text-[10px] text-neutral-400 transition-transform group-open:rotate-90">▶</span>
              Build from your own sitemap (text or spreadsheet)
            </summary>
            <div className="border-t border-neutral-100 p-3">
              <SitemapPanel tenantId={tenantId} />
            </div>
          </details>
          <details className="group mt-2 rounded-lg border border-neutral-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium text-neutral-600">
              <span aria-hidden="true" className="text-[10px] text-neutral-400 transition-transform group-open:rotate-90">▶</span>
              Upload the photos the sitemap names
            </summary>
            <div className="border-t border-neutral-100 p-3">
              <SiteImagesPanel tenantId={tenantId} />
            </div>
          </details>
          <details className="group mt-2 rounded-lg border border-neutral-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium text-neutral-600">
              <span aria-hidden="true" className="text-[10px] text-neutral-400 transition-transform group-open:rotate-90">▶</span>
              Upload the copy per page
            </summary>
            <div className="border-t border-neutral-100 p-3">
              <SiteContentPanel tenantId={tenantId} />
            </div>
          </details>
        </TenantSetupFlow>
      )}

      {/* Everything else, folded away on a Statamic tenant */}
      <OtherSettings folded={showDeployPanel || embed} embed={embed}>

      {/* 1 — Readiness checklist (the guided route shows this on a Statamic tenant) */}
      {!showDeployPanel && !embed && (
        <div data-tour="setup-readiness">
          <TenantReadinessChecklist tenant={tenant} className="mb-8" />
        </div>
      )}

      {/* 1b — Workspace avatar (self-service) */}
      <div className="mb-8">
        <TenantAvatarCard
          tenantId={tenantId}
          name={tenant.name ?? tenant.tenantId}
          seed={tenant.tenantId}
          initial={parseAvatarConfig(tenant.avatar ?? null)}
        />
      </div>

      {/* 2 — Theme & design (lives in the Design section); names the preset in use */}
      <Link
        href={activePreset ? designPresetHref(tenantId, activePreset.id) : `/admin/tenants/${tenantId}/design`}
        data-tour="setup-design"
        className="mb-8 flex items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-white px-5 py-4 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40"
      >
        <div>
          <p className="text-sm font-semibold text-neutral-900">{embed ? "Look of the blocks" : "Theme and design"}</p>
          <p className="mt-0.5 text-xs text-neutral-500">
            {embed
              ? "How the adaptive blocks look on the customer's site: take over the site's own style (the Inherit host style look under Theme) or set colours and fonts."
              : "Choose a preset or build your own look in the Design section (presets, builder, typography, and tokens)."}
          </p>
          <p className="mt-1.5 flex items-center gap-2 text-xs text-neutral-700" data-testid="setup-design-preset">
            {activePreset ? (
              <>Preset: <PresetSwatch colours={[activePreset.swatch.primary, activePreset.swatch.accent, activePreset.swatch.background, activePreset.swatch.foreground]} /><span className="font-medium">{activePreset.name}</span></>
            ) : (
              <>Own look, not from a preset</>
            )}
          </p>
        </div>
        <span className="shrink-0 text-sm font-medium text-indigo-600">{activePreset ? "Open preset →" : "Open Design →"}</span>
      </Link>

      {/* The rest builds, hosts or deploys a site: not for a customer's own site. */}
      {!embed && (<>

      {/* 3 — Site-builder infrastructure gates (in the route on a Statamic tenant) */}
      {!showDeployPanel && (
        <div data-tour="setup-site-builder">
          <SiteBuilderReadiness tenant={tenant} className="mb-8 mt-8" />
        </div>
      )}

      {/* 4 — CMS credentials */}
      <CmsCredentialsPanel
        tenantId={tenantId}
        hasCmsWriteToken={hasCmsWriteTokenSet(tenant)}
        cmsProvider={tenant.cms?.provider ?? "mock"}
        platformWriteTokenConfigured={platformWriteTokenConfigured}
        statamicBaseUrl={tenant.cms?.statamicBaseUrl ?? null}
      />

      {/* 5 — Manual Statamic setup, folded: step 2 of the route does it all */}
      {showDeployPanel && (
        <details className="group mb-8 rounded-lg border border-neutral-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-neutral-700">
            <span aria-hidden="true" className="text-xs text-neutral-400 transition-transform group-open:rotate-90">▶</span>
            Manual setup (fallback)
            <span className="text-xs font-normal text-neutral-500">Only when Statamic is set up by hand</span>
          </summary>
          <div className="border-t border-neutral-100 p-4">
            <StatamicSetupGuide tenantId={tenantId} siteKey={tenant.snippet?.siteKey} />
          </div>
        </details>
      )}

      {/* 5a — Forge: deploy a fresh Statamic site (only when Forge is set up) */}
      {showDeployPanel && forgeIsConfigured && adminIsSuper && (
        <StatamicDeployPanel
          tenantId={tenantId}
          existingBaseUrl={tenant.cms?.statamicBaseUrl ?? undefined}
          defaultServerId={forgeDefaultServerId}
          forgeConfigured={forgeIsConfigured}
        />
      )}

      {/* 5a-bis — One-click redeploy of this tenant's Statamic instance (Ploi) */}
      {showDeployPanel && (
        <TenantCmsDeployCard
          tenantId={tenantId}
          configured={Boolean(tenant.deploy?.cmsDeployHookUrl)}
          viaPloiApi={canDeployViaPloiApi({
            tenantId,
            ploiApplicationId: tenant.deploy?.ploiApplicationId,
            statamicBaseUrl:   tenant.cms?.statamicBaseUrl,
          })}
        />
      )}

      {/* 5b — Provisioning / site initialisation (in the route on a Statamic tenant) */}
      {!showDeployPanel && (
        <div data-tour="setup-create-site">
          <CreateSitePanel
            tenantId={tenantId}
            siteInitializedAt={tenant.siteInitializedAt}
          />
        </div>
      )}

      {/* 6 — Custom domains */}
      <div data-tour="setup-domains">
        <TenantDomainsPanel
          tenantId={tenantId}
          initialDomains={initialDomains}
          vercelEnabled={isVercelConfigured()}
        />
      </div>

      </>)}

      </OtherSettings>
    </div>
  );
}

/** On a Statamic tenant the cards below the guided route fold away; elsewhere they show as before. */
function OtherSettings({ folded, embed = false, children }: { folded: boolean; embed?: boolean; children: React.ReactNode }) {
  if (!folded) return <>{children}</>;
  return (
    <details className="group rounded-xl border border-neutral-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-semibold text-neutral-800">
        <span aria-hidden="true" className="text-xs text-neutral-400 transition-transform group-open:rotate-90">▶</span>
        Other settings
        <span className="text-xs font-normal text-neutral-500">{embed ? "Avatar and design" : "Avatar, design, CMS keys, manual setup, redeploy and extra domains"}</span>
      </summary>
      <div className="border-t border-neutral-100 px-5 py-5">{children}</div>
    </details>
  );
}
