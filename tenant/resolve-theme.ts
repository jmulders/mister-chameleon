/**
 * Tenant Theme Resolver
 *
 * Converts a TenantSettings object into a flat set of CSS custom property
 * overrides that can be injected as an inline :root{…} block.
 *
 * ─── Design intent ────────────────────────────────────────────────────────────
 *
 *   The design system already generates a base :root block in theme.css (the
 *   "default" theme).  This resolver produces *override* vars only — the delta
 *   between the tenant's requested theme and the platform baseline.
 *
 * ─── Three levels of override (applied in order, highest wins) ───────────────
 *
 *   1. Preset — controlled by `design.theme` (ThemeKey).
 *      Maps to a radius personality ("sharp" / "balanced" / "soft") and
 *      determines the values of --radius-interactive, --radius-card, and
 *      --radius-popover.
 *
 *   2. Legacy token overrides — `design.primaryColor`, `design.primaryFont`,
 *      and the flat `design.tokenOverrides.radius*` fields.
 *
 *   3. Grouped token overrides — `design.tokenOverrides.color.*`,
 *      `design.tokenOverrides.typography.*`, etc.  Applied last; highest
 *      specificity in the CSS variable cascade.
 *
 * ─── CSS vars emitted ─────────────────────────────────────────────────────────
 *
 *   From preset / legacy:
 *     --primary, --ring, --text-brand    ← primaryColor
 *     --font-sans                        ← primaryFont
 *     --radius-interactive               ← radiusInteractive / radius.interactive
 *     --radius-card                      ← radiusCard / radius.card
 *     --radius-popover                   ← radiusPopover / radius.popover
 *
 *   From grouped token overrides (examples):
 *     color.*        → --primary/--ring/--text-brand (primary), --{key} (others)
 *     typography.*   → --font-sans/--font-mono/--font-serif (known keys),
 *                      --typography-{kebab-key} (others)
 *     radius.*       → --radius-{key} (all keys)
 *     spacing.*      → --spacing-{kebab-key}
 *     border.*       → --border-{kebab-key}
 *     shadow.*       → --shadow-{kebab-key}
 *     motion.*       → --motion-{kebab-key}
 *     component.*    → --component-{kebab-key}
 *
 * ─── Fallback ─────────────────────────────────────────────────────────────────
 *
 *   resolveThemeForTenant(null) — and any settings row where `design` is absent
 *   or partial — returns { key: "default", vars: {} } which emits no overrides,
 *   so the compiled theme.css baseline applies unchanged.
 *
 * ─── Usage ────────────────────────────────────────────────────────────────────
 *
 *   // In a Server Component:
 *   const theme = resolveThemeForTenant(tenant);
 *   const css   = resolvedThemeToCSS(theme);
 *   // → ":root{--primary:#e63946;--radius-card:24px}"
 *
 *   // Inject inline in the page:
 *   {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
 */

import type { TenantSettings, ThemeKey, TenantTokenOverrides } from "./types";
import { THEME_PRESETS }           from "@/design-system/theme/presets";
import type { ThemePresetKey }      from "@/design-system/theme/presets";
import { tenantThemeToVarsRecord }  from "@/design-system/theme/tenant-theme";
import { isThemePresetKey }        from "@/design-system/theme/presets";
import { isLight, lighten, mix, readableText, contrastRatio } from "@/lib/color";

// ── Public types ───────────────────────────────────────────────────────────────

/**
 * The result of resolving a tenant's design settings into concrete CSS vars.
 *
 * `key`  — the resolved ThemeKey (falls back to "default" when tenant is null)
 * `vars` — flat map of CSS custom property name → value.
 *          Empty when no overrides are needed (default theme, no token tweaks).
 */
export interface ResolvedTheme {
  readonly key:  ThemeKey;
  readonly vars: Record<string, string>;
}

// ── Curated theme → ThemePresetKey mapping ────────────────────────────────────
//
// Each new ThemeKey maps to its matching ThemePresetKey in THEME_PRESETS.
// resolveThemeForTenant() uses this to emit the FULL CSS var set for curated
// themes, rather than only a radius delta like the legacy preset keys.
// Resolution order: curated vars (if any) → legacy radius delta → token overrides

const CURATED_THEME_MAP: Partial<Record<ThemeKey, ThemePresetKey>> = {
  "corporate-blue":     "corporate-blue",
  "modern-green":       "modern-green",
  "minimal-neutral":    "minimal-neutral",
  "bold-dark":          "bold-dark",
  "tech-indigo":        "tech-indigo",
  "warm-professional":  "warm-professional",
  "recruitment-energy": "recruitment-energy",
  "healthcare-calm":    "healthcare-calm",
  "industrial-strong":  "industrial-strong",
  "premium-editorial":  "premium-editorial",
  "dark-contrast":      "dark-contrast",
  "editorial-classic":  "editorial-classic",
  "playful-startup":    "playful-startup",
  "startup-energy":     "startup-energy",
  "corporate-trust":    "corporate-trust",
  "modern-saas":        "modern-saas",
  "corporate-clean":    "corporate-clean",
  "bold-marketing":     "bold-marketing",
  "portfolio-showcase": "portfolio-showcase",
  "premium-luxury":     "premium-luxury",
  // ── Seasonal themes ──────────────────────────────────────────────────────
  "valentine-pink":     "valentine-pink",
  "dutch-orange":       "dutch-orange",
  // ── Careers / HR themes ──────────────────────────────────────────────────
  "careers-human":      "careers-human",
  // ── Premium families ─────────────────────────────────────────────────────
  // Dark AI and Clean Corporate use the new featured-family CSS var pipeline
  // (tenantThemeToCSS + familyTypographyToVars + familyStructuralToVars) and
  // do NOT need a CURATED_THEME_MAP entry — their vars come from THEME_PRESETS
  // directly.  Structured SaaS follows the same pattern.
} as const;

// Pre-computed full CSS var sets for each curated theme.
// Built once at module initialisation — pure, no I/O.
const CURATED_THEME_VARS: Partial<Record<ThemeKey, Record<string, string>>> =
  Object.fromEntries(
    (Object.entries(CURATED_THEME_MAP) as [ThemeKey, ThemePresetKey][]).map(
      ([themeKey, presetKey]) => [
        themeKey,
        tenantThemeToVarsRecord(THEME_PRESETS[presetKey]),
      ],
    ),
  );

// ── Preset radius tables ───────────────────────────────────────────────────────
//
// Values mirror RADIUS_PRESETS in design-system/theme/tenant-theme.ts:
//   sharp    → interactive 2px, card 4px, popover 2px
//   balanced → interactive 8px, card 16px, popover 12px  (platform default)
//   soft     → interactive 12px, card 24px, popover 16px
//
// Theme → radius personality mapping (legacy preset keys only):
//   default  → balanced (no-op; matches theme.css :root)
//   minimal  → sharp   (clean, technical aesthetic)
//   bold     → soft    (generous, expressive aesthetic)
//   custom   → balanced (only explicit token overrides apply)
//
// Curated theme keys map to {} here — their full vars come from CURATED_THEME_VARS.

const PRESET_RADIUS_VARS: Record<ThemeKey, Record<string, string>> = {
  // ── Legacy platform presets ────────────────────────────────────────────────
  default: {}, // Matches compiled theme.css baseline — emit nothing.
  minimal: {
    "--radius-interactive": "2px",
    "--radius-card":        "4px",
    "--radius-popover":     "2px",
  },
  bold: {
    "--radius-interactive": "12px",
    "--radius-card":        "24px",
    "--radius-popover":     "16px",
  },
  custom: {}, // No radius preset; only explicit overrides apply.
  // ── Curated themes — full vars handled by CURATED_THEME_VARS above ─────────
  "corporate-blue":     {},
  "modern-green":       {},
  "minimal-neutral":    {},
  "bold-dark":          {},
  "tech-indigo":        {},
  "warm-professional":  {},
  "recruitment-energy": {},
  "healthcare-calm":    {},
  "industrial-strong":  {},
  "premium-editorial":  {},
  "dark-contrast":      {},
  "editorial-classic":  {},
  "playful-startup":    {},
  "startup-energy":     {},
  "corporate-trust":    {},
  "modern-saas":        {},
  "corporate-clean":    {},
  "bold-marketing":     {},
  // ── Signature themes — full vars handled by CURATED_THEME_VARS ──────────────
  "portfolio-showcase": {},
  "premium-luxury":     {},
  // ── Seasonal themes — full vars handled by CURATED_THEME_VARS ───────────────
  "valentine-pink":     {},
  "dutch-orange":       {},
  // ── Careers / HR themes — full vars handled by CURATED_THEME_VARS ────────────
  "careers-human":      {},
  // ── Premium families — resolved via tenantThemeToCSS(resolveTheme(key)) ──────
  "dark-ai":            {},
  "clean-corporate":    {},
  "structured-saas":    {},
  // Blueprint presets — radius vars come from the base preset / CURATED_THEME_VARS.
  "werkenbij-blueprint":     {},
  "corporate-b2b-blueprint": {},
  "saas-blueprint":          {},
};

// ── Grouped token → CSS var mapping ──────────────────────────────────────────

/**
 * Converts a camelCase token key to a kebab-case CSS var suffix.
 * e.g. "fontSans" → "font-sans", "durationBase" → "duration-base"
 */
function toKebabCase(key: string): string {
  return key.replace(/([A-Z])/g, (m) => `-${m.toLowerCase()}`);
}

/**
 * Direct CSS var mappings for color group keys following the shadcn/ui
 * design token convention.  Keys not listed fall back to `--color-{kebab-key}`.
 *
 * "primary" is special: it sets three vars to match the legacy primaryColor
 * behaviour (--primary, --ring, --text-brand).
 */
const COLOR_CSS_VARS: Record<string, string[]> = {
  // Each token also writes the COMPONENT-facing var names (the blocks read
  // --btn-bg / --text / --bg / --card-bg / --card-border / --text-muted /
  // --bg-subtle, not the canonical --primary/--foreground/… names). Without
  // these aliases a custom token override only reached a few elements (the
  // header) while buttons, cards and section backgrounds kept the base theme.
  // Parity fan-out (docs/design/root-token-propagation-audit.md): component
  // tokens that derive from --primary / --text-brand now follow a `primary`
  // override too, so an admin brand change re-derives the brand-accent surfaces.
  // Parity fan-out: --btn-ring (var(--ring)) and --hero-glow-color (var(--primary))
  // both derive from this group, so a `primary` brand override re-derives them.
  // --hero-glow-color is a decorative glow accent on the dark hero (NOT text), so
  // tracking the brand colour is correct — the inverse-surface TEXT tokens
  // (--hero-title-color / --hero-subtitle-color) stay excluded.
  primary:               ["--primary", "--ring", "--text-brand", "--btn-bg", "--section-cta-bg",
                          "--card-quote", "--badge-primary-text", "--btn-secondary-text", "--nav-dropdown-link-hover-text",
                          "--btn-ring", "--hero-glow-color"],
  primaryHover:          ["--primary-hover", "--primary-active", "--btn-hover-bg", "--btn-active-bg"],
  secondary:             ["--secondary", "--nav-link-hover"],
  accent:                ["--accent"],
  background:            ["--background", "--bg", "--text-inverse", "--ring-offset", "--hero-light-bg",
                          "--proof-bg"], // parity fan-out: proof section tracks --bg
  foreground:            ["--foreground", "--text", "--proof-quote-color", "--bg-inverse", "--section-hero-bg", "--hero-bg", "--hero-dark-bg"],
  // --form-bg re-pinned here (not just via theme.css --form-bg: var(--section-subtle-bg)):
  // that indirection is declared at :root, so it captures the :root (light) value and
  // ignores this [data-site] override, leaving the form section light-on-light under
  // dark presets. Re-pin it (and --form-border below) so it tracks the preset.
  // Parity fan-out: feature-grid subtle surfaces track --section-subtle-bg, and
  // the brand-tint accents (badge/secondary/nav-dropdown hover bg) track
  // --primary-subtle — both owned by this `muted` group.
  muted:                 ["--muted", "--bg-subtle", "--section-subtle-bg", "--form-bg", "--primary-subtle",
                          "--feature-grid-bg", "--feature-grid-icon-bg",
                          "--badge-primary-bg", "--btn-secondary-bg", "--btn-secondary-hover-bg", "--nav-dropdown-link-hover-bg"],
  mutedForeground:       ["--muted-foreground", "--text-muted", "--text-subtle"],
  // Parity fan-out: feature-grid + nav-dropdown borders track the border group.
  border:                ["--border", "--border-strong", "--card-border", "--section-subtle-border", "--form-border", "--proof-card-border",
                          "--feature-grid-border", "--feature-grid-card-border", "--nav-dropdown-border"],
  input:                 ["--input"],
  // Parity fan-out: --btn-ring (var(--ring)) follows the focus-ring colour too.
  ring:                  ["--ring", "--btn-ring"],
  destructive:           ["--destructive"],
  destructiveForeground: ["--destructive-foreground"],
  // Parity fan-out: nested card surfaces (feature-grid / proof cards) track --card-bg.
  card:                  ["--card", "--card-bg", "--feature-grid-card-bg", "--proof-card-bg"],
  cardForeground:        ["--card-foreground"],
  popover:               ["--popover"],
  popoverForeground:     ["--popover-foreground"],
  // ── Design-preset additions ────────────────────────────────────────────────
  // onPrimary = text/icon colour on a filled primary surface (buttons).
  onPrimary:             ["--primary-foreground", "--btn-text", "--primary-text", "--btn-primary-text"],
  link:                  ["--link"],
  success:               ["--success"],
  danger:                ["--danger", "--destructive"],
  // Gradients — full CSS gradient strings exposed as custom properties for use
  // in hero/section backgrounds and custom CSS (var(--gradient)).
  gradient:              ["--gradient"],
  gradientHero:          ["--gradient-hero"],
  gradientAccent:        ["--gradient-accent"],
  // The first hero button, for a hero whose ground is close to the primary
  // colour (an orange hero with an orange button). Absent = the normal button.
  heroCtaBg:             ["--hero-cta-bg"],
  heroCtaText:           ["--hero-cta-text"],
  heroCtaHoverBg:        ["--hero-cta-hover-bg"],
  heroCtaSecondaryText:  ["--hero-cta-secondary-text"],
};

/**
 * Direct CSS var mappings for typography group keys.
 * Keys not listed fall back to `--typography-{kebab-key}`.
 *
 * Two-tier layout:
 *   Base families — fontSans/fontMono/fontSerif → --font-sans etc.
 *   Role mappings — fontHeading/fontBody/fontUI/fontCode → --font-heading etc.
 *
 * Source keys (fontSansSource, fontHeadingSource, …) are UI-only metadata and
 * are intentionally absent from this map — they produce no CSS output.
 */
const TYPOGRAPHY_CSS_VARS: Record<string, string> = {
  // Base font families
  fontSans:       "--font-sans",
  fontMono:       "--font-mono",
  fontSerif:      "--font-serif",
  baseFontSize:   "--font-size-base",
  lineHeightBase: "--line-height-base",
  // Usage-role mappings
  fontHeading:    "--font-heading",
  fontBody:       "--font-body",
  fontUI:         "--font-ui",
  fontCode:       "--font-code",
  // ── Design-preset additions ────────────────────────────────────────────────
  scaleRatio:        "--type-scale-ratio",
  // Reuse the existing consumer var so heading weight renders with no CSS change.
  headingWeight:     "--font-heading-weight",
  navWeight:         "--nav-link-weight",
  letterSpacing:     "--letter-spacing",
  headingTransform:  "--heading-transform",
  eyebrowTransform:  "--eyebrow-transform",
  navTransform:      "--nav-link-transform",
  navTracking:       "--nav-link-tracking",
  linkUnderline:     "--link-underline",
  headingLineHeight: "--heading-line-height",
  bodyLineHeight:    "--line-height-base",
};

/**
 * Direct CSS var mappings for radius group keys.
 * Keys not listed fall back to `--radius-{kebab-key}`.
 */
const RADIUS_CSS_VARS: Record<string, string> = {
  interactive: "--radius-interactive",
  card:        "--radius-card",
  popover:     "--radius-popover",
};

/**
 * Parity fan-out for radii (docs/design/root-token-propagation-audit.md): the
 * component radii derive from the base radius token at :root, so a `radius`
 * override must also re-derive them. `radius.card` re-derives the card-family
 * component radii alongside --radius-card.
 */
const RADIUS_FANOUT: Record<string, string[]> = {
  card: ["--card-radius", "--proof-card-radius", "--feature-grid-card-radius"],
};

/**
 * Direct CSS var mappings for layout group keys (header + footer shell tokens).
 * Keys not listed fall back to `--layout-{kebab-key}`.
 */
const LAYOUT_CSS_VARS: Record<string, string> = {
  // Header shell
  headerBg:         "--header-bg",
  headerBgScrolled: "--header-bg-scrolled",
  headerTopbandBg:  "--header-topband-bg",
  headerFg:         "--header-fg",
  headerBorder:     "--header-border",
  // Footer shell
  footerBg:         "--footer-bg",
  footerFg:         "--footer-fg",
  footerBorder:     "--footer-border",
  // Navigation typography
  navLinkSize:         "--nav-link-size",
  navLinkWeight:       "--nav-link-weight",
  navLinkTracking:     "--nav-link-tracking",
  navDropdownItemSize: "--nav-dropdown-item-size",
  footerNavSize:       "--footer-nav-size",
  // ── Design-preset additions ────────────────────────────────────────────────
  headerStyle:   "--header-style",
  navWeight:     "--nav-link-weight",
  navTracking:   "--nav-link-tracking",
  navTransform:  "--nav-link-transform",
  navHover:      "--nav-link-hover-style",
  footerStyle:   "--footer-style",
};

/**
 * Direct CSS var mappings for the design-preset token groups.
 * Keys not listed fall back to `--{group}-{kebab-key}`.
 */
const GRID_CSS_VARS: Record<string, string> = {
  columns:      "--grid-columns",
  gutter:       "--grid-gutter",
  contentWidth: "--content-width",
};

const RESPONSIVE_CSS_VARS: Record<string, string> = {
  sectionDesktop: "--section-py-desktop",
  sectionTablet:  "--section-py-tablet",
  sectionMobile:  "--section-py-mobile",
};

const ELEVATION_CSS_VARS: Record<string, string> = {
  mode:       "--elevation-mode",
  cardShadow: "--card-shadow",
};

/**
 * Parity fan-out for elevation (docs/design/root-token-propagation-audit.md): the
 * nested card shadows (proof / feature-grid cards) derive from --card-shadow at
 * :root, so a `cardShadow` override must also re-derive them.
 */
const ELEVATION_FANOUT: Record<string, string[]> = {
  cardShadow: ["--proof-card-shadow", "--feature-grid-card-shadow"],
};

const FOCUS_CSS_VARS: Record<string, string> = {
  ringWidth: "--focus-ring-width",
  ringColor: "--focus-ring-color",
};

/**
 * Button per-variant + geometry tokens. These map onto the existing --btn-*
 * custom properties already consumed by Button.tsx / theme.css.
 */
const BUTTON_CSS_VARS: Record<string, string> = {
  primaryFill:    "--btn-bg",
  primaryHover:   "--btn-hover-bg",
  primaryText:    "--btn-text",
  radius:         "--btn-radius",
  paddingX:       "--btn-px",
  paddingY:       "--btn-py",
  weight:         "--btn-font-weight",
  transform:      "--btn-text-transform",
  tracking:       "--btn-tracking",
  shadow:         "--btn-shadow",
  secondaryStyle: "--btn-secondary-style",
};

/**
 * Resolves all entries in one grouped token override into CSS var assignments,
 * writing them into the `vars` map.
 *
 * Applies named mappings for well-known keys; falls back to a
 * `--{group}-{kebab-key}` convention for any keys that have no explicit mapping.
 */
function resolveGroupVars(
  group:   string,
  entries: Readonly<Record<string, string>>,
  vars:    Record<string, string>,
): void {
  for (const [key, value] of Object.entries(entries)) {
    if (!value) continue;
    const kebab = toKebabCase(key);

    switch (group) {
      case "color": {
        const cssVarNames = COLOR_CSS_VARS[key];
        if (cssVarNames) {
          for (const v of cssVarNames) vars[v] = value;
        } else {
          vars[`--color-${kebab}`] = value;
        }
        break;
      }

      case "typography": {
        const cssVar = TYPOGRAPHY_CSS_VARS[key];
        vars[cssVar ?? `--typography-${kebab}`] = value;
        break;
      }

      case "radius": {
        const cssVar = RADIUS_CSS_VARS[key];
        vars[cssVar ?? `--radius-${kebab}`] = value;
        for (const extra of RADIUS_FANOUT[key] ?? []) vars[extra] = value;
        break;
      }

      case "spacing": {
        // Section-rhythm tokens get dedicated vars consumed by Section/Container;
        // everything else uses the generic --spacing-{kebab} convention.
        const special: Record<string, string> = {
          sectionPadding: "--section-py",
          container:      "--container",
          align:          "--content-align",
        };
        vars[special[key] ?? `--spacing-${kebab}`] = value;
        break;
      }
      case "border":    vars[`--border-${kebab}`]     = value; break;
      case "shadow":    vars[`--shadow-${kebab}`]     = value; break;
      case "motion":    vars[`--motion-${kebab}`]     = value; break;
      case "component": vars[`--component-${kebab}`]  = value; break;

      case "layout": {
        const cssVar = LAYOUT_CSS_VARS[key];
        vars[cssVar ?? `--layout-${kebab}`] = value;
        break;
      }

      // ── Design-preset token groups ──────────────────────────────────────────
      case "grid": {
        vars[GRID_CSS_VARS[key] ?? `--grid-${kebab}`] = value;
        break;
      }
      case "responsive": {
        vars[RESPONSIVE_CSS_VARS[key] ?? `--responsive-${kebab}`] = value;
        break;
      }
      case "elevation": {
        vars[ELEVATION_CSS_VARS[key] ?? `--elevation-${kebab}`] = value;
        for (const extra of ELEVATION_FANOUT[key] ?? []) vars[extra] = value;
        break;
      }
      case "focus": {
        vars[FOCUS_CSS_VARS[key] ?? `--focus-${kebab}`] = value;
        break;
      }
      case "button": {
        vars[BUTTON_CSS_VARS[key] ?? `--button-${kebab}`] = value;
        break;
      }
    }
  }
}

// ── Resolver ──────────────────────────────────────────────────────────────────

/**
 * Resolves a tenant's design settings into a flat set of CSS var overrides.
 *
 * Applies overrides in three passes (ascending priority):
 *   1. Preset radius table for the chosen ThemeKey.
 *   2. Legacy primaryColor / primaryFont / tokenOverrides.radius* fields.
 *   3. Grouped token overrides (color, typography, radius, spacing, …).
 *
 * Passing `null` — or a settings row where `design` is absent or partial —
 * produces `{ key: "default", vars: {} }` — no overrides.
 *
 * ─── Defensive reads ─────────────────────────────────────────────────────────
 *
 *   Every access into `settings.design.*` uses `?.` at each step because
 *   TenantSettings rows sourced from Supabase JSONB may omit the `design`
 *   object entirely (rows created before the field was added, or rows with
 *   partial writes).  The pattern `settings?.design.X` only guards against
 *   `settings` being null; it still crashes when `design` is undefined.
 *   All accesses are written as `settings?.design?.X` throughout this function.
 *
 * @param settings         The tenant's settings object, or null to use the defaults.
 * @param themeKeyOverride Optional ThemePresetKey resolved by the contextual theme
 *                         decision engine (resolveThemeDecision).  When provided,
 *                         this overrides `settings.design.theme` so contextual rules
 *                         (time-of-day, seasonal, campaign) can change the active
 *                         theme for a visitor's session without touching the DB.
 * @returns                A ResolvedTheme ready for `resolvedThemeToCSS()`.
 */
export function resolveThemeForTenant(
  settings:         TenantSettings | null,
  themeKeyOverride?: ThemePresetKey | null,
): ResolvedTheme {
  // Use the override when provided and valid — it comes from resolveThemeDecision()
  // and takes precedence over the tenant's stored design.theme.
  const overrideKey = themeKeyOverride && isThemePresetKey(themeKeyOverride)
    ? themeKeyOverride as unknown as ThemeKey
    : null;
  // Defensive: settings.design.theme must be a string.  It can be a non-string object
  // in the unlikely event that a data-write bug corrupted the DB (e.g. spreading a
  // string into numeric keys + a "preset" property).  Fall back to "default" in that
  // case so the homepage renders cleanly instead of throwing a React child error.
  const rawTheme = settings?.design?.theme;
  const storedKey: ThemeKey = typeof rawTheme === "string" ? rawTheme : "default";
  const key = overrideKey ?? storedKey;

  // ── 1. Base vars: full preset (curated themes) or radius delta (legacy) ──────
  //
  // For curated theme keys: emit all CSS vars from the full TenantTheme preset.
  // For legacy keys ("default", "minimal", "bold", "custom"): emit only the
  // radius delta — the CSS baseline from theme.css covers the rest, and legacy
  // token overrides (primaryColor, primaryFont) are applied in pass 2–3.
  const curatedVars = CURATED_THEME_VARS[key];
  const vars: Record<string, string> = curatedVars
    ? { ...curatedVars }
    : { ...PRESET_RADIUS_VARS[key] };

  // ── 2. Legacy primaryColor / primaryFont / flat tokenOverrides ─────────────
  //
  // primaryColor is a legacy single-value override that predates the curated
  // theme system.  For CURATED themes (dutch-orange, valentine-pink, etc.) the
  // full TenantTheme preset already defines all brand colours — including a
  // correct textBrand that is intentionally distinct from the primary button
  // colour.  Applying a stale primaryColor (e.g. the old indigo default that
  // was stored before the tenant switched theme) would overwrite --primary and
  // --text-brand back to purple, producing the unintended purple text bug.
  //
  // Rule: for curated themes, skip the legacy primaryColor override entirely.
  // The curated preset is the source of truth for all brand colours.
  // Operators who want to tweak individual tokens should use the grouped
  // tokenOverrides (level-3, applied below), not the legacy primaryColor field.

  if (settings?.design?.primaryColor && !curatedVars) {
    // Apply only for non-curated (legacy) themes.
    const c = settings.design.primaryColor;
    vars["--primary"]    = c;
    vars["--ring"]       = c;
    vars["--text-brand"] = c;
  }

  // Legacy primaryFont — only applied when typography override is explicitly enabled.
  // When override is off the active family's --font-sans wins, so injecting a stale
  // primaryFont here would silently mask the new family's body font.
  if (settings?.design?.primaryFont && settings?.design?.typographyOverrideEnabled === true) {
    vars["--font-sans"] = settings.design.primaryFont;
  }

  const to: TenantTokenOverrides | undefined = settings?.design?.tokenOverrides;

  if (to) {
    // Legacy flat radius overrides — applied before grouped radius so that
    // the grouped radius group (level 3) wins when both are present.
    if (to.radiusInteractive) vars["--radius-interactive"] = to.radiusInteractive;
    if (to.radiusCard)        vars["--radius-card"]        = to.radiusCard;
    if (to.radiusPopover)     vars["--radius-popover"]     = to.radiusPopover;

    // ── 3. Grouped token overrides (highest specificity) ──────────────────────
    //
    // Typography overrides are only applied when `typographyOverrideEnabled` is
    // explicitly `true`.  When the flag is absent or false the active theme
    // family's typography (already embedded in CURATED_THEME_VARS) wins, which
    // is what makes switching families produce visually distinct results.
    const typographyOverrideEnabled = settings?.design?.typographyOverrideEnabled === true;

    const GROUPS = [
      "color", "typography", "radius", "spacing",
      "border", "shadow", "motion", "component", "layout",
      // Design-preset token groups
      "grid", "responsive", "elevation", "focus", "button",
    ] as const;

    for (const group of GROUPS) {
      // Skip typography when the override toggle is off.
      if (group === "typography" && !typographyOverrideEnabled) continue;

      const groupOverrides = to[group as keyof TenantTokenOverrides] as
        | Readonly<Record<string, string>>
        | undefined;
      if (groupOverrides) {
        resolveGroupVars(group, groupOverrides, vars);
      }
    }

    // ── Heading capitals reach the blocks too ─────────────────────────────────
    //
    // typography.headingTransform maps to --heading-transform, which only plain
    // h1–h6 read (theme.css). Block headings read --block-heading-transform,
    // which the base theme pins to its own value, so a preset that sets its
    // headings in capitals got capitals on a few headings and not on the rest.
    // "none" is left alone: it is the default, and passing it on would switch
    // off the capitals a Style family sets for its blocks.
    const headingTransform = (to.typography as Readonly<Record<string, string>> | undefined)?.headingTransform;
    if (typographyOverrideEnabled && headingTransform && headingTransform !== "none") {
      vars["--block-heading-transform"] = headingTransform;
    }

    // ── Hero gradient (applied last so it wins over the solid foreground→hero
    // mapping above). When a preset supplies color.gradientHero, the hero
    // section background becomes that gradient instead of a flat colour.
    // `background: var(--hero-bg)` accepts a full gradient string, so no
    // component change is needed.
    const heroGradient = (to.color as Readonly<Record<string, string>> | undefined)?.gradientHero;
    if (heroGradient) {
      vars["--hero-bg"]          = heroGradient;
      vars["--section-hero-bg"]  = heroGradient;
      vars["--hero-dark-bg"]     = heroGradient;
    }

    // When a preset overrides the header foreground, the top-level nav links must
    // follow it too. Layer A (tenantThemeToCSS) pins --nav-link DIRECTLY from the
    // BASE theme's headerFg, which beats theme.css's `--nav-link: var(--header-fg)`
    // cascade — so an overridden white headerFg would otherwise leave the nav
    // links on the base (dark) colour, invisible on a dark custom header.
    const layoutOv = to.layout as Readonly<Record<string, string>> | undefined;
    if (layoutOv?.headerFg) {
      vars["--nav-link"] = layoutOv.headerFg;
      // The dropdown item text and the mobile-menu links read --nav-dropdown-text,
      // which is otherwise pinned to the base theme's muted grey and never follows
      // a preset. Re-pin it to the header foreground too so the main-menu dropdowns
      // and the mobile menu take the preset colour with readable contrast. The
      // hover colour (--nav-dropdown-link-hover-text -> brand) is left intact.
      vars["--nav-dropdown-text"] = layoutOv.headerFg;
      // The dropdown / mobile panel background (--nav-dropdown-bg) is pinned by the
      // base theme (Layer A: navDropdownBg ?? cardBg) and does not follow the
      // preset, so a light preset got a dark panel under the (now preset) text
      // -> dark-on-dark. Pin the panel to the preset headerBg so it forms a
      // coherent contrast pair with the headerFg text (light preset -> light
      // panel + dark text; dark preset -> dark panel + light text).
      if (layoutOv.headerBg) {
        vars["--nav-dropdown-bg"] = layoutOv.headerBg;
      }
    }
    // Keep the SCROLLED header consistent with the solid header colour. Without
    // this, --header-bg-scrolled defaults to near-white, so a dark custom header
    // (dark headerBg + white headerFg) turns white-on-white after scrolling and
    // the nav becomes invisible. An explicit headerBgScrolled still wins.
    if (layoutOv?.headerBg && !layoutOv.headerBgScrolled) {
      vars["--header-bg-scrolled"] = layoutOv.headerBg;
    }
    // Keep the section-tabs TOP BAND consistent with the header colour. Its links
    // read --nav-link (pinned above to the header foreground), so a dark custom
    // header (dark headerBg + white headerFg) otherwise left the band on the base
    // --bg-subtle (light) with white text -> invisible. Pin the band to the header
    // bg so band text and band surface form the same coherent pair as the header.
    // An explicit headerTopbandBg override (emitted above via LAYOUT_CSS_VARS) wins.
    if (layoutOv?.headerBg && !layoutOv.headerTopbandBg) {
      vars["--header-topband-bg"] = layoutOv.headerBg;
    }
  }

  // ── Card-on-dark separation (Layer B, card-only) ────────────────────────────
  //
  // A custom / gallery colour override can set a dark --card-bg (color.card) that
  // barely separates from the section it sits on (--section-subtle-bg, from
  // color.muted). Mirror the Layer A lift here so the CTA card reads as elevated
  // on the saved custom preset too: when the card is dark and its contrast with
  // the subtle section is below the just-noticeable bar, lift the card to
  // lighten(subtleBg, 0.12) and strengthen its border to mix(cardBg, text, 0.24).
  //
  // Curated themes already carry this lift from Layer A (CURATED_THEME_VARS is the
  // buildThemeVarsArray output), so their contrast is already >= the bar and this
  // is a no-op for them. Card-only: no other tokens are touched, and no stored
  // tenant data is modified (this is a pure render-time coherence pin).
  {
    const cardBgV = vars["--card-bg"];
    const subtleV = vars["--section-subtle-bg"] ?? vars["--bg-subtle"];
    if (cardBgV && subtleV && !isLight(subtleV)) {
      const sep = contrastRatio(cardBgV, subtleV);
      if (sep !== null && sep < 1.25) {
        const lifted = lighten(subtleV, 0.12);
        vars["--card-bg"] = lifted;
        vars["--card-border"] = mix(lifted, vars["--text"] ?? readableText(lifted), 0.24);
      }
    }
  }

  // ── Secondary-button readability (light-on-light) ───────────────────────────
  //
  // The secondary button pairs --btn-secondary-bg (brand tint, from the `muted`
  // group fan-out) with --btn-secondary-text (brand primary, from the `primary`
  // group). On a light tint plus a light/amber primary that pairing is
  // light-on-light (the "Lees cases" hero button is the visible symptom). Keep the
  // brand text only while it stays legible on the resolved tint (>= 4.5:1), else
  // flip to a readable colour. Mirror of the tenant-theme.ts derivation on the
  // custom/gallery override path; the tint surface itself is left unchanged.
  {
    const secBg = vars["--btn-secondary-bg"] ?? vars["--muted"] ?? vars["--bg-subtle"];
    const secText = vars["--btn-secondary-text"];
    if (secBg && secText) {
      const ratio = contrastRatio(secText, secBg);
      if (ratio !== null && ratio < 4.5) vars["--btn-secondary-text"] = readableText(secBg);
    }
  }

  // The badge is the same pair (brand tint with brand text) and gets the same
  // rule. In a dark preset the brand text is a bright amber, which on the light
  // tint made the tag above the hero headline yellow on yellow.
  {
    const badgeBg = vars["--badge-primary-bg"] ?? vars["--muted"] ?? vars["--bg-subtle"];
    const badgeText = vars["--badge-primary-text"];
    if (badgeBg && badgeText) {
      const ratio = contrastRatio(badgeText, badgeBg);
      if (ratio !== null && ratio < 4.5) vars["--badge-primary-text"] = readableText(badgeBg);
    }
  }

  readableNavHover(vars);

  return { key, vars };
}

/**
 * The colour, mixed step by step toward black or white until it reads on every
 * surface given (>= min). Keeps the brand hue where it can; plain readable text
 * when nothing in between is enough. Unparseable surfaces are skipped.
 */
export function readableTint(color: string, surfaces: string[], min = 4.5): string {
  const solid = surfaces.filter((s) => contrastRatio(s, s) !== null);
  if (!solid.length || contrastRatio(color, color) === null) return color;
  const reads = (c: string) => solid.every((s) => (contrastRatio(c, s) ?? 0) >= min);
  if (reads(color)) return color;
  const toward = readableText(solid[0]!);
  for (let t = 0.15; t < 1; t += 0.15) {
    const c = mix(color, toward, t);
    if (reads(c)) return c;
  }
  return toward;
}

/**
 * Nav hover colours on a dark header or dark dropdown panel.
 *
 * The hover colours follow the brand (--nav-link-hover from `secondary`, the
 * dropdown hover text from `primary`), while the header and the panel follow
 * the layout. On a navy header a blue hover was nearly invisible, and in the
 * mega menu with photos (no hover background) the hovered title vanished into
 * the panel: navy on navy. So: the top-level hover must read on the header,
 * and on a dark panel the hover background becomes a slight lift of the panel
 * (a light tint there is a white block on navy) and the hover text must read
 * on both, since some menu styles show it without the background.
 */
export function readableNavHover(vars: Record<string, string>): void {
  const headerBg = vars["--header-bg"];
  const linkHover = vars["--nav-link-hover"];
  if (headerBg && linkHover) vars["--nav-link-hover"] = readableTint(linkHover, [headerBg]);

  const panel = vars["--nav-dropdown-bg"];
  const hoverText = vars["--nav-dropdown-link-hover-text"];
  if (!panel || contrastRatio(panel, panel) === null || isLight(panel)) return;
  const hoverBg = vars["--nav-dropdown-link-hover-bg"];
  if (!hoverBg || isLight(hoverBg)) vars["--nav-dropdown-link-hover-bg"] = lighten(panel, 0.1);
  if (!hoverText) return;
  const surfaces = [panel, vars["--nav-dropdown-link-hover-bg"]!];
  // Mixing navy toward white ends in grey, which reads as switched off. The
  // top-level hover (fixed above) keeps the brand's lighter accent, so a
  // dropdown hover starts from that one, lightened further where needed.
  const reads = (c: string) => surfaces.every((sf) => (contrastRatio(c, sf) ?? 0) >= 4.5);
  const accent = vars["--nav-link-hover"];
  vars["--nav-dropdown-link-hover-text"] = reads(hoverText) ? hoverText
    : accent ? readableTint(accent, surfaces)
    : readableTint(hoverText, surfaces);
}

// ── CSS serialiser ─────────────────────────────────────────────────────────────

/**
 * Serialises a ResolvedTheme into an inline CSS `:root { … }` string.
 *
 * Returns an empty string when there are no overrides — safe to inject
 * unconditionally without emitting an empty `<style>` tag.
 *
 * @param theme  Output of resolveThemeForTenant().
 * @returns      A CSS string, e.g. ":root{--primary:#e63946;--radius-card:24px}"
 *               or "" when vars is empty.
 *
 * @example
 * const css = resolvedThemeToCSS(resolveThemeForTenant(tenant));
 * // In JSX:
 * {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
 */
export function resolvedThemeToCSS(theme: ResolvedTheme): string {
  const entries = Object.entries(theme.vars);
  if (entries.length === 0) return "";
  const body = entries.map(([k, v]) => `${k}:${v}`).join(";");
  return `:root{${body}}`;
}

/**
 * Parse a `--var: value` CSS declaration block (as produced by
 * resolvedThemeToCSS / tenantThemeToCSS) into a plain record of CSS custom
 * properties. Useful for applying a tenant's fully-resolved theme as an inline
 * `style` on a wrapper element — e.g. an isolated block-preview surface that
 * cannot rely on the site's `[data-site]` stylesheet being present.
 *
 * Tolerant of both `;`-terminated and `}`-terminated (final) declarations, so
 * the last variable in a `:root{…}` block is not dropped.
 */
export function cssDeclarationsToRecord(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(--[\w-]+)\s*:\s*([^;}]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    const k = m[1].trim();
    const v = m[2].trim();
    if (k && v) out[k] = v;
  }
  return out;
}
