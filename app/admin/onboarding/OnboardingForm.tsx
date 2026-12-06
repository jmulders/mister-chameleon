/**
 * OnboardingForm
 *
 * Client component — the create-tenant form for /admin/onboarding.
 *
 * ─── Fields ───────────────────────────────────────────────────────────────────
 *
 *   Tenant name     Display name (e.g. "Acme Corp")
 *   Tenant ID       URL-safe slug, auto-generated from name, manually editable
 *   Website URL     Primary hostname (e.g. "acme.com" or "https://acme.com")
 *   Package         starter / growth / pro — drives feature and block defaults
 *   CMS provider    sanity / storyblok / statamic / mock
 *   Theme preset    Filtered to the chosen package's allowedThemes
 *
 * ─── Slug auto-generation ─────────────────────────────────────────────────────
 *
 *   While the user has not manually edited the tenant ID field, it is kept in
 *   sync with the tenant name: lowercase, hyphens, max 32 chars.  The moment
 *   the user edits the ID field directly the auto-sync stops.
 *
 * ─── Package awareness ────────────────────────────────────────────────────────
 *
 *   The package selector shows each option's short description and indicative
 *   price from the PackageOption model (getAllPackageOptions).  Selecting a
 *   package updates the theme selector to only show themes allowed on that tier.
 *   If the current theme is not permitted by the newly selected package, it is
 *   reset to "default" automatically.
 *
 * ─── Submit flow ──────────────────────────────────────────────────────────────
 *
 *   1. User submits the form.
 *   2. createTenantFromOnboardingAction() is called via useTransition.
 *   3a. On success → success panel with link to the new tenant detail page.
 *   3b. On failure → field errors under each affected field + error banner.
 *   3c. Warnings → amber notice above the submit button.
 *
 * ─── Success state ────────────────────────────────────────────────────────────
 *
 *   The form is replaced by a success panel showing the new tenant ID, a link
 *   to /admin/tenants/<id>, and a "Create another" button that resets the form.
 */

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { getAllPackageOptions, getPackageDefinition } from "@/tenant";
import { Card, CardHeader, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/primitives/Text";
import { TenantReadinessChecklist } from "@/components/admin/TenantReadinessChecklist";
import { createTenantFromOnboardingAction } from "@/app/admin/tenants/actions";
import type { CreateTenantResult } from "@/app/admin/tenants/actions";
import type { PackageKey, CMSProviderName, ThemeKey, TenantSettings } from "@/tenant";
import { THEME_CATALOG } from "@/design-system/theme/presets";
import { ThemeSwatchGrid } from "@/components/admin/ThemeSwatchGrid";
import { DESIGN_PRESET_GALLERY } from "@/tenant/design-presets-gallery";
import { PresetGallery } from "@/app/admin/tenants/[tenantId]/design/_components/PresetGallery";
import { PresetColourExplorer } from "@/app/admin/tenants/[tenantId]/design/_components/PresetColourExplorer";
import { getThemeLayoutProfile } from "@/design-system/theme/layout-profiles";
import type { OnboardingInput } from "@/onboarding";
import { useFieldLabel } from "@/components/admin/use-field-label";

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

const ALL_CMS_PROVIDERS: readonly CMSProviderName[] = [
  "platform", "sanity", "storyblok", "statamic", "mock",
];

const CMS_DISPLAY: Record<CMSProviderName, string> = {
  platform:  "Platform (built-in)",
  sanity:    "Sanity",
  storyblok: "Storyblok",
  statamic:  "Statamic",
  mock:      "Mock (local / dev)",
};

// Platform originals have ThemeKey values that differ from their ThemePresetKey
// equivalents, so they are kept explicit here.  All curated themes are looked
// up from THEME_CATALOG automatically via themeLabel().
const PLATFORM_THEME_LABELS: Partial<Record<ThemeKey, string>> = {
  default: "Default",
  minimal: "Minimal",
  bold:    "Bold",
  custom:  "Custom",
};

/** Returns a display label for any ThemeKey — platform or curated. */
function themeLabel(key: ThemeKey): string {
  if (PLATFORM_THEME_LABELS[key]) return PLATFORM_THEME_LABELS[key]!;
  return THEME_CATALOG.find((e) => e.presetKey === key)?.label ?? key;
}

/** Minimum package hint for themes not available on every tier. */
const THEME_TIER_HINT: Partial<Record<ThemeKey, string>> = {
  minimal: "Growth or Pro",
  bold:    "Pro only",
  custom:  "Pro only",
};

type BadgeVariant = "default" | "primary" | "success" | "warning" | "error" | "outline";

const PACKAGE_DISPLAY: Record<PackageKey, string> = {
  starter: "Starter",
  growth:  "Growth",
  pro:     "Pro",
};

const PACKAGE_BADGE_VARIANT: Record<PackageKey, BadgeVariant> = {
  starter: "default",
  growth:  "primary",
  pro:     "success",
};

// Pre-compute package options once — pure constants, stable across renders.
const PACKAGE_OPTIONS = getAllPackageOptions();

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Converts a display name into a kebab-case tenant ID slug.
 * Strips non-alphanumeric characters, collapses whitespace/hyphens,
 * and clamps to 32 characters.
 */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

function limitDisplay(n: number): string {
  if (n === Infinity) return "Unlimited";
  if (n === 0)        return "None";
  return String(n);
}

// ─────────────────────────────────────────────────────────────────────────────
// FORM STATE
// ─────────────────────────────────────────────────────────────────────────────

interface FormState {
  tenantName:  string;
  tenantId:    string;
  websiteUrl:  string;
  packageKey:  PackageKey;
  cmsProvider: CMSProviderName;
  themePreset: ThemeKey;
  /** When set, a gallery preset is selected (applied as a complete look); themePreset is ignored. */
  galleryPresetId: string | null;
}

const DEFAULT_FORM: FormState = {
  tenantName:  "",
  tenantId:    "",
  websiteUrl:  "",
  packageKey:  "starter",
  cmsProvider: "mock",
  themePreset: "default",
  galleryPresetId: null,
};


// ─────────────────────────────────────────────────────────────────────────────
// STYLE CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

const inputBase = [
  "w-full rounded-lg border bg-white px-3 py-2",
  "text-sm text-neutral-900 placeholder:text-neutral-400",
  "focus:outline-none focus:ring-2",
  "disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400",
  "transition-colors",
].join(" ");

const inputNormal = "border-neutral-300 focus:border-brand-500 focus:ring-brand-200 focus:ring-2";
const inputError  = "border-error-400 focus:border-error-500 focus:ring-error-100";

function inputCls(hasError: boolean) {
  return cn(inputBase, hasError ? inputError : inputNormal);
}

const selectBase = [
  "w-full rounded-lg border bg-white px-3 py-2",
  "text-sm text-neutral-900",
  "focus:outline-none focus:ring-2",
  "disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400",
  "transition-colors",
].join(" ");

function selectCls(hasError: boolean) {
  return cn(selectBase, hasError ? inputError : inputNormal);
}

// ─────────────────────────────────────────────────────────────────────────────
// SUB-COMPONENTS
// ─────────────────────────────────────────────────────────────────────────────

/** Labelled form field with optional hint and error message. */
function Field({
  label,
  hint,
  error,
  required,
  children: rawChildren,
}: {
  label:    string;
  hint?:    string;
  error?:   string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const { htmlFor, children } = useFieldLabel(rawChildren);
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-neutral-700">
        {label}
        {required && <span className="ml-0.5 text-error-500" aria-hidden>*</span>}
      </label>
      {hint && (
        <p className="text-xs text-neutral-400">{hint}</p>
      )}
      {children}
      {error && (
        <p className="text-xs text-error-600" role="alert">{error}</p>
      )}
    </div>
  );
}

/**
 * Package summary strip — shows what the selected package includes.
 * Reuses the PackageOption model from getAllPackageOptions().
 */
function PackageSummaryStrip({ packageKey }: { packageKey: PackageKey }) {
  const opt = PACKAGE_OPTIONS.find((o) => o.key === packageKey);
  if (!opt) return null;

  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5">
      <p className="text-xs italic text-neutral-500">{opt.shortDescription}</p>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        <Chip label="Sites" value={limitDisplay(opt.limits.maxSites)} />
        <Chip label="Experiments" value={limitDisplay(opt.limits.maxExperiments)} />
        <Chip label="Variants / slot" value={limitDisplay(opt.limits.maxVariantsPerSlot)} />
        <Chip label="Price" value={opt.monthlyPriceLabel} />
      </div>
    </div>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex items-center gap-1 text-xs text-neutral-500">
      <span className="font-medium text-neutral-700">{value}</span>
      <span>{label.toLowerCase()}</span>
    </span>
  );
}

/** Section divider with a title. */
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
      {children}
    </p>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SETUP SUMMARY CARD
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A single labelled row in the setup summary card.
 * Shows a text label on the left and a value (plus optional badge) on the right.
 */
function SummaryRow({
  label,
  value,
  badge,
}: {
  label:   string;
  value:   string;
  badge?:  React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-neutral-100 py-2.5 last:border-0">
      <span className="text-xs text-neutral-500">{label}</span>
      <div className="flex items-center gap-2 text-right">
        <span className="text-xs font-medium text-neutral-800">{value}</span>
        {badge}
      </div>
    </div>
  );
}

/**
 * Compact summary of the configuration choices made during onboarding.
 * Shows: package (with tier badge), CMS provider (with dev-only warning if mock),
 * theme preset, and primary URL (with missing warning if blank).
 */
function SetupSummaryCard({
  tenant,
  websiteUrl,
}: {
  tenant:     TenantSettings;
  websiteUrl: string;
}) {
  const pkgLabel   = PACKAGE_DISPLAY[tenant.packageKey] ?? tenant.packageKey;
  const pkgVariant = PACKAGE_BADGE_VARIANT[tenant.packageKey] ?? "default";
  const cmsLabel   = CMS_DISPLAY[(tenant.cms?.provider ?? "mock") as CMSProviderName] ?? (tenant.cms?.provider ?? "mock");
  const themeLabelText = themeLabel((tenant.design?.theme ?? "default") as ThemeKey);
  const urlTrimmed = websiteUrl.trim();

  return (
    <Card padding="md" shadow="sm">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
          Setup summary
        </p>
      </div>
      <CardContent>
        <SummaryRow
          label="Package"
          value={pkgLabel}
          badge={
            <Badge variant={pkgVariant} size="sm">
              {pkgLabel}
            </Badge>
          }
        />
        <SummaryRow
          label="CMS provider"
          value={cmsLabel}
          badge={
            (tenant.cms?.provider ?? "mock") === "mock" ? (
              <Badge variant="warning" size="sm">Dev only</Badge>
            ) : undefined
          }
        />
        <SummaryRow
          label="Theme preset"
          value={themeLabelText}
        />
        <SummaryRow
          label="Primary URL"
          value={urlTrimmed || "not set"}
          badge={
            !urlTrimmed ? (
              <Badge variant="warning" size="sm">Missing</Badge>
            ) : undefined
          }
        />
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SUCCESS PANEL
// ─────────────────────────────────────────────────────────────────────────────

function SuccessPanel({
  tenant,
  websiteUrl,
  warnings,
  onCreateAnother,
}: {
  tenant:          TenantSettings;
  websiteUrl:      string;
  warnings?:       string[];
  onCreateAnother: () => void;
}) {
  const tenantId = tenant.tenantId;
  const isStatamic = tenant.cms?.provider === "statamic";

  return (
    <div className="max-w-2xl space-y-4">
      {/* Success card */}
      <Card className="border-success-200 bg-success-50">
        <CardContent>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success-500 text-white text-xs font-bold">
              ✓
            </span>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-success-800">
                Tenant created successfully
              </p>
              <p className="text-sm text-success-700">
                <span className="font-mono font-medium">{tenantId}</span>{" "}
                has been added to the tenant store.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Warnings from enforcement/substitutions */}
      {warnings && warnings.length > 0 && (
        <Card className="border-warning-200 bg-warning-50">
          <CardContent>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-warning-700">
              Settings adjusted
            </p>
            <ul className="space-y-1">
              {warnings.map((w, i) => (
                <li key={i} className="text-xs text-warning-700">
                  {w}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Setup summary — package, CMS, theme, URL */}
      <SetupSummaryCard tenant={tenant} websiteUrl={websiteUrl} />

      {/* A Statamic tenant goes straight on to the guided setup route; other
          tenants keep the before-launch checklist. */}
      {isStatamic ? (
        <p className="text-sm text-neutral-600">
          Next: set up the site. The Setup page takes you through it in a few steps, starting with the Statamic environment.
        </p>
      ) : (
        <TenantReadinessChecklist
          tenant={tenant}
          websiteUrl={websiteUrl}
          title="Before launch"
        />
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Link href={isStatamic ? `/admin/tenants/${tenantId}/setup` : `/admin/tenants/${tenantId}`}>
          <Button variant="primary" size="md">
            {isStatamic ? "Set up the site →" : "Go to tenant admin →"}
          </Button>
        </Link>
        <Button variant="outline" size="md" onClick={onCreateAnother}>
          Create another tenant
        </Button>
        <Link
          href="/admin/tenants"
          className="text-sm text-neutral-500 hover:text-neutral-700 transition-colors"
        >
          ← All tenants
        </Link>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// THEME PREVIEW CARD
// ─────────────────────────────────────────────────────────────────────────────


// Legacy — kept for reference, no longer used by ThemeFullPreview.
// const STORYBOOK_BASE =
//   typeof process !== "undefined"
//     ? (process.env.NEXT_PUBLIC_STORYBOOK_URL ?? "http://localhost:6006")
//     : "http://localhost:6006";

// Iframe thumbnail scaling — same constants as PresetPreviewViewer
const IFRAME_NATURAL_W = 1280;
const IFRAME_NATURAL_H = 900;
const THUMB_TARGET_W   = 256; // px — what we scale down to
const IFRAME_SCALE     = THUMB_TARGET_W / IFRAME_NATURAL_W; // ≈ 0.2

// ── Token extraction ──────────────────────────────────────────────────────────




function getStoryId(themeKey: ThemeKey): string | null {
  // Platform-internal themes (default/minimal/bold/custom) have no Storybook story.
  if (["default", "minimal", "bold", "custom"].includes(themeKey)) return null;
  const entry = THEME_CATALOG.find((e) => e.presetKey === themeKey);
  return entry?.preview?.[0]?.storyId ?? `themes-preview--${themeKey}`;
}



// ── ThemeFullPreview overlay ──────────────────────────────────────────────────


// ── LayoutPreview ─────────────────────────────────────────────────────────────
//
// Renders a realistic CSS screenshot mockup of a different website type per
// layout profile.  Each profile looks structurally distinct so theme cards
// are immediately recognisable as different kinds of site, not just recolours.
//
//  full-marketing   → SaaS hero with email capture + metrics + feature cards
//  corporate-standard → split-hero with UI mockup + numbered services + logos
//  content-first    → portfolio mosaic grid + article list
//  clean-landing    → minimal centred hero + product window + pricing cards




// ── ThemePreviewCard ──────────────────────────────────────────────────────────


// ─────────────────────────────────────────────────────────────────────────────
// STEP INDICATOR
// ─────────────────────────────────────────────────────────────────────────────

function StepIndicator({ current, total }: { current: 1 | 2; total: number }) {
  return (
    <div className="flex items-center gap-2">
      {Array.from({ length: total }, (_, i) => {
        const n = (i + 1) as 1 | 2;
        const done   = n < current;
        const active = n === current;
        return (
          <div key={n} className="flex items-center gap-2">
            <div
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                done   && "bg-indigo-500 text-white",
                active && "bg-indigo-100 text-indigo-700 ring-2 ring-indigo-300",
                !done && !active && "bg-neutral-100 text-neutral-400",
              )}
            >
              {done ? (
                <svg className="h-3.5 w-3.5" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2 6l3 3 5-5" />
                </svg>
              ) : n}
            </div>
            {n < total && (
              <div className={cn("h-px w-6 transition-colors", done ? "bg-indigo-300" : "bg-neutral-200")} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SELECTED THEME PILL
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Compact summary pill shown at the top of step 2 so the user
 * can see which theme they picked and jump back to change it.
 */
function SelectedThemePill({
  themeKey,
  onChangeClick,
}: {
  themeKey:      ThemeKey;
  onChangeClick: () => void;
}) {
  const label = themeLabel(themeKey);
  return (
    <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
            <path fillRule="evenodd" d="M4 2a2 2 0 00-2 2v11a3 3 0 106 0V4a2 2 0 00-2-2H4zm1 14a1 1 0 100-2 1 1 0 000 2zm5-1.757l4.9-4.9a2 2 0 000-2.828L13.485 5.1a2 2 0 00-2.828 0L10 5.757v8.486zM16 18H9.071l6-6H16a2 2 0 012 2v2a2 2 0 01-2 2z" clipRule="evenodd" />
          </svg>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-indigo-500">
            Selected theme
          </p>
          <p className="text-sm font-semibold text-neutral-900">{label}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onChangeClick}
        className="text-xs font-medium text-indigo-600 hover:text-indigo-800 transition-colors underline underline-offset-2"
      >
        Change
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN FORM
// ─────────────────────────────────────────────────────────────────────────────

export function OnboardingForm() {
  const [form, setForm]               = useState<FormState>(DEFAULT_FORM);
  const [slugEdited, setSlugEdited]   = useState(false);
  const [result, setResult]           = useState<CreateTenantResult | null>(null);
  const [isPending, startTransition]  = useTransition();
  const [step, setStep]               = useState<1 | 2>(1);

  // Show success panel when creation succeeded.
  if (result?.ok === true) {
    return (
      <SuccessPanel
        tenant={result.tenant}
        websiteUrl={form.websiteUrl}
        warnings={result.warnings}
        onCreateAnother={() => {
          setForm(DEFAULT_FORM);
          setSlugEdited(false);
          setResult(null);
          setStep(1);
        }}
      />
    );
  }

  // Field-level errors from the last failed submission.
  const fieldErrors = result?.ok === false ? (result.fieldErrors ?? {}) : {};
  const generalError = result?.ok === false ? result.error : null;

  // The package definition for the currently selected package key.
  const pkgDef        = getPackageDefinition(form.packageKey);
  const allowedThemes = pkgDef.allowedThemes as readonly ThemeKey[];

  // ── Field change handlers ───────────────────────────────────────────────────

  function handleNameChange(name: string) {
    setForm((prev) => ({
      ...prev,
      tenantName: name,
      // Keep slug in sync as long as the user hasn't manually edited it.
      tenantId: slugEdited ? prev.tenantId : slugify(name),
    }));
    setResult(null);
  }

  function handleSlugChange(slug: string) {
    setSlugEdited(true);
    setForm((prev) => ({ ...prev, tenantId: slug.toLowerCase() }));
    setResult(null);
  }

  function handlePackageChange(key: PackageKey) {
    const newPkg  = getPackageDefinition(key);
    const allowed = newPkg.allowedThemes as readonly ThemeKey[];
    // If the chosen theme isn't available on the new package, fall back to
    // "default" and offer the user a note (no hard reset — they picked it).
    const theme = allowed.includes(form.themePreset) ? form.themePreset : "default";
    setForm((prev) => ({ ...prev, packageKey: key, themePreset: theme }));
    setResult(null);
  }

  function handleField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setResult(null);
  }

  function selectGalleryPreset(presetId: string) {
    setForm((prev) => ({ ...prev, galleryPresetId: presetId }));
    setResult(null);
  }

  // ── Submit ──────────────────────────────────────────────────────────────────

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const input: OnboardingInput = {
      tenantId:    form.tenantId.trim(),
      tenantName:  form.tenantName.trim(),
      websiteUrl:  form.websiteUrl.trim(),
      packageKey:  form.packageKey,
      cmsProvider: form.cmsProvider,
      themePreset: form.themePreset,
      ...(form.galleryPresetId ? { galleryPresetId: form.galleryPresetId } : {}),
    };

    startTransition(async () => {
      const res = await createTenantFromOnboardingAction(input);
      setResult(res);
    });
  }

  // ── Step 1: Theme picker ────────────────────────────────────────────────────

  if (step === 1) {
    return (
      <div className="space-y-8">

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
              Step 1 of 2
            </p>
            <h2 className="mt-0.5 text-xl font-semibold text-neutral-900">
              Choose a theme
            </h2>
            <p className="mt-1 text-sm text-neutral-500">
              The theme determines the visual style and which adaptive blocks are active by default.
              You can change this later from the tenant admin.
            </p>
          </div>
          <div className="shrink-0 pt-1">
            <StepIndicator current={1} total={2} />
          </div>
        </div>

        {/* ── Design presets: the same gallery as the tenant's Design tab ── */}
        <section aria-labelledby="ob-presets-h" className="space-y-4">
          <div>
            <h3 id="ob-presets-h" className="text-sm font-semibold text-neutral-900">Design presets</h3>
            <p className="mt-0.5 text-xs text-neutral-500">
              The same presets as on a tenant&apos;s Design tab. Select one and it is applied as a complete look when the
              tenant is created.
            </p>
          </div>
          <PresetColourExplorer onSelect={selectGalleryPreset} selectedId={form.galleryPresetId} />
          <PresetGallery onSelect={selectGalleryPreset} selectedId={form.galleryPresetId} disabled={isPending} />
        </section>


        {/* ── Selected-theme blueprint ── updates live as you click cards ── */}
        {form.galleryPresetId ? (
          <div className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
            {DESIGN_PRESET_GALLERY.find((p) => p.id === form.galleryPresetId)?.name ?? "Preset"} selected. It will be applied as a complete look, colours, cards,
            buttons and typography: when the tenant is created.
          </div>
        ) : (
          <ThemeBlueprintCard themeKey={form.themePreset} />
        )}

        {/* Navigation */}
        <div className="flex items-center gap-4 pt-2">
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => setStep(2)}
          >
            Next: tenant details →
          </Button>
          <Link
            href="/admin/tenants"
            className="text-sm text-neutral-500 hover:text-neutral-700 transition-colors"
          >
            Cancel
          </Link>
        </div>

      </div>
    );
  }

  // ── Step 2: Details + submit ────────────────────────────────────────────────

  // Warn when the chosen theme is not available on the selected package.
  const themeNotInPackage =
    form.themePreset !== "default" &&
    !allowedThemes.includes(form.themePreset);

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-2xl space-y-6">

      {/* ── Step header ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Step 2 of 2
          </p>
          <h2 className="mt-0.5 text-xl font-semibold text-neutral-900">
            Tenant details
          </h2>
        </div>
        <StepIndicator current={2} total={2} />
      </div>

      {/* ── Selected theme pill ──────────────────────────────────────────── */}
      <SelectedThemePill
        themeKey={form.themePreset}
        onChangeClick={() => setStep(1)}
      />

      {/* Theme / package mismatch notice */}
      {themeNotInPackage && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The selected theme <strong>{themeLabel(form.themePreset)}</strong> is not
          available in the selected package. After creation the default theme will be used instead, 
          or choose a higher-tier package.
        </div>
      )}

      {/* ── Card 1: Identity ────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <SectionTitle>Identity</SectionTitle>
          <Text variant="h4">Tenant details</Text>
          <p className="text-xs text-neutral-400">
            The name and slug uniquely identify this client across the platform.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">

          {/* Tenant name */}
          <Field
            label="Tenant name"
            hint="Human-readable display name, e.g. 'Acme Corp'"
            error={fieldErrors.tenantName}
            required
          >
            <input
              type="text"
              value={form.tenantName}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Acme Corp"
              autoComplete="off"
              className={inputCls(!!fieldErrors.tenantName)}
            />
          </Field>

          {/* Tenant ID / slug */}
          <Field
            label="Tenant ID (slug)"
            hint="Lowercase, hyphens only, max 32 chars, auto-generated from name"
            error={fieldErrors.tenantId}
            required
          >
            <div className="relative">
              <input
                type="text"
                value={form.tenantId}
                onChange={(e) => handleSlugChange(e.target.value)}
                placeholder="acme-corp"
                autoComplete="off"
                spellCheck={false}
                className={cn(inputCls(!!fieldErrors.tenantId), "pr-20 font-mono")}
              />
              {!slugEdited && form.tenantId && (
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
                  <Badge variant="default" size="sm">auto</Badge>
                </span>
              )}
            </div>
          </Field>

          {/* Website URL */}
          <Field
            label="Primary website URL"
            hint="The client's production domain, e.g. 'acme.com' or 'https://acme.com'"
            error={fieldErrors.websiteUrl}
            required
          >
            <input
              type="text"
              value={form.websiteUrl}
              onChange={(e) => handleField("websiteUrl", e.target.value)}
              placeholder="acme.com"
              autoComplete="off"
              className={inputCls(!!fieldErrors.websiteUrl)}
            />
          </Field>
        </CardContent>
      </Card>

      {/* ── Card 2: Package & Configuration ─────────────────────────────── */}
      <Card>
        <CardHeader>
          <SectionTitle>Package &amp; configuration</SectionTitle>
          <Text variant="h4">Platform settings</Text>
          <p className="text-xs text-neutral-400">
            The package sets feature entitlements and block access. CMS can be
            refined on the tenant detail page after creation.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">

          {/* Package */}
          <Field
            label="Package"
            error={fieldErrors.packageKey}
            required
          >
            <select
              value={form.packageKey}
              onChange={(e) => handlePackageChange(e.target.value as PackageKey)}
              className={selectCls(!!fieldErrors.packageKey)}
            >
              {PACKAGE_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                  {opt.monthlyPriceLabel ? `: ${opt.monthlyPriceLabel}` : ""}
                </option>
              ))}
            </select>
          </Field>

          {/* Package summary */}
          <PackageSummaryStrip packageKey={form.packageKey} />

          {/* CMS provider */}
          <Field
            label="CMS provider"
            hint="Credentials are configured after creation. Use 'Mock' for dev / staging tenants."
            error={fieldErrors.cmsProvider}
            required
          >
            <select
              value={form.cmsProvider}
              onChange={(e) => handleField("cmsProvider", e.target.value as CMSProviderName)}
              className={selectCls(!!fieldErrors.cmsProvider)}
            >
              {ALL_CMS_PROVIDERS.map((p) => (
                <option key={p} value={p}>{CMS_DISPLAY[p]}</option>
              ))}
            </select>
          </Field>

        </CardContent>
      </Card>

      {/* ── General error banner ─────────────────────────────────────────── */}
      {generalError && (
        <div
          className="rounded-lg border border-error-200 bg-error-50 px-4 py-3"
          role="alert"
        >
          <p className="text-sm font-medium text-error-700">{generalError}</p>
        </div>
      )}

      {/* ── Submit row ───────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-4 pt-2">
        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={() => setStep(1)}
          disabled={isPending}
        >
          ← Terug
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={isPending}
          disabled={isPending}
        >
          {isPending ? "Creating…" : "Create tenant"}
        </Button>
        <Link
          href="/admin/tenants"
          className="text-sm text-neutral-500 hover:text-neutral-700 transition-colors"
        >
          Annuleren
        </Link>
      </div>
    </form>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ThemeBlueprintCard
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Shows the structural blueprint of the selected theme — which adaptive
 * context blocks are enabled by default and what the layout profile is called.
 *
 * Updates live as the user selects a different theme swatch.
 */
function ThemeBlueprintCard({ themeKey }: { themeKey: ThemeKey }) {
  const profile = getThemeLayoutProfile(themeKey);

  const BLOCK_ICONS: Record<string, string> = {
    hero:         "🎯",
    proof:        "⭐",
    cta:          "📣",
    conversion:   "📋",
    notification: "🔔",
  };

  return (
    <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-4">
      <div className="flex items-start gap-3">
        {/* Left: layout icon */}
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
            <path fillRule="evenodd" d="M3 4a1 1 0 000 2h14a1 1 0 100-2H3zm0 4a1 1 0 000 2h14a1 1 0 100-2H3zm0 4a1 1 0 000 2h8a1 1 0 100-2H3z" clipRule="evenodd" />
          </svg>
        </div>

        {/* Right: content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap mb-1">
            <span className="text-sm font-semibold text-neutral-900">{profile.label}</span>
            <span className="text-xs text-neutral-500 italic">{profile.description}</span>
          </div>

          {/* Block inventory */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5 mt-2">
            {profile.highlights.map((highlight, i) => {
              const blockKey = profile.contextBlocks[i] ?? "";
              const icon = BLOCK_ICONS[blockKey] ?? "✓";
              return (
                <div key={i} className="flex items-center gap-2 text-xs text-neutral-700 py-0.5">
                  <span className="text-sm leading-none">{icon}</span>
                  <span>{highlight}</span>
                </div>
              );
            })}
          </div>

          <p className="mt-2 text-[11px] text-neutral-400">
            You can enable or disable additional blocks after creation via the admin.
          </p>
        </div>
      </div>
    </div>
  );
}
