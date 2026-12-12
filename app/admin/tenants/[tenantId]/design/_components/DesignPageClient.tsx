/**
 * DesignPageClient
 *
 * Client-side tab shell for the tenant design page.  Splits the design system
 * into focused tabs:
 *
 *   Presets    — complete-look presets, grouped by category
 *   Builder    — compose a custom look with a live preview
 *   Header & footer (id "layout") — header / footer shape, menu, decoration, logos
 *   Typography — font stacks, role mapping, and sizing controls
 *   Advanced   — full token editor (colors, radius, spacing, …) + JSON import
 *
 * Theme switching by rule now lives at Personalisatie → Thema-switching
 * (/theme-switching), not as a Design tab.
 *
 * The server component (page.tsx) fetches all required data and passes it down
 * here; this component only renders the panels.
 *
 * The tab strip lives in the shared TenantSubNav secondary row so it matches the
 * sub-nav on Content/Personalization/Audience exactly (same component, same
 * position, same size). Selection travels through the `?tab=` search param.
 *
 * ─── Typography override state ────────────────────────────────────────────────
 *
 *   `overrideEnabled` is held in local state (not derived from the server prop
 *   at render time) so that:
 *
 *   a) The DesignTokenEditor shows/hides IMMEDIATELY when the user toggles —
 *      no page reload required.
 *   b) The toggle is ALWAYS visible regardless of whether a theme family is
 *      selected, because the panel no longer returns null on missing family.
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { BlockTypeEffectsEditor } from "@/components/admin/effects/BlockTypeEffectsEditor";
import type { CSSProperties }      from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { PresetGallery }        from "./PresetGallery";
import { PresetBuilder }        from "./PresetBuilder";
import { LayoutVariantEditor }  from "./LayoutVariantEditor";
import { DecorationPicker }     from "./DecorationPicker";
import { BlockTokenSetsEditor } from "./BlockTokenSetsEditor";
import { SiteDesignTokensEditor } from "./SiteDesignTokensEditor";
import { DesignTokenSetsLibrary } from "./DesignTokenSetsLibrary";
import { EffectsEditor } from "./EffectsEditor";
import type { EffectSet } from "@/design-system/effects/effect-ref";
import { ImportThemePreset } from "./ImportThemePreset";
import { PresetColourExplorer } from "./PresetColourExplorer";
import type { DesignTokenSet } from "@/lib/design-token-sets/design-token-sets-store";
import { ResetDesignButton }    from "./ResetDesignButton";
import { DesignTokenEditor }    from "@/components/admin/DesignTokenEditor";
import { saveVisualTokensAction } from "@/app/admin/tenants/[tenantId]/actions";
import type { TenantDesignSettings, TenantBrandingSettings, ThemeKey } from "@/tenant/types";
import { BrandingEditor } from "./BrandingEditor";
import {
  getFeaturedFamilyForPreset,
  getFamilyTypographyDefaults,
  isHeadingFontOverridden,
  isBodyFontOverridden,
  shortFontName,
} from "@/design-system/theme/style-defaults";
import type { FeaturedFamilyKey } from "@/design-system/theme/theme-families.config";

// ── Types ─────────────────────────────────────────────────────────────────────

type DesignTab = "theme" | "customize" | "layout" | "typography" | "block-styles" | "motion";

interface TabDef {
  id:          DesignTab;
  label:       string;
  description: string;
}

const TABS: readonly TabDef[] = [
  {
    id:          "theme",
    label:       "Theme",
    description: "Pick a curated look, explore by colour, and see what is applied",
  },
  {
    id:          "customize",
    label:       "Customize",
    description: "Build a custom look, import/save token sets, and fine-tune every token",
  },
  {
    // "Layout" until 12 Dec 2026 (owner: "is dat logisch?"). The tab holds the
    // header, footer, menu, decoration and logos; the id stays for old links.
    id:          "layout",
    label:       "Header & footer",
    description: "Header and footer shape, menu, decoration and logos",
  },
  {
    id:          "typography",
    label:       "Typography",
    description: "Fonts, sizes, and line height",
  },
  {
    id:          "block-styles",
    label:       "Block styles",
    description: "Per-block design tokens and reusable token sets",
  },
  {
    // Its own tab since 11 Dec 2026 (owner): as step 3 at the bottom of a long
    // Block styles page it was hard to find.
    id:          "motion",
    label:       "Motion",
    description: "How blocks appear and draw attention: per block type, for all blocks, named effect sets",
  },
] as const;

export interface DesignPageClientProps {
  tenantId:     string;
  activeTheme?: ThemeKey | null;
  design:       TenantDesignSettings;
  /** Tenant-owned brand logos (light/dark), edited in the Layout tab. */
  branding?:    TenantBrandingSettings;
  /** Saved design token sets (library) available to this tenant. */
  tokenSets:    DesignTokenSet[];
  /** Saved declarative-effect sets (library) available to this tenant. */
  effectSets:   EffectSet[];
}

// ── Active tab resolution ─────────────────────────────────────────────────────
//
// The tab strip itself is NOT rendered here — it lives in the shared
// TenantSubNav secondary row (components/admin/TenantSubNav.tsx), so the Design
// tabs sit in exactly the same position and at the same size as the sub-nav on
// Content, Personalization, Audience, etc. Those links point at
// /design?tab=<id>; this component only reads that param back.

const TAB_IDS: readonly string[] = TABS.map((t) => t.id);

function isDesignTab(value: string | null): value is DesignTab {
  return value !== null && TAB_IDS.includes(value);
}

// ── Tab panel wrapper ─────────────────────────────────────────────────────────

interface TabPanelProps {
  id:       DesignTab;
  active:   DesignTab;
  children: React.ReactNode;
}

/** Short, stable fingerprint of the saved design (djb2 over its JSON). */
function designFingerprint(design: unknown): string {
  const text = JSON.stringify(design) ?? "";
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function TabPanel({ id, active, children }: TabPanelProps) {
  // Plain section, not role="tabpanel": the strip that selects it is now a set
  // of navigation links in TenantSubNav, not an ARIA tablist, so a tabpanel
  // role here would reference a non-existent tab element.
  return (
    <div id={`tab-panel-${id}`} hidden={id !== active}>
      {children}
    </div>
  );
}

// ── Section heading used inside each tab ──────────────────────────────────────

function TabSectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <div style={{ marginBottom: "1.5rem" }}>
      <p style={{
        fontSize:   "0.6875rem",
        fontWeight: 600,
        color:      "#9ca3af",
        textTransform: "uppercase",
        letterSpacing: "0.06em",
        margin:     "0 0 0.25rem",
      }}>
        {title}
      </p>
      <p style={{ fontSize: "0.8125rem", color: "#6b7280", margin: 0 }}>
        {description}
      </p>
    </div>
  );
}

// ── FamilyTypographyPanel ─────────────────────────────────────────────────────
//
// Shown at the top of the Typography tab.  The toggle is ALWAYS rendered —
// it is not conditioned on whether a theme family is active.
//
// ── Override model ─────────────────────────────────────────────────────────────
//
//   OFF (default / overrideEnabled === false):
//     The applied preset's typography is used as-is (a featured family's fonts
//     when the preset has one, otherwise the base-theme fonts).
//     tokenOverrides.typography values are stored but NOT applied at runtime.
//     Fields below are locked.
//
//   ON (overrideEnabled === true):
//     tokenOverrides.typography values are merged on top of the preset defaults
//     at the highest specificity layer.  Fields below are editable.
//     Override persists across preset switches until explicitly cleared.
//
// ── Actions ────────────────────────────────────────────────────────────────────
//
//   Toggle ON  → saves typographyOverrideEnabled: true   + updates local state
//   Toggle OFF → saves typographyOverrideEnabled: false  + updates local state
//   Reset      → clears ALL typography token overrides + sets flag to false

interface FamilyTypographyPanelProps {
  tenantId:        string;
  design:          TenantDesignSettings;
  /**
   * Current override state — controlled by DesignPageClient so the
   * DesignTokenEditor gate reacts immediately without a page reload.
   */
  overrideEnabled: boolean;
  /**
   * Callback to update parent state optimistically on toggle / reset.
   */
  onOverrideChange: (enabled: boolean) => void;
}

/** All typography token keys managed by VisualTokenFields — used in full reset. */
const ALL_TYPOGRAPHY_CLEAR = {
  fontSans:         "",
  fontMono:         "",
  fontSerif:        "",
  baseFontSize:     "",
  lineHeightBase:   "",
  fontHeading:      "",
  fontBody:         "",
  fontUI:           "",
  fontCode:         "",
} as const;

function FamilyTypographyPanel({
  tenantId,
  design,
  overrideEnabled,
  onOverrideChange,
}: FamilyTypographyPanelProps) {
  const [pending, startTransition] = useTransition();
  const [actionDone, setActionDone] = useState<"reset" | "toggled" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const router = useRouter();

  // ── Derive active family (informational display only) ─────────────────────
  // The active family is derived from the applied theme preset. A preset with
  // no featured family (e.g. a colour preset applied as theme "custom") yields
  // null; the toggle is still rendered and functional in that case.
  const activeFamilyKey: FeaturedFamilyKey | null =
    design.theme ? getFeaturedFamilyForPreset(String(design.theme)) : null;

  const familyDefaults = activeFamilyKey ? getFamilyTypographyDefaults(activeFamilyKey) : null;
  const familyLabel    = activeFamilyKey
    ? activeFamilyKey.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")
    : null;

  // ── Override detection (for informational display when flag is ON) ────────
  const storedHeading = design.tokenOverrides?.typography?.fontHeading as string | undefined;
  const storedBody    = design.tokenOverrides?.typography?.fontBody    as string | undefined;
  const headingOverridden = overrideEnabled && activeFamilyKey
    ? isHeadingFontOverridden(storedHeading, activeFamilyKey)
    : false;
  const bodyOverridden    = overrideEnabled && activeFamilyKey
    ? isBodyFontOverridden(storedBody, activeFamilyKey)
    : false;

  // Are there any stored overrides (regardless of flag) — relevant for reset label.
  const hasStoredOverrides =
    Object.keys(design.tokenOverrides?.typography ?? {}).some(
      (k) => !k.endsWith("Source"),
    );

  // ── Handlers ─────────────────────────────────────────────────────────────
  // Both used to show a tick whatever the save returned, and never refreshed,
  // so the form stayed stale and re-enabling brought cleared fonts back.
  function handleToggle() {
    const next = !overrideEnabled;
    setActionDone(null);
    setActionError(null);
    // Optimistic update — parent gate flips immediately, server persists async
    onOverrideChange(next);
    startTransition(async () => {
      const r = await saveVisualTokensAction(tenantId, {
        typographyOverrideEnabled: next,
      });
      if (!r.ok) {
        onOverrideChange(!next);
        setActionError(r.errors?.join(", ") ?? "Could not save.");
        return;
      }
      setActionDone("toggled");
      router.refresh();
    });
  }

  function handleReset() {
    const before = overrideEnabled;
    setActionDone(null);
    setActionError(null);
    // Optimistic update — disable override immediately
    onOverrideChange(false);
    startTransition(async () => {
      const r = await saveVisualTokensAction(tenantId, {
        ...ALL_TYPOGRAPHY_CLEAR,
        typographyOverrideEnabled: false,
      });
      if (!r.ok) {
        onOverrideChange(before);
        setActionError(r.errors?.join(", ") ?? "Could not reset.");
        return;
      }
      setActionDone("reset");
      router.refresh();
    });
  }

  // ── Colour tokens ─────────────────────────────────────────────────────────
  const borderColor  = overrideEnabled ? "#fed7aa" : "#e5e7eb";
  const bgColor      = overrideEnabled ? "#fff7ed" : "#f9fafb";
  const badgeBg      = overrideEnabled ? "#fff7ed" : "#f3f4f6";
  const badgeBorder  = overrideEnabled ? "#fed7aa" : "#e5e7eb";
  const badgeColor   = overrideEnabled ? "#c2410c" : "#6b7280";

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div data-tour="design-typography-override" style={{
      marginBottom: "1.5rem",
      padding:      "0.875rem 1rem",
      borderRadius: "0.5rem",
      border:       `1px solid ${borderColor}`,
      background:   bgColor,
    }}>

      {/* ── Header row: toggle + family badge ─────────────────────────────── */}
      <div style={{
        display:     "flex",
        alignItems:  "center",
        gap:         "0.625rem",
        marginBottom: familyDefaults ? "0.75rem" : "0",
        flexWrap:    "wrap",
      }}>

        {/* ── Choice — ALWAYS rendered, never gated. Saves at once. ────────── */}
        <div role="radiogroup" aria-label="Fonts" style={{ display: "inline-flex", border: "1px solid #d1d5db", borderRadius: 8, overflow: "hidden", flexShrink: 0 }}>
          {([[false, "Theme fonts"], [true, "My own fonts"]] as const).map(([value, label]) => {
            const active = overrideEnabled === value;
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={pending}
                onClick={() => { if (!active) handleToggle(); }}
                style={{
                  padding: "0.35rem 0.75rem", fontSize: "0.75rem", fontWeight: 600, border: 0,
                  background: active ? "#4f46e5" : "#fff", color: active ? "#fff" : "#374151",
                  cursor: pending ? "default" : "pointer", opacity: pending ? 0.6 : 1,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Family badge — only shown when a family is active */}
        {familyLabel && (
          <span style={{
            display:      "inline-flex",
            alignItems:   "center",
            padding:      "1px 8px",
            borderRadius: "9999px",
            fontSize:     "0.6875rem",
            fontWeight:   600,
            background:   badgeBg,
            color:        badgeColor,
            border:       `1px solid ${badgeBorder}`,
          }}>
            {familyLabel}
            {familyDefaults && (
              <span style={{ fontWeight: 400, marginLeft: "4px", opacity: 0.75 }}>
                · {shortFontName(familyDefaults.headingFont)}
              </span>
            )}
          </span>
        )}

        {/* No featured family — fonts come from the applied preset */}
        {!familyLabel && (
          <span style={{ fontSize: "0.75rem", color: "#9ca3af" }}>
            Fonts come from the applied preset
          </span>
        )}

        {actionError && !pending && (
          <span style={{ fontSize: "0.6875rem", color: "#b91c1c", fontWeight: 500 }}>{actionError}</span>
        )}

        {/* Status confirmation */}
        {actionDone && !pending && (
          <span style={{ fontSize: "0.6875rem", color: "#15803d", fontWeight: 500 }}>
            {actionDone === "reset"
              ? "Back to the theme fonts"
              : overrideEnabled
                ? "Saved: pick your fonts below"
                : "Saved: the theme fonts apply"}
          </span>
        )}
      </div>

      {/* ── Font defaults summary (only when family is known) ────────────── */}
      {familyDefaults && (
        <div style={{
          display:       "flex",
          flexDirection: "column",
          gap:           "4px",
          marginBottom:  overrideEnabled ? "0.75rem" : "0",
        }}>
          {(["heading", "body"] as const).map((role) => {
            const fontStack     = role === "heading" ? familyDefaults.headingFont : familyDefaults.bodyFont;
            const storedValue   = role === "heading" ? storedHeading : storedBody;
            const isOverridden  = role === "heading" ? headingOverridden : bodyOverridden;
            const label         = role === "heading" ? "Heading:" : "Body:";

            return (
              <div key={role} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.75rem" }}>
                <span style={{ color: "#9ca3af", width: "58px", flexShrink: 0 }}>{label}</span>
                {overrideEnabled && isOverridden ? (
                  <>
                    <span style={{ fontWeight: 600, color: "#c2410c" }}>
                      {storedValue ? shortFontName(storedValue) : "—"}
                    </span>
                    <span style={{ color: "#9ca3af" }}>overrides</span>
                    <span style={{ color: "#6b7280" }}>{shortFontName(fontStack)}</span>
                  </>
                ) : (
                  <span style={{ fontWeight: 600, color: overrideEnabled ? "#374151" : "#15803d" }}>
                    {shortFontName(fontStack)}
                    <span style={{ fontWeight: 400, color: "#9ca3af", marginLeft: "4px" }}>
                      {overrideEnabled
                        ? "(theme font, not changed)"
                        : "(theme font)"}
                    </span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Hint when override is OFF ─────────────────────────────────────── */}
      {!overrideEnabled && (
        <p style={{
          fontSize:   "0.75rem",
          color:      "#6b7280",
          margin:     familyDefaults ? "0.5rem 0 0" : "0.375rem 0 0",
          lineHeight: 1.5,
        }}>
          {familyLabel
            ? "The font editor below is locked. Enable the override to customise font stacks for this tenant."
            : "Fonts come from the applied preset. Enable the override to customise individual stacks."}
        </p>
      )}

      {/* ── Reset button (shown when flag is ON or stored values exist) ───── */}
      {(overrideEnabled || hasStoredOverrides) && (
        <div data-tour="design-typography-reset" style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.75rem" }}>
          <button
            type="button"
            onClick={handleReset}
            disabled={pending}
            style={{
              padding:      "0.25rem 0.625rem",
              borderRadius: "0.375rem",
              border:       "1px solid #d1d5db",
              background:   "#fff",
              color:        "#374151",
              fontSize:     "0.6875rem",
              fontWeight:   500,
              cursor:       pending ? "default" : "pointer",
              opacity:      pending ? 0.6 : 1,
              transition:   "opacity 0.12s ease",
            }}
          >
            {pending ? "Resetting…" : "Forget my fonts"}
          </button>
          <span style={{ fontSize: "0.6875rem", color: "#9ca3af" }}>
            Removes the fonts you picked and goes back to the theme fonts
          </span>
        </div>
      )}
    </div>
  );
}

// ── DesignPageClient ──────────────────────────────────────────────────────────

/**
 * Compact "Currently applied" overview for the Presets tab: the active theme
 * plus how much has been customised on top of it. Read-only summary; the actual
 * actions are reused from where they already live (Reset design above, and the
 * clear/remove controls on the Block styles tab).
 */
function CurrentlyAppliedCard({
  activeTheme,
  design,
}: {
  activeTheme?: ThemeKey | null;
  design:       TenantDesignSettings;
}) {
  const themeName      = activeTheme ?? "default";
  const siteTokenCount = Object.keys(design.defaultTokens ?? {}).length;
  const blockSetCount  = design.blockTokenSets?.length ?? 0;

  const pill: CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.75rem",
    padding: "2px 9px", borderRadius: 999, border: "1px solid #e5e7eb", background: "#f9fafb", color: "#374151",
  };

  return (
    <div style={{
      marginBottom: "1rem", padding: "0.85rem 1rem", borderRadius: "0.625rem",
      border: "1px solid #e5e7eb", background: "#fff",
    }}>
      <div style={{ fontSize: "0.6875rem", fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: "#94a3b8", marginBottom: 8 }}>
        Currently applied
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span style={{ ...pill, borderColor: "#c7d2fe", background: "#eef2ff", color: "#4338ca", fontWeight: 600 }}>
          Theme: {themeName}
        </span>
        <span style={pill}>
          Site design tokens: {siteTokenCount > 0 ? `${siteTokenCount} set` : "none"}
        </span>
        <span style={pill}>
          Block token sets: {blockSetCount}
        </span>
      </div>
      <p style={{ fontSize: "0.75rem", color: "#94a3b8", margin: "8px 0 0" }}>
        Reset everything to the platform default with <strong>Reset design</strong> above. Edit the site tokens and
        block token sets on the <strong>Blocks</strong> tab.
      </p>
    </div>
  );
}

// ── Parts inside a tab ────────────────────────────────────────────────────────
//
// Block styles and Motion each show one part at a time (owner, 12 Dec 2026:
// "een lange lijst"). The part follows the URL hash (#bs-sets, #motion-sets…),
// so links into a part keep working and the browser back button too.

function useHashPart<T extends string>(parts: readonly { id: T }[], fallback: T): [T, (id: T) => void] {
  const [part, setPart] = useState<T>(fallback);
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1);
      const hit = parts.find((p) => p.id === h);
      if (hit) setPart(hit.id);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [parts]);
  const choose = (id: T) => {
    setPart(id);
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${id}`);
  };
  return [part, choose];
}

function PartTabs<T extends string>({ label, parts, active, onChoose, tourTarget }: {
  label: string; parts: readonly { id: T; title: string; sub: string }[]; active: T; onChoose: (id: T) => void; tourTarget: string;
}) {
  return (
    <div role="tablist" aria-label={label} data-tour={tourTarget} className="mb-6 grid grid-cols-1 gap-2 sm:auto-cols-fr sm:grid-flow-col">
      {parts.map((p) => (
        <button
          key={p.id}
          type="button"
          role="tab"
          aria-selected={active === p.id}
          aria-controls={`part-${p.id}`}
          onClick={() => onChoose(p.id)}
          className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
            active === p.id ? "border-indigo-300 bg-indigo-50 ring-1 ring-indigo-200" : "border-neutral-200 bg-white hover:border-indigo-200"
          }`}
        >
          <span className={`block font-semibold ${active === p.id ? "text-indigo-700" : "text-neutral-800"}`}>{p.title}</span>
          <span className="text-neutral-500">{p.sub}</span>
        </button>
      ))}
    </div>
  );
}

const BS_PARTS = [
  { id: "bs-all",  title: "All blocks",       sub: "colours, buttons, cards, per block type" },
  { id: "bs-sets", title: "Single blocks",    sub: "a variation you give to one block" },
] as const;
const MOTION_PARTS = [
  { id: "motion-type", title: "Per block type", sub: "every block of one type, e.g. Count up on Stats" },
  { id: "motion-all",  title: "All blocks",     sub: "for blocks without an effect of their own" },
  { id: "motion-sets", title: "Effect sets",    sub: "a named set you give to one block" },
] as const;
type BsPart     = (typeof BS_PARTS)[number]["id"];
type MotionPart = (typeof MOTION_PARTS)[number]["id"];

export function DesignPageClient({
  tenantId,
  activeTheme,
  design,
  branding,
  tokenSets,
  effectSets,
}: DesignPageClientProps) {
  // Driven by the shared sub-nav links (?tab=…); "theme" when absent/unknown.
  const tabParam  = useSearchParams().get("tab");
  const activeTab: DesignTab = isDesignTab(tabParam) ? tabParam : "theme";
  const [bsPart, setBsPart]         = useHashPart<BsPart>(BS_PARTS, "bs-all");
  const [motionPart, setMotionPart] = useHashPart<MotionPart>(MOTION_PARTS, "motion-type");

  // ── Typography override state ─────────────────────────────────────────────
  //
  // Held here (not derived from `design` at render time) so that:
  //   a) The DesignTokenEditor gate flips immediately on toggle — no page reload.
  //   b) The panel can be shown even when there is no active theme family.
  //
  // Default: false (undefined → false, matching resolve-theme.ts runtime logic).
  const [overrideEnabled, setOverrideEnabled] = useState<boolean>(
    design.typographyOverrideEnabled === true,
  );

  // ── Keep every tab in step with what is saved ─────────────────────────────
  //
  // All tabs stay mounted and each editor copies `design` into its own state.
  // Before, applying a preset on Theme and then saving on Customize or Block
  // styles wrote the old colours back over the preset. Now an inactive tab is
  // keyed on the saved design, so it remounts from the fresh props after any
  // save. The tab you are working in keeps the version it opened with, so its
  // unsaved edits and "saved" message are not thrown away by its own refresh.
  const designVersion = designFingerprint(design);
  const [pinned, setPinned] = useState({ tab: activeTab, version: designVersion, flag: design.typographyOverrideEnabled === true });
  if (pinned.tab !== activeTab) {
    setPinned({ tab: activeTab, version: designVersion, flag: pinned.flag });
  }
  // A preset or reset changes the typography flag on the server; follow it.
  const savedFlag = design.typographyOverrideEnabled === true;
  if (pinned.flag !== savedFlag) {
    setPinned({ ...pinned, flag: savedFlag });
    setOverrideEnabled(savedFlag);
  }
  const panelKey = (id: DesignTab) => (id === activeTab ? `${id}-${pinned.version}` : `${id}-${designVersion}`);

  return (
    <div>
      {/* Reset design — visible on every tab so a stuck operator can always get
          back to a clean slate (imported token overrides mask presets). */}
      <ResetDesignButton tenantId={tenantId} />

      {/* One-line orientation: what the three kinds are and where they live. */}
      <p style={{ fontSize: "0.8125rem", color: "#6b7280", margin: "0.5rem 0 1.25rem" }}>
        <strong>Theme</strong> and <strong>Customize</strong> set the look of the whole site.
        {" "}<strong>Block styles</strong> fine-tunes the blocks: all of them at once, a single block, and their motion.
      </p>

      {/* ── Theme (curated + gallery presets, colour explorer, applied) ─────── */}
      <TabPanel key={panelKey("theme")} id="theme" active={activeTab}>
        <TabSectionHeader
          title="Design presets"
          description="Pick a ready-made look, grouped by category. Applying one sets the complete look (colours, typography, buttons, radius, chrome, and the site-wide block tokens the adaptive blocks inherit). For a fully custom look, use the Customize tab."
        />
        <div data-tour="design-applied"><CurrentlyAppliedCard activeTheme={activeTheme} design={design} /></div>
        <div data-tour="design-explorer"><PresetColourExplorer tenantId={tenantId} /></div>
        <div data-tour="design-gallery"><PresetGallery tenantId={tenantId} design={design} /></div>
      </TabPanel>

      {/* ── Customize (builder + token sets + advanced token editor) ────────── */}
      <TabPanel key={panelKey("customize")} id="customize" active={activeTab}>
        {/* Preset builder — live custom look */}
        <TabSectionHeader
          title="Preset builder"
          description="Compose a custom look with colour pickers and selectors. The preview updates live; Save writes the tokens to this tenant (theme = custom)."
        />
        <div data-tour="design-customize-builder"><PresetBuilder tenantId={tenantId} design={design} /></div>

        {/* Token sets — grouped complete-look JSON: import + saved library */}
        <div style={{ marginTop: "2.5rem" }}>
          <TabSectionHeader
            title="Token sets"
            description="One place for grouped complete-look token JSON. Import a theme preset (our JSON or a Figma / Tokens Studio export), or save the current look as a reusable set and apply, rename, or delete saved sets. Applying writes the complete look to this tenant's token overrides. For flat, per-block tokens use Site design tokens on the Block styles tab."
          />
          <div data-tour="design-customize-import"><ImportThemePreset tenantId={tenantId} /></div>
          <div data-tour="design-customize-sets" style={{ marginTop: "2rem" }}>
            <DesignTokenSetsLibrary
              tenantId={tenantId}
              currentTokens={(design.tokenOverrides ?? {}) as Record<string, unknown>}
              initialSets={tokenSets}
            />
          </div>
        </div>

        {/* Advanced token editor — fine-tune every token */}
        <div data-tour="design-customize-advanced" style={{ marginTop: "2.5rem" }}>
          <TabSectionHeader
            title="Advanced token editor"
            description="Fine-tune every design token (colors, border radius, spacing, shadows, motion, and components). Power-user territory. Changes override the active preset."
          />
          <DesignTokenEditor
            tenantId={tenantId}
            currentDesign={design}
            visibleSections={["preset", "colors", "radius", "spacing", "borders", "shadows", "motion", "components", "json"]}
            hideHeader
          />
        </div>
      </TabPanel>

      {/* ── Layout ──────────────────────────────────────────────────────────── */}
      <TabPanel key={panelKey("layout")} id="layout" active={activeTab}>
        <TabSectionHeader
          title="Layout variants"
          description="Choose the structural shape of the header and footer. Separate from color tokens. Color overrides live in the Customize tab."
        />
        <LayoutVariantEditor tenantId={tenantId} design={design} />

        <div className="mt-8 border-t border-neutral-200 pt-8">
          <TabSectionHeader
            title="Decoration"
            description="Shapes on top of the look. Soft shapes use the site's own colours, so they suit any look and stay when the look changes."
          />
          <DecorationPicker tenantId={tenantId} brandLayer={design.brandLayer} />
        </div>

        <div data-tour="design-layout-logos" className="mt-8 border-t border-neutral-200 pt-8">
          <TabSectionHeader
            title="Branding logos"
            description="Tenant-owned logos used by the header and footer. The dark variant shows on dark surfaces; without it, a dark header/footer keeps the light logo. A logo set here wins over the logo in the CMS site settings (and the one Setup uploads to the CMS); leave both empty to use the CMS logo."
          />
          <BrandingEditor tenantId={tenantId} branding={branding} />
        </div>
      </TabPanel>

      {/* ── Typography ──────────────────────────────────────────────────────── */}
      <TabPanel key={panelKey("typography")} id="typography" active={activeTab}>
        <TabSectionHeader
          title="Fonts"
          description="The site uses the theme's fonts. Choose My own fonts to pick a font for headings and one for the text."
        />

        {/*
          FamilyTypographyPanel always renders, including the toggle.
          overrideEnabled is local state so the editor gate below reacts
          immediately on toggle without waiting for a server re-fetch.
        */}
        <FamilyTypographyPanel
          tenantId={tenantId}
          design={design}
          overrideEnabled={overrideEnabled}
          onOverrideChange={setOverrideEnabled}
        />

        {/*
          Gate uses local `overrideEnabled` state, NOT `design.typographyOverrideEnabled`.
          This means toggling ON shows the editor immediately (optimistic update).
        */}
        <div data-tour="design-typography-editor">
        {overrideEnabled ? (
          <DesignTokenEditor
            tenantId={tenantId}
            currentDesign={design}
            customFonts={design.customFonts}
            visibleSections={["typography"]}
            hideHeader
          />
        ) : (
          <div
            aria-live="polite"
            style={{
              padding:      "1.25rem",
              borderRadius: "0.5rem",
              border:       "1px dashed #e5e7eb",
              background:   "#fafafa",
              textAlign:    "center",
            }}
          >
            <p style={{ fontSize: "0.8125rem", color: "#9ca3af", margin: 0 }}>
              The theme&apos;s fonts apply. Choose{" "}
              <strong style={{ color: "#374151" }}>My own fonts</strong>{" "}
              above to pick others.
            </p>
          </div>
        )}
        </div>
      </TabPanel>

      {/* ── Block styles (site default + per-block token sets + effects) ─────── */}
      <TabPanel key={panelKey("block-styles")} id="block-styles" active={activeTab}>
        {/* Two parts, one at a time (owner, 8 and 12 Dec 2026: the tab read as
            one long list of tokens). Motion has its own tab. */}
        <PartTabs label="Block styles" parts={BS_PARTS} active={bsPart} onChoose={setBsPart} tourTarget="design-block-styles-parts" />

        <section id="bs-all" role="tabpanel" hidden={bsPart !== "bs-all"} className="scroll-mt-24" data-tour="design-block-styles-site">
          <TabSectionHeader
            title="All blocks"
            description="The colours, buttons, cards and corners every block on the site uses, and the colours of single kinds of block. Set it once here; an empty field follows the theme."
          />
          <SiteDesignTokensEditor
            tenantId={tenantId}
            initialTokens={design.defaultTokens}
            tokenSets={design.blockTokenSets}
          />
        </section>

        <section id="bs-sets" role="tabpanel" hidden={bsPart !== "bs-sets"} className="scroll-mt-24" data-tour="design-block-styles-sets">
          <TabSectionHeader
            title="Variations for single blocks"
            description="A named variation, such as a dark section or soft cards, that you give to one block. It changes nothing until a block uses it: in the page builder (Token set) or under Adaptive blocks, Edit, Design tokens."
          />
          <BlockTokenSetsEditor tenantId={tenantId} initialSets={design.blockTokenSets} />
        </section>

        <p className="mt-8 text-xs text-neutral-500">
          How blocks appear and move is on{" "}
          <a href="?tab=motion" data-tour="design-block-styles-motion" className="font-semibold text-indigo-600 hover:underline">Motion →</a>
        </p>
      </TabPanel>

      {/* ── Motion (per block type, all blocks, named sets) ──────────────────── */}
      <TabPanel key={panelKey("motion")} id="motion" active={activeTab}>
        <TabSectionHeader
          title="Motion"
          description="How blocks appear and draw attention. A block's own effect wins over its type, its type over the effects for all blocks. Visitors who asked for less motion never get the advanced effects."
        />
        <PartTabs label="Motion" parts={MOTION_PARTS} active={motionPart} onChoose={setMotionPart} tourTarget="design-motion-parts" />

        {/* Per block type first: this is where numbers count up (Stats). */}
        <section id="motion-type" role="tabpanel" hidden={motionPart !== "motion-type"} data-tour="design-motion-type">
          <p className="mb-3 text-xs text-neutral-500">
            Every block of a type gets this effect, for example Count up on Stats so the numbers count. A block
            with an effect of its own keeps that. Pick a type, then Save; each type saves on its own.
          </p>
          <BlockTypeEffectsEditor tenantId={tenantId} initial={design.blockTypeEffects ?? {}} />
        </section>
        <section id="motion-all" role="tabpanel" hidden={motionPart !== "motion-all"}>
          <EffectsEditor tenantId={tenantId} effectSets={effectSets} defaultEffects={design.defaultEffects} show="defaults" />
        </section>
        <section id="motion-sets" role="tabpanel" hidden={motionPart !== "motion-sets"}>
          <EffectsEditor tenantId={tenantId} effectSets={effectSets} defaultEffects={design.defaultEffects} show="sets" />
        </section>
      </TabPanel>
    </div>
  );
}
