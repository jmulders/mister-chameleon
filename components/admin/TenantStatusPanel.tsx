/**
 * TenantStatusPanel
 *
 * The "At a glance" block on a tenant's overview: how this site is set up
 * right now, one row per setting, each linking to the page that changes it.
 * Below it, folded away, what the tenant's package includes.
 *
 * It used to also list every theme preset, every content block, the page
 * templates and block categories. Those are the same for every tenant on a
 * package, and several rows were wrong (Statamic always "Not configured",
 * "6 of 3" adaptive slots). Only what says something about this tenant stays
 * open; the package reference sits in a <details>.
 *
 * Server-safe: no hooks, no handlers. The page passes in the personalization
 * counts it reads, so this component does no I/O.
 */

import Link                                from "next/link";
import { cn }                              from "@/lib/utils";
import { Badge }                           from "@/components/ui/Badge";
import { Card }                            from "@/components/ui/Card";
import { getPackageDefinition, getPackageOption } from "@/tenant";
import { normalizeTenant }                 from "@/tenant/normalize";
import type { TenantSettings }             from "@/tenant";
import {
  CONTENT_BLOCK_DISPLAY, CONTEXT_BLOCK_DISPLAY, INTERNAL_BLOCK, PACKAGE_DISPLAY,
  SELECTABLE_BLOCK_COUNT, describeAdaptiveSlots, describeAi, describeCms,
  describeFeature, describePersonalization, limitDisplay, themeLabel,
  type Status, type TenantPersonalizationSummary,
} from "./tenant-status";

export type { TenantPersonalizationSummary } from "./tenant-status";

// ── Atoms ─────────────────────────────────────────────────────────────────────

function Row({ label, href, status }: { label: string; href: string; status: Status }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-neutral-100 py-2.5">
      <Link href={href} className="w-32 shrink-0 pt-px text-xs font-medium text-neutral-500 hover:text-brand-600 hover:underline">
        {label}
      </Link>
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5 text-right">
        <span className="text-sm text-neutral-900">{status.value}</span>
        {status.sub && <span className="text-xs text-neutral-400">{status.sub}</span>}
        {status.badge && <Badge variant={status.badge.variant} size="sm">{status.badge.text}</Badge>}
      </div>
    </div>
  );
}

function Included({ label, on }: { label: string; on: boolean }) {
  return (
    <li className={cn("flex items-center gap-1.5 text-xs", on ? "text-neutral-700" : "text-neutral-400")}>
      <span aria-hidden className={on ? "text-success-600" : "text-neutral-300"}>{on ? "✓" : "✗"}</span>
      {label}
    </li>
  );
}

function SubHeading({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 text-xs font-semibold text-neutral-500">{children}</p>;
}

// ── Main component ────────────────────────────────────────────────────────────

export function TenantStatusPanel({
  tenant: rawTenant,
  personalization,
}: {
  tenant:           TenantSettings;
  personalization?: TenantPersonalizationSummary;
}) {
  // Normalize at the component boundary so all nested fields are present
  // regardless of partial JSONB rows in the database.
  const tenant = normalizeTenant(rawTenant);
  const pkg    = getPackageDefinition(tenant.packageKey);
  const opt    = getPackageOption(tenant.packageKey);
  const base   = `/admin/tenants/${tenant.tenantId}`;
  const pkgName = PACKAGE_DISPLAY[tenant.packageKey];
  const pkgBlocks = pkg.allowedBlocks.content.filter((k) => k !== INTERNAL_BLOCK);

  const theme: Status = {
    value: themeLabel(tenant.design?.theme),
    sub:   tenant.design?.primaryColor ? `colour ${tenant.design.primaryColor}` : undefined,
  };

  return (
    <Card padding="md" shadow="sm">
      <div className="grid gap-x-10 sm:grid-cols-2">
        <Row label="CMS"             href={`${base}/content`}                     status={describeCms(tenant)} />
        <Row label="Personalization" href={`${base}/rules`}                       status={describePersonalization(personalization)} />
        <Row label="Adaptive slots"  href={`${base}/personalization/blocks`}      status={describeAdaptiveSlots(tenant)} />
        <Row label="AI"              href={`${base}/personalization/ai`}          status={describeAi(tenant)} />
        <Row label="Experiments"     href={`${base}/personalization/experiments`} status={describeFeature(pkg.allowedFeatures.experiments, tenant.features?.experiments)} />
        <Row label="Analytics"       href={`${base}/settings`}                    status={describeFeature(pkg.allowedFeatures.analytics, tenant.features?.analytics)} />
        <Row label="Theme"           href={`${base}/design`}                      status={theme} />
        <Row label="Package"         href={`${base}/billing`}                     status={{ value: pkgName }} />
      </div>

      <details className="group mt-4">
        <summary className="cursor-pointer select-none text-xs font-medium text-brand-600 hover:underline">
          What&apos;s in the {pkgName} package
        </summary>
        <div className="mt-3 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="mb-2 text-xs text-neutral-500">{pkg.shortDescription}</p>
            <ul className="space-y-1">
              {opt.highlights.map((h, i) => <Included key={i} label={h} on />)}
            </ul>
          </div>

          <div className="space-y-4">
            <div>
              <SubHeading>Features</SubHeading>
              <ul className="space-y-1">
                <Included label="A/B experiments"   on={pkg.allowedFeatures.experiments} />
                <Included label="AI decision layer" on={pkg.allowedFeatures.ai} />
                <Included label="Analytics"         on={pkg.allowedFeatures.analytics} />
              </ul>
            </div>
            <div>
              <SubHeading>Limits</SubHeading>
              <dl className="space-y-1 text-xs">
                {([
                  ["Sites",                  limitDisplay(pkg.limits.maxSites, "1")],
                  ["Concurrent experiments", limitDisplay(pkg.limits.maxExperiments)],
                  ["Variants per slot",      limitDisplay(pkg.limits.maxVariantsPerSlot)],
                  ["Theme presets",          `${pkg.allowedThemes.length}`],
                ] as const).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-neutral-500">{k}</dt>
                    <dd className="font-medium text-neutral-800">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div>
              <SubHeading>Adaptive slots</SubHeading>
              <p className="text-xs text-neutral-700">
                {pkg.allowedBlocks.context.map((k) => CONTEXT_BLOCK_DISPLAY[k] ?? k).join(", ")}
              </p>
            </div>
          </div>

          <div>
            <SubHeading>
              Content blocks ({pkgBlocks.length} of {SELECTABLE_BLOCK_COUNT})
            </SubHeading>
            <p className="text-xs leading-relaxed text-neutral-700">
              {pkgBlocks.map((k) => CONTENT_BLOCK_DISPLAY[k] ?? k).join(", ")}
            </p>
          </div>
        </div>
      </details>
    </Card>
  );
}
