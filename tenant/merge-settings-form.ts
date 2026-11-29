/**
 * The tenant settings form only edits three design fields. Everything else in
 * `design` (tokenOverrides, inheritHostStyle, brandLayer, defaultTokens,
 * defaultEffects, typographyOverrideEnabled, ...) is set from the Design tab
 * and never reaches the browser, so a save must carry it over from the stored
 * record. Before this, only non-empty tokenOverrides survived and every other
 * key was wiped on each settings save.
 */

import type { TenantDesignSettings } from "./types";

/** The design keys the settings form owns: these always come from the form. */
export const FORM_DESIGN_KEYS = ["theme", "primaryColor", "primaryFont"] as const;

export function mergeFormDesign(
  incoming: TenantDesignSettings,
  stored:   TenantDesignSettings | undefined,
): TenantDesignSettings {
  if (!stored) return incoming;

  const kept: Record<string, unknown> = { ...stored };
  // Form-owned keys follow the form, including a cleared colour or font.
  for (const key of FORM_DESIGN_KEYS) delete kept[key];

  return { ...(kept as Partial<TenantDesignSettings>), ...incoming } as TenantDesignSettings;
}

/**
 * Optional top-level keys the settings form owns. The form omits them when
 * empty, so a missing key means "cleared" and must not fall back to stored.
 */
export const FORM_OPTIONAL_TOP_KEYS = [
  "name", "slug", "primaryDomain", "additionalDomains", "timezone", "languages",
] as const;

/**
 * The settings form sends only the fields it shows. Everything else on the
 * record (snippet incl. the site key and allowed origins, ga4, gtm, enrichment,
 * crm, customAttributes, branding, scenario settings, ...) is managed on other
 * admin pages and must survive a settings save. Before this the action wrote
 * `...incoming` alone, so one save wiped all of it.
 */
export function keepStoredTopLevel<T extends object>(incoming: T, stored: T | null | undefined): T {
  if (!stored) return incoming;
  const kept: Record<string, unknown> = { ...(stored as Record<string, unknown>) };
  for (const key of FORM_OPTIONAL_TOP_KEYS) delete kept[key];
  return { ...kept, ...incoming } as T;
}
