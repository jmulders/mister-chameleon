/**
 * What the tenant's house style is now, for the Setup page: the preset its look
 * came from, and the logos and favicon the site shows.
 *
 * Logos follow the chrome's order: the tenant's own logos (Design › Layout ›
 * Branding logos) win, then the CMS site settings. The favicon only lives in
 * the CMS site settings. A CMS that cannot be read leaves those fields empty;
 * the Setup page still renders.
 */

import { createCMSProvider } from "@/cms/providers/create-cms-provider";
import { normalizeTenant } from "@/tenant/normalize";
import { findActiveDesignPreset, designPresetHref } from "@/tenant/design-presets-gallery";
import type { TenantSettings } from "@/tenant/server";

export interface HouseStyleAsset {
  readonly url: string;
  readonly alt: string | null;
  /** Where it is set: the tenant's branding logos, or the CMS site settings. */
  readonly source: "design" | "cms";
}

export interface HouseStyleSummary {
  /** The applied gallery preset, or null for an own look. */
  readonly preset: {
    readonly id: string;
    readonly name: string;
    readonly swatch: readonly string[];
    readonly href: string;
  } | null;
  readonly logo: HouseStyleAsset | null;
  readonly logoDark: HouseStyleAsset | null;
  readonly favicon: HouseStyleAsset | null;
}

const CMS_TIMEOUT_MS = 4000;

type CmsSettings = {
  logo?: { url?: string | null; alt?: string | null } | null;
  logoDark?: { url?: string | null; alt?: string | null } | null;
  faviconUrl?: string | null;
};

async function readCmsSettings(tenant: TenantSettings): Promise<CmsSettings | null> {
  const provider = tenant.cms?.provider;
  if (!provider || provider === "mock") return null;
  try {
    const normalized = normalizeTenant(tenant);
    const cms = createCMSProvider(normalized.cms, tenant.tenantId);
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), CMS_TIMEOUT_MS));
    return (await Promise.race([cms.getSiteSettings(), timeout])) as CmsSettings | null;
  } catch {
    return null;
  }
}

function asset(url: string | null | undefined, alt: string | null | undefined, source: HouseStyleAsset["source"]): HouseStyleAsset | null {
  const u = url?.trim();
  return u ? { url: u, alt: alt?.trim() || null, source } : null;
}

export async function getHouseStyleSummary(tenant: TenantSettings): Promise<HouseStyleSummary> {
  const found = findActiveDesignPreset(tenant.design);
  const preset = found
    ? {
        id: found.id,
        name: found.name,
        swatch: [found.swatch.primary, found.swatch.accent, found.swatch.background, found.swatch.foreground],
        href: designPresetHref(tenant.tenantId, found.id),
      }
    : null;

  const branding = tenant.branding;
  const ownLogo = asset(branding?.logo?.url, branding?.logo?.alt, "design");
  const ownLogoDark = asset(branding?.logoDark?.url, branding?.logoDark?.alt, "design");
  // The favicon is always a CMS setting, so the CMS is read either way.
  const cms = await readCmsSettings(tenant);

  return {
    preset,
    logo: ownLogo ?? asset(cms?.logo?.url, cms?.logo?.alt, "cms"),
    logoDark: ownLogoDark ?? asset(cms?.logoDark?.url, cms?.logoDark?.alt, "cms"),
    favicon: asset(cms?.faviconUrl, null, "cms"),
  };
}
