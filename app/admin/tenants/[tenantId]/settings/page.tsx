/**
 * Admin — Tenant Settings
 *
 * Full interactive settings editor for a tenant.  Covers:
 *
 *   • Identity        — display name, slug, primary domain
 *   • Package         — starter / growth / pro tier selection (super-admin only)
 *   • CMS config      — provider, project ID, dataset
 *   • AI config       — live + shadow AI provider, model, API key (write-only)
 *   • Features        — analytics, personalisation, A/B, AI decisions
 *   • Blocks config   — block-level feature flags
 *
 * ─── Package field access control ────────────────────────────────────────────
 *
 *   The Package selector directly writes packageKey to TenantSettings, which
 *   bypasses billing entirely.  It must only be editable by super-admins.
 *   Tenant-admin users see a read-only plan indicator with a link to the
 *   Billing page where they can manage their Stripe subscription.
 *
 * ─── Secret handling ─────────────────────────────────────────────────────────
 *
 *   API key values are stripped before crossing the server→client boundary.
 *   Boolean presence flags (hasLiveKey, hasShadowKey, hasCmsWriteToken) are
 *   passed instead so the form can show "key configured" hints without ever
 *   seeing the raw value.
 */

import { notFound }      from "next/navigation";
import { getTenantById } from "@/tenant/server";
import {
  getRequiredAdminSession,
  isSuperAdmin,
} from "@/lib/admin-auth/authorization";
import { TenantSettingsForm }  from "../TenantSettingsForm";
import { DeleteTenantPanel }   from "../_components/DeleteTenantPanel";
import { RetentionPolicyPanel } from "../_components/RetentionPolicyPanel";
import { getRetentionPolicyAction, setRetentionPolicyAction } from "./retention-actions";
import { SelfServiceToggle } from "../_components/SelfServiceToggle";
import { getSelfServiceEnabledAction, setSelfServiceEnabledAction } from "./self-service-actions";
import { AdvertiserModeToggle } from "../_components/AdvertiserModeToggle";
import { setAdvertiserRoleAction } from "../ads/actions";
import type { TenantSettings } from "@/tenant/server";
import { getEffectivePlan }    from "@/billing/plan-enforcement";

// ── Secret-field security ─────────────────────────────────────────────────────

interface ExistingKeys {
  hasLiveKey:       boolean;
  hasShadowKey:     boolean;
  hasCmsWriteToken: boolean;
}

function recordExistingKeys(tenant: TenantSettings): ExistingKeys {
  return {
    hasLiveKey:       Boolean(tenant.ai?.liveProvider?.apiKey),
    hasShadowKey:     Boolean(tenant.ai?.shadowProvider?.apiKey),
    hasCmsWriteToken: Boolean(tenant.cms?.writeToken),
  };
}

function stripSecrets(tenant: TenantSettings): TenantSettings {
  return {
    ...tenant,
    ai: {
      ...tenant.ai,
      liveProvider: tenant.ai?.liveProvider
        ? { ...tenant.ai.liveProvider, apiKey: undefined }
        : undefined,
      shadowProvider: tenant.ai?.shadowProvider
        ? { ...tenant.ai.shadowProvider, apiKey: undefined }
        : undefined,
    },
    cms: {
      ...tenant.cms,
      writeToken: undefined,
    },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

// ── Page-level group heading ──────────────────────────────────────────────────
// Segments the settings surface into a few scannable clusters. Layout only —
// each panel keeps its own card + title; this just labels the groups above them.

function GroupHeading({
  title, description, divider,
}: {
  title: string;
  description?: string;
  divider?: boolean;
}) {
  return (
    <div className={divider ? "mt-10 border-t border-neutral-200 pt-6" : ""}>
      <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">{title}</h2>
      {description && <p className="mt-1 text-xs text-neutral-400">{description}</p>}
    </div>
  );
}

export default async function TenantSettingsPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;

  // Resolve super-admin status so the form can gate the Package selector.
  // getRequiredAdminSession() is safe to call here — the parent layout already
  // verified the session exists and has access to this tenant.
  const session       = await getRequiredAdminSession();
  const adminIsSuper  = isSuperAdmin(session);

  const [tenant, effectivePlan, retentionPolicy, selfServiceEnabled] = await Promise.all([
    getTenantById(tenantId),
    getEffectivePlan(tenantId),
    getRetentionPolicyAction(tenantId),
    getSelfServiceEnabledAction(tenantId),
  ]);
  if (!tenant) notFound();

  const boundSetRetention   = setRetentionPolicyAction.bind(null, tenantId);
  const boundSetSelfService = setSelfServiceEnabledAction.bind(null, tenantId);
  const boundSetAdvertiser  = setAdvertiserRoleAction.bind(null, tenantId);

  const existingKeys = recordExistingKeys(tenant);
  const safeTenant   = stripSecrets(tenant);

  return (
    <div className="p-4 sm:p-8">

      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-neutral-900">Settings</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Configure this tenant&apos;s identity, CMS connection, AI providers,
          feature flags, and the <strong>plan-gated block entitlements</strong>
          {" "}(which block types this package allows, distinct from the
          Adaptive blocks catalogue under Personalization).
        </p>
      </div>

      {/* Jump to a section: the page is long. */}
      <nav aria-label="Settings sections" className="sticky top-0 z-20 -mx-4 mb-4 flex flex-wrap gap-1.5 border-b border-neutral-200 bg-white/95 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8">
        {[
          ["settings-identity", "Identity"],
          ["settings-package", "Package"],
          ["settings-ai-settings", "AI"],
          ["settings-cms-settings", "CMS"],
          ...(tenant.cms?.provider === "statamic" ? [["settings-languages", "Languages"]] : []),
          ["settings-design", "Design"],
          ["settings-allowed-blocks", "Blocks"],
          ["settings-features", "Features"],
          ["settings-access", "Access"],
          ["settings-data", "Data"],
          ...(adminIsSuper ? [["settings-danger", "Danger zone"]] : []),
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="rounded-full border border-neutral-200 px-2.5 py-1 text-xs text-neutral-600 hover:border-neutral-300 hover:bg-neutral-50">
            {label}
          </a>
        ))}
      </nav>

      {/* ── Group: Configuration ──────────────────────────────────────────── */}
      <GroupHeading
        title="Configuration"
        description="Identity, package, AI, CMS, features, and block entitlements."
      />
      <div className="mt-4">
        <TenantSettingsForm
          tenant={safeTenant}
          existingKeys={existingKeys}
          isSuperAdmin={adminIsSuper}
          planFeatures={{
            aiDecisioning: effectivePlan.features.aiPersonalization,
            abExperiments: true,
          }}
        />
      </div>

      {/* ── Group: Access ─────────────────────────────────────────────────── */}
      <div id="settings-access" className="scroll-mt-20" />
      <GroupHeading
        title="Access"
        description="Let the tenant manage their own workspace."
        divider
      />
      <div data-tour="settings-self-service" className="mt-4">
        <SelfServiceToggle
          initialEnabled={selfServiceEnabled}
          setEnabledAction={boundSetSelfService}
        />
      </div>

      {/* Advertiser mode: super-admin only. It changes the nav and the billing
          mode, and a non-advertiser has no Ads link to reach the switch there. */}
      {adminIsSuper && (
        <div data-tour="settings-advertiser-mode" className="mt-4">
          <AdvertiserModeToggle
            tenantId={tenant.tenantId}
            initialEnabled={tenant.tenantRole === "advertiser"}
            setEnabledAction={boundSetAdvertiser}
          />
        </div>
      )}

      {/* ── Group: Data & lifecycle ───────────────────────────────────────── */}
      <div id="settings-data" className="scroll-mt-20" />
      <GroupHeading
        title="Data & lifecycle"
        description="Retention after termination, and destructive actions."
        divider
      />
      <div data-tour="settings-retention" className="mt-4">
        <RetentionPolicyPanel
          initialPolicy={retentionPolicy}
          setAction={boundSetRetention}
        />
      </div>

      {/* Danger zone — super-admin only */}
      {adminIsSuper && (
        <div id="settings-danger" className="mt-6 scroll-mt-20">
          <DeleteTenantPanel
            tenantId={tenant.tenantId}
            tenantName={tenant.name ?? ""}
          />
        </div>
      )}

    </div>
  );
}
