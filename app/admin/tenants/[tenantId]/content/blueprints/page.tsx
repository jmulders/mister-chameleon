/**
 * Tenant Blueprints — Admin Page
 *
 * Marketplace view of all available blueprints for a tenant.
 * Operators can preview and activate a blueprint from here.
 *
 * Route: /admin/tenants/[tenantId]/content/blueprints
 */

import { notFound }             from "next/navigation";
import { cookies }              from "next/headers";
import { getTenantById }        from "@/tenant/server";
import { DEV_TENANT_COOKIE }    from "@/tenant/dev-tenant-cookie";
import { ALL_BLUEPRINTS }       from "@/blueprints/blueprint-registry";
import { BlueprintsClient }     from "./_components/BlueprintsClient";

interface Props {
  params: Promise<{ tenantId: string }>;
}

export default async function BlueprintsPage({ params }: Props) {
  const { tenantId } = await params;

  const tenantSettings = await getTenantById(tenantId);
  if (!tenantSettings) notFound();

  return (
    <div className="p-4 sm:p-8">
      <div data-tour="content-blueprints-intro" className="mb-6">
        <a href={`/admin/tenants/${tenantId}/setup`} className="text-xs text-neutral-500 hover:text-neutral-800">← Setup</a>
        <h1 className="mt-2 text-xl font-semibold text-neutral-900">Industry blueprints</h1>
        <p className="mt-1 text-sm text-neutral-500">
          What each blueprint sets up: pages, rules, scoring and sequences. You pick one when you initialize the site
          (Setup › Initialize the site › Industry setup). Activate one here to add it to a site that already runs.
          Existing customizations are preserved by default.
        </p>
      </div>

      <BlueprintsClient
        tenantId={tenantId}
        blueprints={ALL_BLUEPRINTS.map((b) => ({
          key:                    b.key,
          name:                   b.name,
          description:            b.description,
          longDescription:        b.longDescription ?? null,
          industry:               b.industry,
          tags:                   b.tags ?? [],
          recommendedThemePreset: b.recommendedThemePreset ?? null,
          pageCount:              b.pages.length,
          ruleCount:              b.rules.length,
          scoringRuleCount:       b.scoringRules.length,
          sequenceCount:          b.sequencePatterns.length,
          pages:                  b.pages.map((p) => ({
            slug:   p.slug,
            title:  p.title,
            blocks: p.blocks.map((blk) => blk.type),
          })),
          rules: b.rules.map((r) => ({
            label:  r.label,
            reason: r.reason,
          })),
          scoringRules: b.scoringRules.map((sr) => ({
            label:      sr.label,
            event_type: sr.event_type,
            score:      sr.score,
          })),
        }))}
      />
    </div>
  );
}
