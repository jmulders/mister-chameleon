/**
 * Which enrichment stages run when the tenant has no Pipeline row for them.
 *
 * A row in tenant_pipeline_stages overrides everything. Without one, a stage
 * follows its switch on Integrations (tenant stages) or its platform setting
 * (platform stages). The runtime chain, the Pipeline page and the Integrations
 * save all read these helpers, so the page shows what really runs and a save
 * on one page cannot silently overrule the other.
 *
 * Pure: no server imports, so tests can load it.
 */

import type { TenantSettings } from "@/tenant/types";

/** Stages whose switch lives on Integrations, keyed by pipeline stage key. */
export const TENANT_STAGE_KEYS = ["openkvk", "leadinfo", "hubspot", "ga4", "seasonal"] as const;
export type TenantStageKey = (typeof TENANT_STAGE_KEYS)[number];

/** The Integrations switch for a tenant stage, with the runtime's default. */
export function tenantStageFlag(key: TenantStageKey, tenant: TenantSettings | null | undefined): boolean {
  switch (key) {
    case "openkvk":  return tenant?.enrichment?.useOpenKvK ?? false;
    case "leadinfo": return tenant?.enrichment?.useLeadinfo ?? false;
    case "hubspot":  return tenant?.crm?.useCrmEnrichment ?? false;
    case "ga4":      return tenant?.ga4?.history?.enabled ?? false;
    // Seasonal detection runs unless the tenant switched it off.
    case "seasonal": return tenant?.enrichment?.useSeasonalEvents ?? true;
  }
}

/** Platform switches the Pipeline page needs to show the effective state. */
export interface PlatformStageFlags {
  reverseGeo:  boolean;
  weather:     boolean;
  cbsLocation: boolean;
  /** Address stages: on when the platform has their key or data (env). */
  bagLocation?:     boolean;
  netbeheerEnergy?: boolean;
  epOnlineLabel?:   boolean;
}

/**
 * The address stages' platform switch, read from the environment exactly as
 * the runtime chain does (lib/enrichment/tenant-staged-enrichers.ts).
 */
export function addressStageFlags(env: Readonly<Record<string, string | undefined>>): Pick<PlatformStageFlags, "bagLocation" | "netbeheerEnergy" | "epOnlineLabel"> {
  return {
    bagLocation:     Boolean(env.BAG_API_KEY?.trim()),
    netbeheerEnergy: Boolean(env.NETBEHEER_ENERGY_ENABLED?.trim()),
    epOnlineLabel:   Boolean(env.EPONLINE_API_KEY?.trim()),
  };
}

/**
 * What a stage does without a Pipeline row. MaxMind and IPinfo are not gated
 * by a switch: they run whenever their credentials exist.
 */
export function stageFallback(
  key:      string,
  tenant:   TenantSettings | null | undefined,
  platform: PlatformStageFlags,
): boolean {
  if ((TENANT_STAGE_KEYS as readonly string[]).includes(key)) {
    return tenantStageFlag(key as TenantStageKey, tenant);
  }
  switch (key) {
    case "reverse-geo":  return platform.reverseGeo;
    case "weather":      return platform.weather;
    case "cbs-location": return platform.cbsLocation;
    case "bag-location":     return platform.bagLocation ?? false;
    case "netbeheer-energy": return platform.netbeheerEnergy ?? false;
    case "eponline-label":   return platform.epOnlineLabel ?? false;
    default:             return true;
  }
}

/** Tenant stages whose Integrations switch differs between two records. */
export function changedTenantStages(
  before: TenantSettings | null | undefined,
  after:  TenantSettings | null | undefined,
): Array<{ stageKey: TenantStageKey; enabled: boolean }> {
  return TENANT_STAGE_KEYS
    .filter((k) => tenantStageFlag(k, before) !== tenantStageFlag(k, after))
    .map((k) => ({ stageKey: k, enabled: tenantStageFlag(k, after) }));
}

/**
 * The rows a Pipeline save should keep: only stages that differ from what
 * they would do without a row (switch or position). Everything else is left
 * to the Integrations switch and the registry order.
 */
export function pipelineRowsToKeep(
  stages:   ReadonlyArray<{ stageKey: string; position: number; enabled: boolean }>,
  defaults: ReadonlyMap<string, number>,
  fallback: (stageKey: string) => boolean,
): Array<{ stageKey: string; position: number; enabled: boolean }> {
  return stages.filter((s) =>
    s.enabled !== fallback(s.stageKey) || s.position !== defaults.get(s.stageKey),
  );
}

/**
 * Apply an optional text field from a form: undefined keeps the stored value,
 * an empty string or null clears it, anything else replaces it.
 */
export function setOrClear<T extends object, K extends string>(
  obj:   T,
  key:   K,
  value: string | number | null | undefined,
): T {
  if (value === undefined) return obj;
  const next = { ...obj } as Record<string, unknown>;
  if (value === null || value === "") delete next[key];
  else next[key] = value;
  return next as T;
}
