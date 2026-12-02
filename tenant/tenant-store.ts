/**
 * Tenant Store — Supabase-backed
 *
 * Supabase implementation of the tenant settings store.
 * Replaces the original fs/promises + JSON file backend so the platform
 * runs safely on Vercel and any other serverless environment with a
 * read-only filesystem.
 *
 * ─── Storage ──────────────────────────────────────────────────────────────────
 *
 *   Data is persisted in the `tenant_settings` Supabase table.
 *   Each row carries the full TenantSettings object as JSONB under the
 *   `settings` column, keyed by `tenant_id`.
 *
 *   SQL schema:
 *     supabase/migrations/20240101000009_create_tenant_settings.sql
 *
 * ─── Validation and enforcement ───────────────────────────────────────────────
 *
 *   saveTenant applies two passes before writing (identical to the previous
 *   file-backed implementation):
 *
 *   1. validateTenantSettings — structural check (field types, known enum
 *      values).  Rejects with an error if the shape is invalid.
 *
 *   2. enforcePackageLimits — clamps the validated settings to the package's
 *      allow-lists.  Never rejects; returns a normalized copy plus violation
 *      strings surfaced as warnings.
 *
 *   The persisted object is always the normalized, package-compliant copy.
 *
 * ─── Domain and slug lookups ──────────────────────────────────────────────────
 *
 *   getTenantByDomain and getTenantBySlug fetch all tenant rows and filter
 *   in application code.  This is efficient for the expected tenant count
 *   (< 100 rows) and avoids complex JSONB query operators.
 *
 * ─── API summary ──────────────────────────────────────────────────────────────
 *
 *   getAllTenants()             → Promise<TenantSettings[]>
 *   getTenantById(id)          → Promise<TenantSettings | null>
 *   getTenantByDomain(host)    → Promise<TenantSettings | null>
 *   getTenantBySlug(slug)      → Promise<TenantSettings | null>
 *   saveTenant(tenant)         → Promise<StoreResult<TenantSettings>>  (upsert)
 *   createTenant(tenant)       → Promise<StoreResult<TenantSettings>>  (insert only)
 *
 * ─── Error handling ───────────────────────────────────────────────────────────
 *
 *   All public functions return `StoreResult<T>` rather than throwing.
 *   Supabase errors are caught internally and surfaced as `{ ok: false, error }`.
 *   Callers can use `result.ok` to branch without a try/catch.
 */

import "server-only";

import { unstable_cache, revalidateTag } from "next/cache";
import { forgetRememberedReads, noteFailedRead, rememberedRead } from "@/lib/cache/remembered-read";
import type {
  TenantSettings,
  PackageKey,
  TenantFeatures,
  TenantBlocks,
  TenantAiSettings,
  TenantCmsSettings,
  TenantDesignSettings,
  ContextBlockKey,
  ContentBlockKey,
  ThemeKey,
  CMSProviderName,
} from "./types";
import { enforcePackageLimits }  from "./package-enforcement";
import { DESIGN_PRESETS }        from "./design-theme";
import { getDb, isNetworkError } from "@/data/db";
import { lookupDomainByHostname } from "./domain-store";
import { logger }                from "@/lib/logger";
import { generateSiteKey }       from "@/lib/snippet/generate-site-key";

// ── Typed query helpers ───────────────────────────────────────────────────────
//
// Same workaround as data/repositories — the hand-authored Database type lacks
// the `PostgrestVersion` discriminant, causing `.select()` to return `never[]`
// in strict mode.  Cast the result to the known Row shape immediately.

type SelectResult<T> = { data: T[] | null; error: { message: string } | null };
type SingleResult<T> = { data: T | null;   error: { message: string } | null };

function asRows<T>(result: unknown): SelectResult<T>  { return result as SelectResult<T>;  }
function asSingle<T>(result: unknown): SingleResult<T> { return result as SingleResult<T>; }

// ── Store result ──────────────────────────────────────────────────────────────

/**
 * Discriminated union returned by all mutating store operations.
 *
 *   ok: true  — the operation succeeded; `data` carries the saved tenant.
 *               `warnings` is present when enforcePackageLimits adjusted any
 *               values to conform to the package — non-empty means the
 *               persisted settings differ from what was submitted.
 *
 *   ok: false — the operation failed; `error` is a human-readable reason.
 *
 * Callers should branch on `result.ok` rather than catching exceptions.
 */
export type StoreResult<T> =
  | { ok: true;  data: T; warnings?: string[] }
  | { ok: false; error: string };

// ── Allowed value sets ────────────────────────────────────────────────────────
// Used in validateTenantSettings — mirrors the union types in types.ts without
// importing them as values (they are type-only).
//
// VALID_THEME_KEYS is derived from DESIGN_PRESETS — the platform's single
// source of truth for available themes.  Adding a new theme to DESIGN_PRESETS
// automatically makes it valid in the save path without a separate update here.

const VALID_PACKAGE_KEYS       = new Set<PackageKey>(["starter", "growth", "pro"]);
const VALID_AI_MODES           = new Set(["disabled", "shadow", "live"]);
const VALID_AI_PROVIDER_NAMES  = new Set(["openai", "claude", "gemini"]);
// Must cover every CMSProviderName: the onboarding and settings forms offer all
// of them, and a missing one made "Platform (built-in)" impossible to save.
const VALID_CMS_PROVIDERS    = new Set<CMSProviderName>(["platform", "sanity", "storyblok", "statamic", "mock"]);
const VALID_THEME_KEYS       = new Set<ThemeKey>(
  Object.keys(DESIGN_PRESETS) as ThemeKey[],
);
const VALID_CONTEXT_BLOCKS   = new Set<ContextBlockKey>([
  "hero", "proof", "cta",
  // adaptive slots
  "feature", "conversion", "notification",
]);
const VALID_CONTENT_BLOCKS   = new Set<ContentBlockKey>([
  // text
  "textSection", "richText",
  // media
  "image", "video", "slider",
  // social proof
  "testimonialSection", "quote", "logoStrip", "stats",
  // features / content
  "featureGrid", "faqSection", "about", "newsList", "caseHighlight",
  // listing / detail
  "listing", "articleBody", "articleMeta", "relatedContent",
  "vacancyMeta", "applyPanel", "filterBar",
  // search
  "search",
  // conversion
  "ctaSection", "floatingContact",
  // conversion / pricing
  "pricingSection",
  // forms
  "formSection",
  // careers
  "processSteps", "recruiterPanel",
  // content / editorial
  "contentSection", "teamSection",
  // new core blocks
  "timeline", "quickLinks", "textMedia", "contactSection",
  // commerce / product
  "productOverview", "productDetail", "cartSummary", "checkoutBlock",
  // map
  "mapBlock",
  // NOTE: "searchResults" is intentionally excluded — internal rendering concept only
]);

// ── Validation ────────────────────────────────────────────────────────────────

/**
 * Validates an unknown value as a TenantSettings object.
 *
 * Checks structural validity only — field presence, correct types, and
 * membership in the global value sets.  Does NOT enforce package-tier limits;
 * that is the job of enforcePackageLimits() called after this function.
 *
 * Returns all validation errors at once so callers see the full picture.
 *
 * @param raw  The value to validate (typically parsed JSON).
 * @returns    StoreResult with the typed TenantSettings, or a list of errors.
 */
export function validateTenantSettings(raw: unknown): StoreResult<TenantSettings> {
  const errors: string[] = [];

  if (typeof raw !== "object" || raw === null) {
    return { ok: false, error: "Tenant must be a non-null object." };
  }

  const r = raw as Record<string, unknown>;

  // ── tenantId ───────────────────────────────────────────────────────────────
  if (typeof r.tenantId !== "string" || r.tenantId.trim() === "") {
    errors.push("tenantId: must be a non-empty string.");
  }

  // ── packageKey ─────────────────────────────────────────────────────────────
  if (!VALID_PACKAGE_KEYS.has(r.packageKey as PackageKey)) {
    errors.push(
      `packageKey: must be one of ${[...VALID_PACKAGE_KEYS].join(", ")}. Got: ${String(r.packageKey)}.`,
    );
  }

  // ── features ───────────────────────────────────────────────────────────────
  if (typeof r.features !== "object" || r.features === null) {
    errors.push("features: must be an object.");
  } else {
    const f = r.features as Record<string, unknown>;
    for (const key of ["experiments", "ai", "analytics"] as const) {
      if (typeof f[key] !== "boolean") {
        errors.push(`features.${key}: must be a boolean.`);
      }
    }
  }

  // ── blocks ─────────────────────────────────────────────────────────────────
  if (typeof r.blocks !== "object" || r.blocks === null) {
    errors.push("blocks: must be an object.");
  } else {
    const b = r.blocks as Record<string, unknown>;

    if (!Array.isArray(b.context)) {
      errors.push("blocks.context: must be an array.");
    } else {
      const badContext = (b.context as unknown[]).filter(
        (k) => !VALID_CONTEXT_BLOCKS.has(k as ContextBlockKey),
      );
      if (badContext.length > 0) {
        errors.push(
          `blocks.context: invalid keys [${badContext.join(", ")}]. ` +
          `Allowed: ${[...VALID_CONTEXT_BLOCKS].join(", ")}.`,
        );
      }
    }

    if (!Array.isArray(b.content)) {
      errors.push("blocks.content: must be an array.");
    } else {
      // Backward compat: "searchResults" was previously a tenant-facing key.
      const normalizedContent = (b.content as unknown[]).filter(
        (k) => k !== "searchResults",
      );
      const badContent = normalizedContent.filter(
        (k) => !VALID_CONTENT_BLOCKS.has(k as ContentBlockKey),
      );
      if (badContent.length > 0) {
        errors.push(
          `blocks.content: invalid keys [${badContent.join(", ")}]. ` +
          `Allowed: ${[...VALID_CONTENT_BLOCKS].join(", ")}.`,
        );
      }
      b.content = normalizedContent;
    }
  }

  // ── ai ─────────────────────────────────────────────────────────────────────
  if (typeof r.ai !== "object" || r.ai === null) {
    errors.push("ai: must be an object.");
  } else {
    const ai = r.ai as Record<string, unknown>;

    if (!VALID_AI_MODES.has(ai.mode as string)) {
      errors.push(
        `ai.mode: must be one of ${[...VALID_AI_MODES].join(", ")}. Got: ${String(ai.mode)}.`,
      );
    }

    if (ai.liveProvider !== undefined) {
      if (typeof ai.liveProvider !== "object" || ai.liveProvider === null) {
        errors.push("ai.liveProvider: must be an object when present.");
      } else {
        const lp = ai.liveProvider as Record<string, unknown>;
        if (!VALID_AI_PROVIDER_NAMES.has(lp.name as string)) {
          errors.push(
            `ai.liveProvider.name: must be one of ` +
            `${[...VALID_AI_PROVIDER_NAMES].join(", ")}. Got: ${String(lp.name)}.`,
          );
        }
        if (lp.apiKey !== undefined && typeof lp.apiKey !== "string") {
          errors.push("ai.liveProvider.apiKey: must be a string when present.");
        }
        if (lp.model !== undefined && typeof lp.model !== "string") {
          errors.push("ai.liveProvider.model: must be a string when present.");
        }
      }
    }

    if (ai.shadowProvider !== undefined) {
      if (typeof ai.shadowProvider !== "object" || ai.shadowProvider === null) {
        errors.push("ai.shadowProvider: must be an object when present.");
      } else {
        const sp = ai.shadowProvider as Record<string, unknown>;
        if (!VALID_AI_PROVIDER_NAMES.has(sp.name as string)) {
          errors.push(
            `ai.shadowProvider.name: must be one of ` +
            `${[...VALID_AI_PROVIDER_NAMES].join(", ")}. Got: ${String(sp.name)}.`,
          );
        }
        if (sp.apiKey !== undefined && typeof sp.apiKey !== "string") {
          errors.push("ai.shadowProvider.apiKey: must be a string when present.");
        }
        if (sp.model !== undefined && typeof sp.model !== "string") {
          errors.push("ai.shadowProvider.model: must be a string when present.");
        }
      }
    }

    if (ai.confidenceThreshold !== undefined) {
      const ct = ai.confidenceThreshold;
      if (typeof ct !== "number" || ct < 0 || ct > 1) {
        errors.push("ai.confidenceThreshold: must be a number in [0, 1] when present.");
      }
    }
  }

  // ── cms ────────────────────────────────────────────────────────────────────
  if (typeof r.cms !== "object" || r.cms === null) {
    errors.push("cms: must be an object.");
  } else {
    const cms = r.cms as Record<string, unknown>;
    if (!VALID_CMS_PROVIDERS.has(cms.provider as CMSProviderName)) {
      errors.push(
        `cms.provider: must be one of ${[...VALID_CMS_PROVIDERS].join(", ")}. ` +
        `Got: ${String(cms.provider)}.`,
      );
    }
    if (cms.projectId !== undefined && typeof cms.projectId !== "string") {
      errors.push("cms.projectId: must be a string when present.");
    }
    if (cms.dataset !== undefined && typeof cms.dataset !== "string") {
      errors.push("cms.dataset: must be a string when present.");
    }
    if (cms.writeToken !== undefined && typeof cms.writeToken !== "string") {
      errors.push("cms.writeToken: must be a string when present.");
    }
  }

  // ── design ─────────────────────────────────────────────────────────────────
  if (typeof r.design !== "object" || r.design === null) {
    errors.push("design: must be an object.");
  } else {
    const d = r.design as Record<string, unknown>;
    if (!VALID_THEME_KEYS.has(d.theme as ThemeKey)) {
      errors.push(
        `design.theme: must be one of ${[...VALID_THEME_KEYS].join(", ")}. ` +
        `Got: ${String(d.theme)}.`,
      );
    }
    if (d.primaryColor !== undefined && typeof d.primaryColor !== "string") {
      errors.push("design.primaryColor: must be a string when present.");
    }
    if (d.primaryFont !== undefined && typeof d.primaryFont !== "string") {
      errors.push("design.primaryFont: must be a string when present.");
    }
    if (d.tokenOverrides !== undefined) {
      if (typeof d.tokenOverrides !== "object" || d.tokenOverrides === null) {
        errors.push("design.tokenOverrides: must be an object when present.");
      } else {
        const to = d.tokenOverrides as Record<string, unknown>;

        const LEGACY_OVERRIDE_KEYS = ["radiusInteractive", "radiusCard", "radiusPopover"] as const;
        for (const key of LEGACY_OVERRIDE_KEYS) {
          if (to[key] !== undefined && typeof to[key] !== "string") {
            errors.push(`design.tokenOverrides.${key}: must be a string when present.`);
          }
        }

        const GROUPED_OVERRIDE_KEYS = [
          "color", "typography", "radius", "spacing",
          "border", "shadow", "motion", "component",
          // "layout" carries structural chrome tokens: header/footer shell colors
          // (headerBg, headerFg, headerBorder, footerBg, footerFg, footerBorder)
          // and navigation typography overrides (navLinkSize, navLinkWeight,
          // navLinkTracking, navDropdownItemSize, footerNavSize).
          // These map to --header-*, --footer-*, --nav-link-* CSS custom properties
          // via LAYOUT_CSS_VARS in resolve-theme.ts.
          "layout",
          // Design-preset token groups (Builder / Gallery). Each maps to CSS vars
          // in resolve-theme.ts; the per-key allowlist lives in design-token-validator.ts.
          "grid", "responsive", "elevation", "focus", "button",
        ] as const;
        for (const group of GROUPED_OVERRIDE_KEYS) {
          if (to[group] === undefined) continue;
          if (typeof to[group] !== "object" || to[group] === null || Array.isArray(to[group])) {
            errors.push(`design.tokenOverrides.${group}: must be an object when present.`);
            continue;
          }
          const groupMap = to[group] as Record<string, unknown>;
          for (const [k, v] of Object.entries(groupMap)) {
            if (typeof v !== "string") {
              errors.push(`design.tokenOverrides.${group}.${k}: must be a string. Got ${typeof v}.`);
            }
          }
        }

        const ALL_OVERRIDE_KEYS: readonly string[] = [
          ...LEGACY_OVERRIDE_KEYS,
          ...GROUPED_OVERRIDE_KEYS,
        ];
        const unknownOverrideKeys = Object.keys(to).filter(
          (k) => !ALL_OVERRIDE_KEYS.includes(k),
        );
        if (unknownOverrideKeys.length > 0) {
          errors.push(
            `design.tokenOverrides: unknown keys [${unknownOverrideKeys.join(", ")}]. ` +
            `Allowed: ${ALL_OVERRIDE_KEYS.join(", ")}.`,
          );
        }
      }
    }
  }

  // ── branding (optional) ────────────────────────────────────────────────────
  if (r.branding !== undefined) {
    if (typeof r.branding !== "object" || r.branding === null) {
      errors.push("branding: must be an object when present.");
    } else {
      const b = r.branding as Record<string, unknown>;
      for (const key of ["logo", "logoDark", "logoLight"] as const) {
        if (b[key] === undefined) continue;
        const logo = b[key];
        if (typeof logo !== "object" || logo === null) {
          errors.push(`branding.${key}: must be an object { url, alt? } when present.`);
          continue;
        }
        const l = logo as Record<string, unknown>;
        if (typeof l.url !== "string" || l.url.trim() === "") {
          errors.push(`branding.${key}.url: must be a non-empty string.`);
        }
        if (l.alt !== undefined && typeof l.alt !== "string") {
          errors.push(`branding.${key}.alt: must be a string when present.`);
        }
      }
    }
  }

  // ── avatar (optional) ──────────────────────────────────────────────────────
  if (r.avatar !== undefined) {
    if (typeof r.avatar !== "object" || r.avatar === null) {
      errors.push("avatar: must be an object when present.");
    } else {
      const a = r.avatar as Record<string, unknown>;
      if (a.kind === "image") {
        if (typeof a.url !== "string" || a.url.trim() === "") errors.push("avatar.url: must be a non-empty string for an image avatar.");
      } else if (a.kind === "emoji") {
        if (typeof a.value !== "string" || a.value.trim() === "") errors.push("avatar.value: must be a non-empty string for an emoji avatar.");
        if (a.color !== undefined && typeof a.color !== "string") errors.push("avatar.color: must be a string when present.");
      } else {
        errors.push('avatar.kind: must be "image" or "emoji".');
      }
    }
  }

  // ── scenarioPanel (optional) ────────────────────────────────────────────────
  // Structural check only (arrays of strings). Keys are NOT validated against the
  // UI preset/role/time constants — the panel is fail-open on unknown keys, and
  // coupling the store to those constants would break on a future rename.
  if (r.scenarioPanel !== undefined) {
    if (typeof r.scenarioPanel !== "object" || r.scenarioPanel === null) {
      errors.push("scenarioPanel: must be an object when present.");
    } else {
      const sp = r.scenarioPanel as Record<string, unknown>;
      for (const key of ["presetKeys", "roleKeys", "timeOptions"] as const) {
        const v = sp[key];
        if (v === undefined) continue;
        if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) {
          errors.push(`scenarioPanel.${key}: must be an array of strings when present.`);
        }
      }
      // moments: an array of objects with a key and a label. Which window or
      // day each one sets is checked by the panel, which leaves out what
      // cannot work (components/scenario/demo-moments.ts).
      if (sp.moments !== undefined) {
        const ok = Array.isArray(sp.moments) && sp.moments.every((m) =>
          !!m && typeof m === "object" &&
          typeof (m as Record<string, unknown>).key === "string" &&
          typeof (m as Record<string, unknown>).label === "string");
        if (!ok) errors.push("scenarioPanel.moments: must be an array of { key, label } objects when present.");
      }
    }
  }

  // ── scenarioPresets (optional) ──────────────────────────────────────────────
  // Structural check only: an array of { key, label, overrides } with optional
  // string icon/color. Override VALUES are not validated here — the panel
  // normalises + fail-opens on unknown/invalid override fields, and coupling the
  // store to the ScenarioOverrides field set would break on a future rename.
  if (r.scenarioPresets !== undefined) {
    if (!Array.isArray(r.scenarioPresets)) {
      errors.push("scenarioPresets: must be an array when present.");
    } else {
      r.scenarioPresets.forEach((p, i) => {
        if (typeof p !== "object" || p === null) {
          errors.push(`scenarioPresets[${i}]: must be an object.`);
          return;
        }
        const preset = p as Record<string, unknown>;
        if (typeof preset.key !== "string" || preset.key.length === 0) {
          errors.push(`scenarioPresets[${i}].key: must be a non-empty string.`);
        }
        if (typeof preset.label !== "string" || preset.label.length === 0) {
          errors.push(`scenarioPresets[${i}].label: must be a non-empty string.`);
        }
        if (preset.icon !== undefined && typeof preset.icon !== "string") {
          errors.push(`scenarioPresets[${i}].icon: must be a string when present.`);
        }
        if (preset.color !== undefined && typeof preset.color !== "string") {
          errors.push(`scenarioPresets[${i}].color: must be a string when present.`);
        }
        if (typeof preset.overrides !== "object" || preset.overrides === null || Array.isArray(preset.overrides)) {
          errors.push(`scenarioPresets[${i}].overrides: must be an object.`);
        }
      });
    }
  }

  // ── scenarioOverrides (optional) ────────────────────────────────────────────
  // Structural check only: a record of { hidden?, order?, label?, icon?, color?,
  // overrides? } keyed by built-in key. Values are fail-open at the panel boundary
  // (normalizeScenarioOverrides), so keep the store loose and rename-proof.
  if (r.scenarioOverrides !== undefined) {
    if (typeof r.scenarioOverrides !== "object" || r.scenarioOverrides === null || Array.isArray(r.scenarioOverrides)) {
      errors.push("scenarioOverrides: must be an object (map) when present.");
    } else {
      for (const [key, v] of Object.entries(r.scenarioOverrides as Record<string, unknown>)) {
        if (typeof v !== "object" || v === null || Array.isArray(v)) {
          errors.push(`scenarioOverrides.${key}: must be an object.`);
          continue;
        }
        const o = v as Record<string, unknown>;
        if (o.hidden !== undefined && typeof o.hidden !== "boolean") errors.push(`scenarioOverrides.${key}.hidden: must be a boolean.`);
        if (o.order !== undefined && typeof o.order !== "number") errors.push(`scenarioOverrides.${key}.order: must be a number.`);
        for (const s of ["label", "icon", "color"] as const) {
          if (o[s] !== undefined && typeof o[s] !== "string") errors.push(`scenarioOverrides.${key}.${s}: must be a string.`);
        }
        if (o.overrides !== undefined && (typeof o.overrides !== "object" || o.overrides === null || Array.isArray(o.overrides))) {
          errors.push(`scenarioOverrides.${key}.overrides: must be an object.`);
        }
      }
    }
  }

  // ── name (optional) ────────────────────────────────────────────────────────
  if (r.name !== undefined && typeof r.name !== "string") {
    errors.push("name: must be a string when present.");
  }

  // ── timezone (optional) ─────────────────────────────────────────────────────
  // Must be a resolvable IANA zone (a typo would silently break time-based rules).
  if (r.timezone !== undefined) {
    if (typeof r.timezone !== "string") {
      errors.push("timezone: must be a string when present.");
    } else if (r.timezone.trim() !== "") {
      try {
        // Throws RangeError on an invalid IANA identifier.
        new Intl.DateTimeFormat("en-US", { timeZone: r.timezone }).format();
      } catch {
        errors.push(`timezone: "${r.timezone}" is not a valid IANA timezone.`);
      }
    }
  }

  // ── slug (optional) ────────────────────────────────────────────────────────
  if (r.slug !== undefined) {
    if (typeof r.slug !== "string") {
      errors.push("slug: must be a string when present.");
    } else if (r.slug.trim() !== "" && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(r.slug)) {
      errors.push(
        "slug: must contain only lowercase letters, digits, and hyphens, " +
        "starting and ending with a letter or digit.",
      );
    }
  }

  // ── primaryDomain (optional) ───────────────────────────────────────────────
  if (r.primaryDomain !== undefined) {
    if (typeof r.primaryDomain !== "string") {
      errors.push("primaryDomain: must be a string when present.");
    } else if (r.primaryDomain.trim() !== "" && /^https?:\/\//i.test(r.primaryDomain)) {
      errors.push("primaryDomain: must not include a protocol (e.g. use 'acme.com', not 'https://acme.com').");
    }
  }

  // ── additionalDomains (optional) ──────────────────────────────────────────
  if (r.additionalDomains !== undefined) {
    if (!Array.isArray(r.additionalDomains)) {
      errors.push("additionalDomains: must be an array when present.");
    } else {
      const badDomains = (r.additionalDomains as unknown[]).filter(
        (d) => typeof d !== "string",
      );
      if (badDomains.length > 0) {
        errors.push("additionalDomains: all entries must be strings.");
      }
      const protocolDomains = (r.additionalDomains as string[]).filter(
        (d) => /^https?:\/\//i.test(d),
      );
      if (protocolDomains.length > 0) {
        errors.push("additionalDomains: entries must not include a protocol.");
      }
    }
  }

  // ── cmsProvisionedAt (optional) ────────────────────────────────────────────
  if (r.cmsProvisionedAt !== undefined && typeof r.cmsProvisionedAt !== "string") {
    errors.push("cmsProvisionedAt: must be a string when present.");
  }

  // ── Result ─────────────────────────────────────────────────────────────────
  if (errors.length > 0) {
    return {
      ok:    false,
      error: `TenantSettings validation failed:\n${errors.map((e) => `  • ${e}`).join("\n")}`,
    };
  }

  return { ok: true, data: raw as TenantSettings };
}

// ── Internal helpers ──────────────────────────────────────────────────────────

/**
 * Fetch all tenant rows from Supabase and return as TenantSettings[].
 * Returns [] on any database error (logged to console).
 *
 * Always selects both `tenant_id` (the DB primary key) and `settings` (JSONB).
 * The DB column is used as the authoritative source for `tenantId` on the
 * returned object — this guards against rows where `settings.tenantId` is
 * absent, empty, or out-of-sync with the real primary key (e.g. manually
 * inserted rows, legacy data written before validation was enforced).
 */
async function fetchAllTenants(): Promise<TenantSettings[]> {
  return (await fetchAllTenantsResult()).tenants;
}

/**
 * fetchAllTenants(), plus whether the database answered. `ok: false` means
 * the read failed and the empty list says nothing about which tenants exist.
 */
async function fetchAllTenantsResult(): Promise<{ tenants: TenantSettings[]; ok: boolean }> {
  const { data, error } = asRows<{ tenant_id: string; settings: Record<string, unknown> }>(
    await getDb()
      .from("tenant_settings")
      .select("tenant_id, settings"),
  );

  if (error) {
    if (isNetworkError(error.message)) {
      logger.error(
        "[tenant-store] fetchAllTenants: network-level DB failure — " +
        "Supabase may be paused or unreachable. " +
        "Check https://supabase.com/dashboard and verify NEXT_PUBLIC_SUPABASE_URL.",
        { errorMessage: error.message },
      );
    } else {
      logger.error("[tenant-store] fetchAllTenants DB error", {
        message: error.message,
      });
    }
    return { tenants: [], ok: false };
  }

  const tenants = (data ?? []).map((row) => ({
    // Spread the JSONB blob first, then override tenantId with the DB column.
    // The DB column is the true primary key and is always present and unique.
    ...(row.settings as unknown as TenantSettings),
    tenantId: row.tenant_id,
  }));
  return { tenants, ok: true };
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Returns all tenants in the store.
 *
 * Never throws — returns an empty array on database failure.
 *
 * @example
 * const tenants = await getAllTenants();
 * // → [{ tenantId: "mister-chameleon", packageKey: "pro", ... }]
 */
export async function getAllTenants(): Promise<TenantSettings[]> {
  return fetchAllTenants();
}

/**
 * Returns the tenant with the given ID, or null if not found.
 *
 * Never throws — returns null on database failure.
 *
 * @param tenantId  The stable tenant slug, e.g. "mister-chameleon".
 *
 * @example
 * const tenant = await getTenantById("mister-chameleon");
 * if (!tenant) { ... }
 */
export async function getTenantById(tenantId: string): Promise<TenantSettings | null> {
  // Select both `tenant_id` and `settings` so we can inject the DB column as
  // the authoritative `tenantId` — identical to what fetchAllTenants() does.
  //
  // The JSONB settings blob may lack `tenantId` (rows inserted manually,
  // legacy data written before validation was enforced, or rows where the JSONB
  // was not yet written with a `tenantId` key).  Relying on `settings.tenantId`
  // alone causes "tenantId: must be a non-empty string" in validateTenantSettings
  // when any downstream action calls saveTenant() after reading with this function.
  const { data, error } = asSingle<{ tenant_id: string; settings: Record<string, unknown> }>(
    await getDb()
      .from("tenant_settings")
      .select("tenant_id, settings")
      .eq("tenant_id", tenantId)
      .maybeSingle(),
  );

  if (error) {
    if (isNetworkError(error.message)) {
      logger.error(
        "[tenant-store] getTenantById: network-level DB failure — " +
        "Supabase may be paused or unreachable. " +
        "Check https://supabase.com/dashboard and verify NEXT_PUBLIC_SUPABASE_URL.",
        { tenantId, errorMessage: error.message },
      );
    } else {
      logger.error("[tenant-store] getTenantById DB error", {
        tenantId,
        message: error.message,
      });
    }
    return null;
  }

  if (!data) return null;

  // Spread the JSONB blob first, then override tenantId with the DB column.
  // The DB column is the true primary key and is always present and unique.
  // Double-cast via `unknown` is required here because the hand-authored
  // Database type lacks the PostgrestVersion discriminant, causing Supabase's
  // typed helpers to narrow `settings` to `Record<string, unknown>`.
  return {
    ...(data.settings as unknown as TenantSettings),
    tenantId: data.tenant_id,
  };
}

/**
 * Returns the tenant whose hostname matches the given host, or null if none
 * match.  Resolution is a two-step process:
 *
 *   Step 1 — tenant_domains table (O(1) index lookup):
 *     Checks the `tenant_domains` table for an exact hostname match.
 *     This is the canonical path for domains registered via the admin UI.
 *     All status values (pending / active / error) are treated as matching —
 *     once an operator claims a domain it routes to their tenant regardless of
 *     Vercel verification state.
 *
 *   Step 2 — JSONB scan (backward compat, O(n)):
 *     Falls back to scanning `tenant_settings.settings` for tenants that still
 *     carry `primaryDomain` / `additionalDomains` in their JSONB column
 *     (rows written before the `tenant_domains` table was created).
 *     New domains should always be added via the admin UI (Step 1).
 *
 * The comparison normalises the incoming hostname to lowercase before matching.
 *
 * @param hostname  The Host header value (no protocol, may include port).
 *                  Example: "acme.com", "staging.workengine.io"
 *
 * @example
 * const tenant = await getTenantByDomain("acme.com");
 * if (tenant) { ... }
 */
export async function getTenantByDomain(hostname: string): Promise<TenantSettings | null> {
  return (await resolveTenantByDomain(hostname)).tenant;
}

/**
 * getTenantByDomain(), plus whether a miss is definitive.
 *
 * `definitive: true` with `tenant: null` means every lookup answered without
 * an error and no tenant claims the hostname. `definitive: false` means a
 * lookup failed, so the miss says nothing about the hostname. Only a
 * definitive miss may be remembered (see ./unknown-host-memo.ts).
 */
export async function resolveTenantByDomain(
  hostname: string,
): Promise<{ tenant: TenantSettings | null; definitive: boolean }> {
  const normalised = hostname.toLowerCase().trim();
  let lookupsOk = true;

  // ── Step 1: tenant_domains table (fast path) ──────────────────────────────
  try {
    const { row: domainRow, ok } = await lookupDomainByHostname(normalised);
    if (!ok) lookupsOk = false;
    if (domainRow) {
      const tenant = await getTenantById(domainRow.tenant_id);
      if (tenant) return { tenant, definitive: true };
      // Row found but tenant missing or unreadable — fall through to JSONB
      // scan. The hostname IS registered, so a miss here is never definitive.
      lookupsOk = false;
      console.warn(
        `[tenant-store] tenant_domains has hostname "${normalised}" for tenant ` +
        `"${domainRow.tenant_id}" but no matching tenant_settings row was found.`,
      );
    }
  } catch (err) {
    // Never let a domain-store error break tenant resolution — fall through.
    lookupsOk = false;
    console.error("[tenant-store] getTenantByDomain domain-store error:", err);
  }

  // ── Step 2: JSONB scan (legacy backward compat) ───────────────────────────
  const { tenants, ok: scanOk } = await fetchAllTenantsResult();
  if (!scanOk) lookupsOk = false;

  const tenant = tenants.find((t) => {
    if (t.primaryDomain?.toLowerCase().trim() === normalised) return true;
    if (t.additionalDomains?.some((d) => d.toLowerCase().trim() === normalised)) return true;
    return false;
  }) ?? null;

  return { tenant, definitive: tenant !== null || lookupsOk };
}

// ── Render-path resilient cached reads ────────────────────────────────────────
//
// PROBLEM (nav/header flip-flop on refresh):
//   `www.misterchameleon.nl` is not in the static TENANT_REGISTRY, so EVERY
//   public request resolves its tenant via getTenantByDomain() — two Supabase
//   reads (tenant_domains + tenant_settings).  If either read transiently
//   returns null/errors on a COLD serverless instance, getActiveTenant() falls
//   back to FALLBACK_TENANT (mister-chameleon — a DIFFERENT site with a
//   different nav).  An in-process Map can't help: each cold lambda starts
//   empty, so refreshes that land on different instances flip between the real
//   nav and the fallback nav.
//
// FIX:
//   Wrap the lookups in Next's `unstable_cache` — a PERSISTENT, cross-instance
//   data cache (Vercel Data Cache).  Once ANY instance resolves the host/tenant,
//   the result is shared with every other instance for `revalidate` seconds, so
//   cold instances serve the correct tenant WITHOUT hitting the DB.  We cache
//   ONLY successful resolutions: the inner fn throws on a miss so a transient
//   null is never persisted (a cached null would pin the wrong fallback).
//
//   These variants are for the PUBLIC RENDER PATH ONLY (Header, Footer,
//   getActiveTenant, homepage pipeline).  Admin/write paths keep using the
//   uncached getTenantById/getTenantByDomain so edits are reflected immediately.
//
//   `revalidate` is intentionally short so design/CMS changes still propagate to
//   the public site within ~2 min without a deploy.

const TENANT_RENDER_CACHE_REVALIDATE_SECONDS = 120;
export const TENANT_RENDER_CACHE_TAG = "tenant-render-cache";

/** Thrown by the cached domain lookup on a miss; carries whether it is definitive. */
class TenantHostMiss extends Error {
  constructor(hostname: string, readonly definitive: boolean) {
    super(`[tenant-store] no tenant for host "${hostname}"`);
    this.name = "TenantHostMiss";
  }
}

const cachedTenantByDomainHit = unstable_cache(
  async (hostname: string): Promise<TenantSettings> => {
    const { tenant, definitive } = await resolveTenantByDomain(hostname);
    // Throw on miss so unstable_cache does NOT persist a null (which would pin
    // the wrong fallback tenant for the whole revalidate window).
    if (!tenant) throw new TenantHostMiss(hostname, definitive);
    return tenant;
  },
  ["tenant-by-domain-render"],
  { revalidate: TENANT_RENDER_CACHE_REVALIDATE_SECONDS, tags: [TENANT_RENDER_CACHE_TAG] },
);

const cachedTenantByIdHit = unstable_cache(
  async (tenantId: string): Promise<TenantSettings> => {
    const tenant = await getTenantById(tenantId);
    if (!tenant) throw new Error(`[tenant-store] no tenant settings for id "${tenantId}"`);
    return tenant;
  },
  ["tenant-by-id-render"],
  { revalidate: TENANT_RENDER_CACHE_REVALIDATE_SECONDS, tags: [TENANT_RENDER_CACHE_TAG] },
);

/**
 * Resilient, cross-instance-cached domain → tenant lookup for the public render
 * path.  Returns the cached tenant (shared across serverless instances) and
 * degrades to null only on a genuine, sustained miss — never persisting a
 * transient null.  Use this in getActiveTenant() instead of getTenantByDomain()
 * so cold instances stop flipping the site to the fallback tenant.
 */
export async function getTenantByDomainCached(hostname: string): Promise<TenantSettings | null> {
  return (await resolveTenantByDomainCached(hostname)).tenant;
}

/**
 * getTenantByDomainCached(), plus whether a miss is definitive: every lookup
 * answered without an error and no tenant claims the hostname. A miss after a
 * failed lookup, or any other error, is not definitive.
 */
export async function resolveTenantByDomainCached(
  hostname: string,
): Promise<{ tenant: TenantSettings | null; definitive: boolean }> {
  try {
    return { tenant: await cachedTenantByDomainHit(hostname.toLowerCase().trim()), definitive: true };
  } catch (err) {
    // Genuine miss (or transient error) — let the caller apply its own
    // last-known-good / fallback logic.
    return { tenant: null, definitive: err instanceof TenantHostMiss && err.definitive };
  }
}

/**
 * Resilient, cross-instance-cached id → tenant settings lookup for the public
 * render path (Header / Footer / pipeline).  Keeps the CMS provider pointed at
 * the right tenant config even when the DB transiently misses on a cold start.
 */
export async function getTenantByIdCached(tenantId: string): Promise<TenantSettings | null> {
  try {
    return await cachedTenantByIdHit(tenantId);
  } catch {
    return null;
  }
}

/**
 * The tenant settings for anything that renders a public page.
 *
 * From the cross-instance cache (two minutes, dropped on every save in the
 * admin), with the direct read as the fallback for a cache that has nothing.
 *
 * Use this in layouts, pages and render helpers, never getTenantById(): that
 * one reads the database on every request. On 21 Nov 2026 it was the one read
 * the homepage still waited for after the rest of the configuration had moved
 * to memory, and on a quiet site it took two seconds. Admin screens, previews
 * and writes keep getTenantById(), so an edit is visible to the one who made it.
 */
export async function getTenantForRender(tenantId: string): Promise<TenantSettings | null> {
  if (!tenantId) return null;
  return (await getTenantByIdCached(tenantId)) ?? (await getTenantById(tenantId));
}

/**
 * Returns the tenant whose snippet siteKey matches the given string, or null.
 *
 * Uses a direct Supabase JSONB column filter so only the matching row is
 * fetched from the database — O(1) query instead of loading all tenants and
 * filtering in application code.  This is the correct lookup path for the
 * hot /api/snippet/decide endpoint which is called on every visitor pageview.
 *
 * @param siteKey  The public snippet site key, e.g. "sk_live_abc123".
 *
 * @example
 * const tenant = await getTenantBySiteKey("sk_live_abc123");
 * if (!tenant) return 403;
 */
export async function getTenantBySiteKey(siteKey: string): Promise<TenantSettings | null> {
  const { data, error } = asSingle<{ tenant_id: string; settings: Record<string, unknown> }>(
    await getDb()
      .from("tenant_settings")
      .select("tenant_id, settings")
      // PostgREST JSONB path: settings->'snippet'->>'siteKey'
      // Uses the ->> text operator so the comparison is against a plain string.
      .filter("settings->snippet->>siteKey", "eq", siteKey)
      .maybeSingle(),
  );

  if (error) {
    logger.error("[tenant-store] getTenantBySiteKey DB error", {
      siteKey,
      message: error.message,
    });
    return null;
  }

  if (!data) return null;

  return {
    ...(data.settings as unknown as TenantSettings),
    tenantId: data.tenant_id,
  };
}

/**
 * Returns the tenant whose slug matches the given string, or null if not found.
 *
 * Slug comparison is case-insensitive.
 *
 * @param slug  The public slug to look up, e.g. "acme" or "work-engine".
 */
export async function getTenantBySlug(slug: string): Promise<TenantSettings | null> {
  const tenants    = await fetchAllTenants();
  const normalised = slug.toLowerCase().trim();

  return tenants.find(
    (t) => t.slug?.toLowerCase().trim() === normalised,
  ) ?? null;
}

/**
 * Upserts a tenant — creates it if it does not exist, replaces it if it does.
 *
 * Applies two passes before writing:
 *   1. validateTenantSettings — rejects if the shape is structurally invalid.
 *   2. enforcePackageLimits   — normalizes values to the package allow-lists;
 *      violations are returned as warnings in the success result so the caller
 *      can surface them to the user.
 *
 * The object written to the database is always the package-compliant normalized
 * copy, not the raw input.
 *
 * @param tenant  The full TenantSettings object to save.
 *
 * @example
 * const result = await saveTenant({ tenantId: "acme", packageKey: "growth", ... });
 * if (!result.ok) console.error(result.error);
 * if (result.ok && result.warnings?.length) console.warn(result.warnings);
 */
export async function saveTenant(
  tenant: TenantSettings,
): Promise<StoreResult<TenantSettings>> {
  // ── Pass 1: structural validation ─────────────────────────────────────────
  const validation = validateTenantSettings(tenant);
  if (!validation.ok) return validation;

  // ── Fetch existing record (for package-change detection) ──────────────────
  const existing           = await getTenantById(validation.data.tenantId);
  const previousPackageKey = existing?.packageKey;

  // ── Pass 2: package-aware normalization ───────────────────────────────────
  const { settings: enforced, violations } = enforcePackageLimits(
    validation.data,
    { previousPackageKey },
  );

  if (violations.length > 0) {
    console.warn(
      `[tenant-store] saveTenant — package enforcement adjusted settings for ` +
      `"${enforced.tenantId}" (${enforced.packageKey}):`,
      violations,
    );
  }

  // ── Persist (upsert) ──────────────────────────────────────────────────────
  //
  // `id` is set to the same value as `tenant_id` (the tenant slug).
  // The live tenant_settings table has an `id` NOT NULL column that was added
  // by the Supabase dashboard after the original migration was applied.  It
  // mirrors tenant_id and must be included explicitly because the column has
  // no DEFAULT — omitting it causes a null constraint violation on INSERT.
  // On the UPDATE (conflict) path it is idempotent: the slug doesn't change.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- hand-written Database types lag the schema; payload is validated by the DB.
  const { error } = await (getDb() as any)
    .from("tenant_settings")
    .upsert(
      {
        id:         enforced.tenantId,
        tenant_id:  enforced.tenantId,
        settings:   enforced as unknown as Record<string, unknown>,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id" },
    );

  if (error) {
    return { ok: false, error: `[tenant-store] saveTenant DB error: ${error.message}` };
  }

  // Bust the persistent tenant cache so the public site (which reads the tenant
  // via getTenantByDomainCached / getTenantByIdCached — both tagged with
  // TENANT_RENDER_CACHE_TAG) reflects this write IMMEDIATELY instead of waiting
  // out the 120s revalidate window. Without this, admin Design / Settings edits
  // appear "not applied" for up to two minutes. Wrapped because revalidateTag is
  // only valid inside a request scope (server action / route handler) — calls
  // from scripts must not throw.
  try {
    revalidateTag(TENANT_RENDER_CACHE_TAG, {});
  } catch {
    // Outside a request scope (e.g. a CLI script) — safe to ignore.
  }
  // The same for the remembered configuration reads (session cap, segments,
  // effect sets and so on): a plan or package change must not wait a minute.
  forgetRememberedReads();

  return {
    ok:   true,
    data: enforced,
    ...(violations.length > 0 ? { warnings: [...violations] } : {}),
  };
}

/**
 * Creates a new tenant.  Fails if a tenant with the same ID already exists.
 *
 * Use `saveTenant()` for upsert behaviour.
 *
 * Applies the same two-pass validation + enforcement as saveTenant().
 *
 * @param tenant  The full TenantSettings object to insert.
 *
 * @example
 * const result = await createTenant({ tenantId: "acme", packageKey: "growth", ... });
 * if (!result.ok) console.error(result.error);  // "Tenant 'acme' already exists."
 */
export async function createTenant(
  tenant: TenantSettings,
): Promise<StoreResult<TenantSettings>> {
  // ── Pass 1: structural validation ─────────────────────────────────────────
  const validation = validateTenantSettings(tenant);
  if (!validation.ok) return validation;

  // ── Pass 2: package-aware normalization ───────────────────────────────────
  const { settings: enforcedInit, violations } = enforcePackageLimits(validation.data);
  let enforced = enforcedInit;

  if (violations.length > 0) {
    console.warn(
      `[tenant-store] createTenant — package enforcement adjusted settings for ` +
      `"${enforced.tenantId}" (${enforced.packageKey}):`,
      violations,
    );
  }

  // ── Check for existing record ─────────────────────────────────────────────
  const existing = await getTenantById(enforced.tenantId);
  if (existing) {
    return {
      ok:    false,
      error: `Tenant '${enforced.tenantId}' already exists. Use saveTenant() to update it.`,
    };
  }

  // ── Ensure a snippet site key exists ──────────────────────────────────────
  //
  // The platform identifies tenants by their public site key. Most importantly
  // the Statamic provisioning manifest (/api/v1/provision/manifest) authenticates
  // by it — a tenant created WITHOUT a key returns 501 there, which fails
  // `php please mc:sync` and leaves the CMS without its generated fieldsets
  // (which in turn corrupts content and breaks the site). Generating the key at
  // creation time means it can never be forgotten during onboarding. Operators
  // can still regenerate it from Admin → Tenant → Snippet.
  if (!enforced.snippet?.siteKey) {
    enforced = {
      ...enforced,
      snippet: {
        ...enforced.snippet,
        siteKey:            generateSiteKey(),
        siteKeyGeneratedAt: new Date().toISOString(),
      },
    };
  }

  // ── Insert new row ────────────────────────────────────────────────────────
  //
  // `id` mirrors `tenant_id` — see saveTenant() for the full explanation.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- hand-written Database types lag the schema; payload is validated by the DB.
  const { error } = await (getDb() as any)
    .from("tenant_settings")
    .insert({
      id:         enforced.tenantId,
      tenant_id:  enforced.tenantId,
      settings:   enforced as unknown as Record<string, unknown>,
      updated_at: new Date().toISOString(),
    });

  if (error) {
    return { ok: false, error: `[tenant-store] createTenant DB error: ${error.message}` };
  }

  return {
    ok:   true,
    data: enforced,
    ...(violations.length > 0 ? { warnings: [...violations] } : {}),
  };
}

// ── getTenantPipelineStages ────────────────────────────────────────────────────

/**
 * Load the enrichment pipeline stage configuration for a tenant from the
 * `tenant_pipeline_stages` table (migration 090).
 *
 * Returns an array of stage rows that can be passed directly as the
 * `stageConfig` option of `buildCompanyCrmChain`.
 *
 * Returns an empty array when:
 *   • The table does not exist yet (migration 090 not applied).
 *   • No rows exist for this tenant (defaults in the chain are used).
 *   • Any DB error (safe fallback — pipeline runs in default order).
 */
export async function getTenantPipelineStages(
  tenantId: string,
): Promise<Array<{ stageKey: string; position: number; enabled: boolean }>> {
  if (!tenantId) return [];

  try {
    const { data, error } = await getDb()
      .from("tenant_pipeline_stages")
      .select("stage_key, position, enabled")
      .eq("tenant_id", tenantId);

    // 42P01 = table does not exist (migration 090 not yet applied) — silent fallback.
    if (error) {
      if (error.code !== "42P01") {
        noteFailedRead();
        logger.warn("[tenant-store] getTenantPipelineStages DB error", {
          tenantId,
          code:    error.code,
          message: error.message,
        });
      }
      return [];
    }

    if (!data || data.length === 0) return [];

    return (data as { stage_key: string; position: number; enabled: boolean }[]).map((r) => ({
      stageKey: r.stage_key,
      position: r.position,
      enabled:  Boolean(r.enabled),
    }));
  } catch {
    noteFailedRead();
    return [];
  }
}

/**
 * getTenantPipelineStages() for the public render path: the answer is
 * remembered for a minute, so a visitor does not wait for the read.
 */
export const getTenantPipelineStagesRemembered = rememberedRead(
  "tenant-pipeline-stages",
  getTenantPipelineStages,
  { seconds: 60 },
);
