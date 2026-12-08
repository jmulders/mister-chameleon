"use server";

/**
 * Tenant Integrations — Server Actions
 *
 * Persists ALL tenant-level integration settings across the five integration
 * domains: CMS, CRM, AI, Enrichment, Domains.
 *
 * ─── Two-layer model ──────────────────────────────────────────────────────────
 *
 *   Platform layer (/admin/platform/integrations):
 *     Stores API keys / tokens and infrastructure defaults (projectId, region,
 *     etc.) that apply to all tenants.  Contains only secrets + optional defaults.
 *
 *   Tenant layer (these actions):
 *     Stores usage config — which integrations are active for this tenant,
 *     per-tenant provider overrides, and behavior flags.
 *     Contains NO secrets (the sole exception: cms.writeToken is a per-tenant
 *     CMS write credential managed by saveCmsCredentialsAction, not here).
 *
 * ─── Secret preservation ──────────────────────────────────────────────────────
 *
 *   These actions never accept secret fields (API keys, write tokens).
 *   All actions re-read the stored record before saving so that secrets in the
 *   stored JSONB row (e.g. cms.writeToken, ai.*.apiKey) are always preserved
 *   through the merge — they cannot be lost by an integrations page save.
 */

import { revalidatePath }  from "next/cache";
import { getTenantById, saveTenant } from "@/tenant/server";
import type {
  CMSProviderName,
  TenantAiProviderName,
  TenantCrmSettings,
  TenantEnrichmentSettings,
  TenantDomainsSettings,
  TenantGa4Settings,
  TenantLeadinfoSettings,
} from "@/tenant/types";
import { createClient } from "@supabase/supabase-js";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { isSuperAdmin } from "@/lib/admin-auth/authorization";
import { changedTenantStages, setOrClear } from "@/lib/enrichment/stage-fallbacks";
import { logger } from "@/lib/logger";

// ── Result type ───────────────────────────────────────────────────────────────

export type SaveIntegrationsResult =
  | { ok: true }
  | { ok: false; error: string };

// ── Input shape ───────────────────────────────────────────────────────────────

/**
 * Optional text fields follow one rule (setOrClear): undefined keeps the
 * stored value, an empty string or null clears it, anything else replaces it.
 * Before, a blank field was sent as undefined, so emptying a field never
 * cleared it while the page said "saved".
 *
 * The payload sent from the client component to save all integration settings
 * for a tenant in a single server action call.
 *
 * ─── What is NOT included ──────────────────────────────────────────────────────
 *
 *   Secrets are excluded by design:
 *     cms.writeToken                     — managed by saveCmsCredentialsAction
 *     ai.liveProvider.apiKey             — managed by saveTenantAction (TenantSettingsForm)
 *     ai.shadowProvider.apiKey           — same as above
 *     ga4.tracking.apiSecret             — preserved server-side via re-read-merge
 *     ga4.history.serviceAccountJson     — preserved server-side via re-read-merge
 *
 *   Platform-level credentials (HubSpot token, MaxMind key, Vercel token, AI keys)
 *   are managed at /admin/platform/integrations/*.
 */
export interface TenantIntegrationsPayload {
  /** CMS provider selection and non-secret per-tenant overrides. */
  cms: {
    provider:         CMSProviderName;
    projectId?:       string;
    dataset?:         string;
    storyblokRegion?:   string;
    storyblokVersion?:  string;
    statamicBaseUrl?:   string;
  };
  /** CRM usage flags — whether HubSpot enrichment is active for this tenant. Merged onto the stored value. */
  crm: Partial<TenantCrmSettings>;
  /** AI decision layer config — mode, provider selection, model, threshold. null clears. */
  ai: {
    mode:                 "disabled" | "shadow" | "live";
    confidenceThreshold?: number | null;
    liveProvider?: {
      name:   TenantAiProviderName;
      model?: string;
    } | null;
    shadowProvider?: {
      name:   TenantAiProviderName;
      model?: string;
    } | null;
  };
  /**
   * Enrichment flags, merged onto the stored value so flags this page does not
   * show (such as the licence gate epLabelDisplayAllowed) survive a save.
   */
  enrichment: Partial<TenantEnrichmentSettings>;
  /** Vercel deployment mapping. Merged onto the stored value. */
  domains?: Partial<TenantDomainsSettings>;
  /**
   * Leadinfo client-side enrichment settings.
   *
   * `siteToken` is a non-secret public identifier — safe to include here.
   * No server-side secrets involved.
   */
  leadinfo?: {
    enabled:          boolean;
    siteToken?:       string;
    pushToDataLayer?: boolean;
    storeInContext?:  boolean;
  };
  /** Google Tag Manager container ID, e.g. "GTM-ABC1234". */
  gtm?: {
    containerId?: string;
  };
  /**
   * GA4 integration settings — tracking (event send) and Analytics History.
   *
   * Secrets (`apiSecret`, `serviceAccountJson`) are NOT included here.
   * They are accepted separately via `saveGa4TrackingSecretAction` and
   * `saveGa4HistorySecretAction`, or preserved automatically by the
   * save action via re-read-merge.
   */
  ga4?: {
    tracking?: {
      enabled:            boolean;
      measurementId?:     string;
      sendMode?:          "off" | "client" | "server";
      visitorIdParamName?: string;
      /** New API secret value — send only when the operator enters a new one. */
      apiSecret?:         string;
    };
    history?: {
      enabled:              boolean;
      propertyId?:          string;
      visitorIdDimension?:  string;
      lookbackDays?:        number | null;
      cacheTtlMinutes?:     number | null;
      /** New service account JSON — send only when the operator pastes a new one. */
      serviceAccountJson?:  string;
    };
  };
}

// ── Action ────────────────────────────────────────────────────────────────────

/**
 * Save all tenant integration settings in one round-trip.
 *
 * Merges the payload on top of the stored record, preserving all secret fields
 * (writeToken, AI API keys, etc.) that are not part of the payload.
 *
 * @param tenantId  The tenant to update.
 * @param payload   Integration settings to persist (no secrets).
 */
export async function saveTenantIntegrationsAction(
  tenantId: string,
  payload:  TenantIntegrationsPayload,
): Promise<SaveIntegrationsResult> {
  const session = await requireTenantAction(tenantId);

  const stored = await getTenantById(tenantId);

  if (!stored) {
    return { ok: false, error: `Tenant "${tenantId}" not found.` };
  }

  // Which CMS the platform talks to, and where, is the platform's call: the
  // platform sends its Statamic key to that address (page renders, search,
  // Initialize site). A tenant admin pointing it at their own server would
  // receive the key, which can write to every tenant's CMS.
  const superAdmin = isSuperAdmin(session);
  if (!superAdmin && (
    payload.cms.provider !== stored.cms?.provider ||
    (payload.cms.statamicBaseUrl !== undefined && (payload.cms.statamicBaseUrl || undefined) !== (stored.cms?.statamicBaseUrl || undefined))
  )) {
    return { ok: false, error: "Only a platform admin can change the CMS provider or its address." };
  }

  // ── CMS: merge non-secret fields, preserve writeToken ──────────────────────
  let cms = { ...stored.cms, provider: payload.cms.provider };
  cms = setOrClear(cms, "projectId",        payload.cms.projectId);
  cms = setOrClear(cms, "dataset",          payload.cms.dataset);
  cms = setOrClear(cms, "storyblokRegion",  payload.cms.storyblokRegion);
  cms = setOrClear(cms, "storyblokVersion", payload.cms.storyblokVersion);
  cms = setOrClear(cms, "statamicBaseUrl",  payload.cms.statamicBaseUrl);
  // writeToken is NOT touched here — preserved from stored.cms

  // ── AI: merge non-secret fields, preserve per-tenant API keys ─────────────
  // A provider set to null ("use platform default") is removed; a stored
  // apiKey is kept when only name or model change.
  const mergeProvider = (
    next:   { name: TenantAiProviderName; model?: string } | null | undefined,
    before: { name: TenantAiProviderName; model?: string; apiKey?: string } | undefined,
  ) => {
    if (next === undefined) return before;
    if (next === null) return undefined;
    return setOrClear({ ...before, name: next.name }, "model", next.model);
  };
  const liveProvider   = mergeProvider(payload.ai.liveProvider,   stored.ai?.liveProvider);
  const shadowProvider = mergeProvider(payload.ai.shadowProvider, stored.ai?.shadowProvider);

  const aiDraft: Record<string, unknown> = setOrClear(
    { ...stored.ai, mode: payload.ai.mode } as Record<string, unknown>,
    "confidenceThreshold",
    payload.ai.confidenceThreshold,
  );
  delete aiDraft.liveProvider;
  delete aiDraft.shadowProvider;
  if (liveProvider)   aiDraft.liveProvider   = liveProvider;
  if (shadowProvider) aiDraft.shadowProvider = shadowProvider;
  const ai = aiDraft as unknown as NonNullable<typeof stored.ai>;

  // ── Leadinfo: merge all fields (no secrets involved) ─────────────────────────
  let leadinfo: TenantLeadinfoSettings | undefined = stored.leadinfo;

  if (payload.leadinfo !== undefined) {
    leadinfo = setOrClear({
      ...stored.leadinfo,
      enabled:         payload.leadinfo.enabled,
      ...(payload.leadinfo.pushToDataLayer !== undefined ? { pushToDataLayer: payload.leadinfo.pushToDataLayer } : {}),
      ...(payload.leadinfo.storeInContext  !== undefined ? { storeInContext:  payload.leadinfo.storeInContext  } : {}),
    }, "siteToken", payload.leadinfo.siteToken);
  }

  // ── GA4: merge non-secret fields, preserve apiSecret + serviceAccountJson ──
  let ga4: TenantGa4Settings | undefined = stored.ga4;

  if (payload.ga4) {
    const trackingPayload = payload.ga4.tracking;
    const historyPayload  = payload.ga4.history;

    const tracking = trackingPayload
      ? setOrClear(setOrClear({
          // Preserve existing stored apiSecret; only replace when a new one is sent.
          ...stored.ga4?.tracking,
          enabled:            trackingPayload.enabled,
          ...(trackingPayload.sendMode          !== undefined ? { sendMode:           trackingPayload.sendMode          } : {}),
          // Only overwrite the stored secret when a new non-empty value is provided.
          ...(trackingPayload.apiSecret && trackingPayload.apiSecret.trim().length > 0
            ? { apiSecret: trackingPayload.apiSecret.trim() }
            : {}),
        }, "measurementId", trackingPayload.measurementId), "visitorIdParamName", trackingPayload.visitorIdParamName)
      : stored.ga4?.tracking;

    let history = historyPayload
      ? {
          // Preserve existing stored serviceAccountJson; only replace when a new one is sent.
          ...stored.ga4?.history,
          enabled:             historyPayload.enabled,
          // Only overwrite when a new non-empty value is provided.
          ...(historyPayload.serviceAccountJson && historyPayload.serviceAccountJson.trim().length > 0
            ? { serviceAccountJson: historyPayload.serviceAccountJson.trim() }
            : {}),
        }
      : stored.ga4?.history;
    if (history && historyPayload) {
      history = setOrClear(history, "propertyId",         historyPayload.propertyId);
      history = setOrClear(history, "visitorIdDimension", historyPayload.visitorIdDimension);
      history = setOrClear(history, "lookbackDays",       historyPayload.lookbackDays);
      history = setOrClear(history, "cacheTtlMinutes",    historyPayload.cacheTtlMinutes);
    }

    ga4 = {
      ...(tracking ? { tracking } : {}),
      ...(history  ? { history  } : {}),
    };
  }

  // ── Assemble the updated record ────────────────────────────────────────────
  const updated = {
    ...stored,
    cms,
    ai,
    // Merged, so flags this page does not show survive a save (epLabelDisplayAllowed
    // is the legal licence gate for showing raw energy labels).
    crm:        { enabled: false, useCrmEnrichment: false, ...stored.crm, ...payload.crm } as TenantCrmSettings,
    enrichment: setOrClear(
      { enabled: false, useGeoEnrichment: false, ...stored.enrichment, ...payload.enrichment } as TenantEnrichmentSettings,
      "testIpAddress",
      payload.enrichment.testIpAddress,
    ),
    ...(payload.domains !== undefined || stored.domains !== undefined
      ? { domains: { ...stored.domains, ...payload.domains } as TenantDomainsSettings }
      : {}),
    ...(leadinfo !== undefined ? { leadinfo } : {}),
    ...(ga4      !== undefined ? { ga4      } : {}),
    ...(payload.gtm !== undefined
      ? { gtm: { containerId: payload.gtm.containerId?.trim() || undefined } }
      : (stored.gtm ? { gtm: stored.gtm } : {})),
  };

  const result = await saveTenant(updated);

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  // A Pipeline row overrides the Integrations switch. When a switch changes
  // here, carry the change into an existing row, so the switch the admin just
  // flipped is the one that runs.
  const changed = changedTenantStages(stored, updated);
  if (changed.length > 0) {
    try {
      const db = createClient(
        process.env["NEXT_PUBLIC_SUPABASE_URL"]!,
        process.env["SUPABASE_SERVICE_ROLE_KEY"]!,
        { auth: { persistSession: false } },
      );
      for (const c of changed) {
        const { error } = await db
          .from("tenant_pipeline_stages")
          .update({ enabled: c.enabled, updated_at: new Date().toISOString() })
          .eq("tenant_id", tenantId)
          .eq("stage_key", c.stageKey);
        if (error && error.code !== "42P01") throw new Error(error.message);
      }
    } catch (err) {
      logger.warn("[integrations] pipeline override not updated", {
        tenantId, error: err instanceof Error ? err.message : String(err),
      });
      return {
        ok: false,
        error: "Settings saved, but a stage override on the Pipeline page could not be updated. Check the Pipeline page.",
      };
    }
    revalidatePath(`/admin/tenants/${tenantId}/integrations/pipeline`);
  }

  // Revalidate relevant pages so the next visit is fresh.
  revalidatePath(`/admin/tenants/${tenantId}`);
  revalidatePath(`/admin/tenants/${tenantId}/integrations`);
  revalidatePath(`/admin/tenants/${tenantId}/content`);

  return { ok: true };
}
