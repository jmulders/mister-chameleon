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
