"use client";

/**
 * EditBlockDrawer
 *
 * Slide-over panel for editing an AdaptiveBlockData record.
 *
 * With `variant` it edits one audience variant of the block instead of its
 * default text: the form starts from that variant (or, for a new one, from a
 * copy of the default), and Save writes it into adaptiveVariants under the
 * variant key, leaving the default and the active switch as they are. A
 * variant can be removed from here too. The "Pages × audiences" view opens it
 * this way.
 *
 * Media section supports:
 *   Image  — pick from tenant asset library or enter external URL
 *   Video  — three sources:
 *              upload   : URL (or asset library video) + poster image + autoplay/loop/muted/controls
 *              youtube  : video ID + autoplay/loop
 *              vimeo    : video ID + autoplay/loop
 */

import { useState, useTransition, useEffect, useRef, useMemo } from "react";
import { upsertAdaptiveBlockAction }             from "@/lib/adaptive-blocks/adaptive-blocks-actions";
import { confirmDialog }                         from "@/components/admin/DialogHost";
import { withVariantContent, withoutVariant }     from "@/lib/adaptive-blocks/edit-variant";
import { loadAssetsForPickerAction }             from "@/lib/assets/asset-picker-action";
import { uploadForPickerClient }                 from "@/lib/assets/upload-for-picker-client";
import { AssetPickerModal }                      from "@/components/admin/AssetPickerModal";
import type {
  AdaptiveBlockData,
  AdaptiveVariantContent,
  AdaptiveVariantItem,
  HeroSlideData,
  HeroBannerImage,
  HeroBannerVideo,
  HeroBannerVideoUpload,
  HeroBannerVideoYouTube,
  HeroBannerVideoVimeo,
  HeroBannerMedia,
  NotificationPosition,
} from "@/cms/types";
import type { NotificationFrequency, NotificationTtlUnit } from "@/lib/notifications/frequency-cap";
import type {
  VariantDecisionMeta,
  IntentLevel,
  FunnelStage,
  VisitorSource,
  VariantTone,
} from "@/ai/variant-meta";
import type { BlockTokenSet, CuratedBlockTokens } from "@/design-system/theme/block-token-set";
import type { BlockEffectRef, EffectSet } from "@/design-system/effects/effect-ref";
import { BlockEffectPicker } from "@/components/admin/effects/BlockEffectPicker";
import { MotionPreview } from "@/components/admin/effects/MotionPreview";
import { hasEffects } from "@/design-system/effects/effect-ref";
import { BLOCK_TOKEN_GROUPS, VALID_SURFACE_ROLES } from "@/design-system/theme/block-token-set";
import { buildBlockPreviewSrc } from "@/lib/blocks/block-preview-url";
import { checkPlatformContentOverrideAction } from "@/lib/adaptive-blocks/platform-content-override";
import { normalizeInlineMarkup } from "@/lib/blocks/inline-markup";
import { getAllFormDefinitions } from "@/forms";
import { RichCopyEditor } from "@/components/admin/RichCopyEditor";
import { buildVariableCatalogue, effectiveCopyVariables, type VariableEntry } from "@/lib/blocks/substitute-context-tokens";
import type { CustomAttributeDeclaration, CopyVariable } from "@/tenant/types";
import { LayoutVariantPicker } from "@/components/admin/LayoutVariantPicker";
import { SlideMediaEditor, ImagePicker, VideoOptions } from "@/components/admin/media/MediaEditor";

// ── AI / Decision option lists ──────────────────────────────────────────────────

const INTENT_LEVELS:  IntentLevel[]   = ["awareness", "consideration", "decision"];
const FUNNEL_STAGES:  FunnelStage[]   = ["awareness", "consideration", "decision", "retention"];
const VISITOR_SOURCES: VisitorSource[] = ["google", "linkedin", "direct", "unknown"];
const VARIANT_TONES:  VariantTone[]   = ["educational", "inspiring", "direct", "persuasive", "credibility", "urgency"];

// ── Types ──────────────────────────────────────────────────────────────────────

interface CTA {
  label:   string;
  href:    string;
  variant: "primary" | "secondary" | "outline" | "ghost";
  /** Per-button style for the CTA slot: solid / outline / ghost. Empty = legacy variant. */
  style?:  "solid" | "outline" | "ghost";
}

type VideoSource = "upload" | "youtube" | "vimeo";

// ── Layout variant options per slot ────────────────────────────────────────────

const LAYOUT_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  hero: [
    { value: "default",           label: "Default" },
    { value: "hero_split",        label: "Split" },
    { value: "hero_proof",        label: "With proof bar" },
    { value: "hero_background",   label: "Background image" },
    { value: "hero_minimal_dark", label: "Minimal dark" },
    { value: "hero_split_clean",  label: "Split clean" },
    { value: "hero_dark_split",   label: "Dark split" },
    { value: "hero_editorial",    label: "Editorial" },
    { value: "hero_carousel",     label: "Carousel" },
    { value: "hero_page_banner",  label: "Page banner" },
  ],
  proof: [
    { value: "proof_stats",     label: "Stats" },
    { value: "proof_logos",     label: "Logo strip" },
    { value: "proof_quotes",    label: "Quotes" },
    { value: "proof_spotlight", label: "Spotlight (media beside text)" },
  ],
  cta: [
    { value: "cta_banner",         label: "Banner" },
    { value: "cta_banner_default", label: "Banner (default)" },
    { value: "cta_banner_compact", label: "Banner compact" },
    { value: "cta_split",          label: "Split" },
    { value: "cta_card",           label: "Card" },
    { value: "cta_soft",           label: "Soft" },
    { value: "cta_glow",           label: "Glow" },
    { value: "cta_media_split",    label: "Media split" },
    { value: "cta_media_first",    label: "Media background" },
    { value: "cta_newsletter",     label: "Newsletter" },
  ],
  feature: [
    { value: "feature_grid_3up",       label: "Grid (3 columns)" },
    { value: "feature_grid_4up",       label: "Grid (4 columns)" },
    { value: "feature_grid_cards",     label: "Cards" },
    { value: "feature_grid_checklist", label: "Checklist" },
    { value: "feature_grid_spacious",  label: "Spacious" },
    { value: "feature_grid_dark",      label: "Dark" },
    { value: "feature_spotlight",      label: "Spotlight (media beside text)" },
  ],
  // Conversion has no layout-variant axis: the block's behavior is driven by its
  // formKey (e.g. "book-demo" -> booking embed), and there is no
  // resolveContextBlockVariant("conversion", ...) slot. The old conversion_cta /
  // conversion_form options were dead (nothing read them), so no options are
  // offered; the layout-variant control is hidden for this slot.
  //
  // Notification layoutVariant drives SEVERITY (adaptiveToNotification derives it
  // from the key: contains "warning"/"success"/"promo", else "info"). Position is
  // a separate field (notifPosition). The old bar/modal options set neither, so
  // they are replaced by the real severity choices.
  notification: [
    { value: "notification_info",    label: "Info" },
    { value: "notification_warning", label: "Warning" },
    { value: "notification_success", label: "Success" },
    { value: "notification_promo",   label: "Promo" },
  ],
};

// ── Block-specific design-token groups ─────────────────────────────────────────
// Most token groups (colour, text, buttons, typography…) apply to any block, but
// a few groups only affect one block type. When editing a hero we shouldn't show
// the proof/feature/CTA token groups (and vice versa) — only the group for the
// current slot, plus all the universal groups.

const SLOT_TOKEN_GROUP: Record<string, string> = {
  hero:    "Hero",
  proof:   "Proof / testimonials",
  feature: "Feature grid",
  cta:     "CTA section",
};
const BLOCK_SPECIFIC_GROUP_TITLES = new Set(Object.values(SLOT_TOKEN_GROUP));

// ── Helpers ────────────────────────────────────────────────────────────────────

function slotFromKey(key: string): string {
  const prefixes = ["hero_", "proof_", "cta_", "feature_", "conversion_", "notification_"];
  for (const p of prefixes) {
    if (key.startsWith(p)) return p.slice(0, -1);
  }
  return "hero";
}

function hasItems(slotId: string): boolean {
  return slotId === "proof" || slotId === "feature";
}

function emptyItem(): AdaptiveVariantItem {
  return { title: "", text: "", imageUrl: "", cta: "", ctaHref: "" };
}

const INPUT_CLS =
  "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200";
const SMALL_INPUT_CLS =
  "w-full rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200";
const TOGGLE_BTN = (active: boolean) =>
  [
    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
    active
      ? "border-brand-400 bg-brand-50 text-brand-700"
      : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300",
  ].join(" ");

// ── Sub-component: small toggle ────────────────────────────────────────────────

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2.5 cursor-pointer select-none">
      <div
        onClick={() => onChange(!value)}
        className={[
          "relative inline-flex h-4 w-7 shrink-0 rounded-full border-2 transition-colors",
          value ? "border-brand-500 bg-brand-500" : "border-neutral-300 bg-neutral-200",
        ].join(" ")}
      >
        <span className={[
          "absolute top-0 h-3 w-3 rounded-full bg-white shadow transition-transform",
          value ? "translate-x-3" : "translate-x-0",
        ].join(" ")} />
      </div>
      <span className="text-xs font-medium text-neutral-700">{label}</span>
      {hint && <span className="text-[10px] text-neutral-400">{hint}</span>}
    </label>
  );
}

// ── Sub-component: image picker ────────────────────────────────────────────────

/** Reference desktop viewport the block preview renders at, then scales to fit. */
const PREVIEW_VIEWPORT = { width: 1280, height: 720 } as const; // 16:9 desktop


// ── Sub-component: video options (autoplay / loop and source-specific) ─────────

// ── Sub-component: per-slide media editor ──────────────────────────────────────

/**
 * Self-contained media editor for a single carousel slide. Reuses ImagePicker
 * and VideoOptions, manages its own form state initialised from the incoming
 * `media`, and emits an assembled HeroBannerMedia (or undefined) via `onChange`
 * whenever anything changes. Gives each slide the SAME media capabilities as the
 * main hero block: image (asset library / URL) or video (upload / YouTube /
 * Vimeo) with autoplay / loop / muted / poster.
 */
// ── Sub-component: CTA row ─────────────────────────────────────────────────────

function CtaRow({
  cta,
  idx,
  onChange,
  onRemove,
}: {
  cta:      CTA;
  idx:      number;
  onChange: (idx: number, field: keyof CTA, value: string) => void;
  onRemove: (idx: number) => void;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-neutral-500">CTA {idx + 1}</span>
        <button
          type="button"
          onClick={() => onRemove(idx)}
          className="text-[10px] text-neutral-400 hover:text-red-500 transition-colors"
        >
          Remove
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Label</label>
          <input
            type="text"
            value={cta.label}
            onChange={(e) => onChange(idx, "label", e.target.value)}
            placeholder="Get started"
            className={SMALL_INPUT_CLS}
          />
        </div>
        <div>
          <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">URL</label>
          <input
            type="text"
            value={cta.href}
            onChange={(e) => onChange(idx, "href", e.target.value)}
            placeholder="/contact"
            className={SMALL_INPUT_CLS}
          />
        </div>
      </div>
      <div>
        <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Button style</label>
        <select
          value={cta.style ?? ""}
          onChange={(e) => onChange(idx, "style", e.target.value)}
          className={SMALL_INPUT_CLS}
        >
          <option value="">Default</option>
          <option value="solid">Solid</option>
          <option value="outline">Outline</option>
          <option value="ghost">Ghost</option>
        </select>
      </div>
    </div>
  );
}

// ── Sub-component: Item row (proof / feature) ──────────────────────────────────

function ItemRow({
  item,
  idx,
  tenantId,
  slotId,
  variables,
  onChange,
  onMediaChange,
  onMediaSideChange,
  onRemove,
}: {
  item:          AdaptiveVariantItem;
  idx:           number;
  tenantId:      string;
  slotId:        string;
  variables:     readonly VariableEntry[];
  onChange:         (idx: number, field: keyof AdaptiveVariantItem, value: string) => void;
  onMediaChange:    (idx: number, media: HeroBannerMedia | undefined) => void;
  onMediaSideChange: (idx: number, side: "left" | "right" | undefined) => void;
  onRemove:         (idx: number) => void;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-neutral-500">Item {idx + 1}</span>
        <button
          type="button"
          onClick={() => onRemove(idx)}
          className="text-[10px] text-neutral-400 hover:text-red-500 transition-colors"
        >
          Remove
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Title</label>
          <input
            type="text"
            value={item.title ?? ""}
            onChange={(e) => onChange(idx, "title", e.target.value)}
            placeholder="40% higher conversion"
            className={SMALL_INPUT_CLS}
          />
        </div>
        <div>
          <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Image URL</label>
          <input
            type="text"
            value={item.imageUrl ?? ""}
            onChange={(e) => onChange(idx, "imageUrl", e.target.value)}
            placeholder="https://..."
            className={SMALL_INPUT_CLS}
          />
        </div>
      </div>
      <div>
        <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Text / body</label>
        <RichCopyEditor
          value={item.text ?? item.body ?? ""}
          onChange={(md) => onChange(idx, "text", md)}
          ariaLabel={`Item ${idx + 1} text`}
          placeholder="Supporting copy. Select text to make it bold, italic, or a link."
          variables={variables}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">CTA label</label>
          <input
            type="text"
            value={item.cta ?? ""}
            onChange={(e) => onChange(idx, "cta", e.target.value)}
            placeholder="Read more"
            className={SMALL_INPUT_CLS}
          />
        </div>
        <div>
          <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">CTA URL</label>
          <input
            type="text"
            value={item.ctaHref ?? ""}
            onChange={(e) => onChange(idx, "ctaHref", e.target.value)}
            placeholder="/cases/example"
            className={SMALL_INPUT_CLS}
          />
        </div>
      </div>

      {/* ── Spotlight fields (proof_spotlight / feature_spotlight) ──────────── */}
      <details className="rounded-md border border-neutral-200 bg-white p-2">
        <summary className="cursor-pointer text-[11px] font-medium text-neutral-600">
          Spotlight (media + {slotId === "proof" ? "attribution" : "offer"})
        </summary>
        <div className="mt-2 space-y-2">
          <div>
            <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Media</label>
            <SlideMediaEditor
              tenantId={tenantId}
              media={item.media}
              onChange={(m) => onMediaChange(idx, m)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Media side</label>
            <select
              value={item.mediaSide ?? ""}
              onChange={(e) => onMediaSideChange(idx, e.target.value === "" ? undefined : (e.target.value as "left" | "right"))}
              className={SMALL_INPUT_CLS}
            >
              <option value="">Default (inherit)</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
            <p className="mt-1 text-[10px] text-neutral-400">Default follows the tenant setting. Left or right overrides it for this item.</p>
          </div>

          {slotId === "proof" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Name</label>
                <input type="text" value={item.name ?? ""} onChange={(e) => onChange(idx, "name", e.target.value)} placeholder="Marien de Vries" className={SMALL_INPUT_CLS} />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Role</label>
                <input type="text" value={item.role ?? ""} onChange={(e) => onChange(idx, "role", e.target.value)} placeholder="Eigenaar" className={SMALL_INPUT_CLS} />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Organisation</label>
                <input type="text" value={item.organisation ?? ""} onChange={(e) => onChange(idx, "organisation", e.target.value)} placeholder="Transport Jansen" className={SMALL_INPUT_CLS} />
              </div>
            </div>
          )}

          {slotId === "feature" && (
            <div>
              <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Price (optional)</label>
              <input type="text" value={item.price ?? ""} onChange={(e) => onChange(idx, "price", e.target.value)} placeholder="vanaf €1.250" className={SMALL_INPUT_CLS} />
              <p className="mt-1 text-[10px] text-neutral-400">The offer CTA uses the CTA label + URL above. Price and CTA are each optional.</p>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}

// ── EditBlockDrawer ────────────────────────────────────────────────────────────

interface EditBlockDrawerProps {
  block:          AdaptiveBlockData;
  tenantId:       string;
  revalidatePath?: string;
  onClose:        () => void;
  onSaved:        () => void;
  /** Tenant's named block-token sets (design.blockTokenSets) for the picker. */
  blockTokenSets?: readonly BlockTokenSet[];
  /** Tenant's named effect sets (design_effect_sets) for the per-block effect picker. */
  effectSets?: readonly EffectSet[];
  /** Tenant's declared custom attributes, for the "Insert variable" catalogue. */
  customAttributes?: readonly CustomAttributeDeclaration[];
  /** Tenant's managed copy-variable registry (falls back to the default). */
  copyVariables?: readonly CopyVariable[];
  /**
   * Edit the variant for this audience instead of the default text. `key` is
   * the variant key (the hero key a rule picks, e.g. "hero_role_bureau"),
   * `label` its readable name, used when the variant is new.
   */
  variant?: { key: string; label: string };
}

export function EditBlockDrawer({
  block,
  tenantId,
  revalidatePath,
  onClose,
  onSaved,
  blockTokenSets = [],
  effectSets = [],
  customAttributes = [],
  copyVariables,
  variant,
}: EditBlockDrawerProps) {
  const slotId        = slotFromKey(block.key);

  // What the form starts from: the default text, or the audience variant being
  // edited. A variant that does not exist yet starts as a copy of the default.
  const existingVariant = variant
    ? (block.adaptiveVariants ?? []).find((v) => v.variantKey === variant.key)
    : undefined;
  const source: AdaptiveVariantContent = existingVariant?.content ?? block.defaultVariant;
  // What the live preview shows: the default text, or the variant being edited.
  const previewSubject = variant
    ? `variant for ${existingVariant?.label ?? variant.label}`
    : "default variant";
  const layoutOptions = LAYOUT_OPTIONS[slotId] ?? [];

  // Read-only detection: a platform Content entry (platform_cms_content) for the
  // same variant_type + variant_key shadows this adaptive variant live, because
  // snippet slots resolve platform-first. Warn the operator; resolution is untouched.
  const [contentOverridden, setContentOverridden] = useState(false);
  useEffect(() => {
    let cancelled = false;
    checkPlatformContentOverrideAction(tenantId, slotId, block.key)
      .then((r) => { if (!cancelled) setContentOverridden(r.overridden); })
      .catch(() => { /* non-fatal: no warning on failure */ });
    return () => { cancelled = true; };
  }, [tenantId, slotId, block.key]);

  // Insertable context-variable catalogue: the built-in subset plus this tenant's
  // string-typed custom attributes. Fed to every RichCopyEditor in the drawer.
  const variableCatalogue = useMemo(
    () => buildVariableCatalogue(effectiveCopyVariables(copyVariables, customAttributes)),
    [copyVariables, customAttributes],
  );

  // Token groups relevant to THIS block: all universal groups + only the
  // block-specific group for the current slot (hide the others).
  const visibleTokenGroups = BLOCK_TOKEN_GROUPS.filter(
    (g) => !BLOCK_SPECIFIC_GROUP_TITLES.has(g.title) || g.title === SLOT_TOKEN_GROUP[slotId],
  );

  // ── Form state: content ────────────────────────────────────────────────────

  const [isActive, setIsActive]    = useState(block.isActive);
  const [title, setTitle]          = useState(source.title ?? "");
  const [subtitle, setSubtitle]    = useState(source.subtitle ?? "");
  const [tag, setTag]              = useState(source.tag ?? "");
  const [layoutVariant, setLayout] = useState(source.layoutVariant ?? "");
  const [contentAlign, setAlign]   = useState<"left" | "center" | "right">(
    source.contentAlign ?? "left",
  );

  // ── Form state: media (initialise from existing media) ─────────────────────

  const existingMedia = source.media;
  const existingVid   = existingMedia?.kind === "video" ? existingMedia.video : null;

  const [mediaType, setMediaType] = useState<"none" | "image" | "video">(
    existingMedia?.kind ?? "none",
  );

  // Image
  const [imageUrl, setImageUrl] = useState(
    existingMedia?.kind === "image" ? existingMedia.url : "",
  );
  const [imageAlt, setImageAlt] = useState(
    existingMedia?.kind === "image" ? existingMedia.alt : "",
  );
  const [imageObjectPosition, setImageObjectPosition] = useState(
    (existingMedia?.kind === "image" ? existingMedia.objectPosition : undefined) ?? "center",
  );

  // Video — source
  const [videoSource, setVideoSource] = useState<VideoSource>(
    existingVid?.source ?? "upload",
  );
  // Video — upload-specific
  const [videoUrl, setVideoUrl]         = useState(
    existingVid?.source === "upload" ? existingVid.url : "",
  );
  const [videoPoster, setVideoPoster]   = useState(
    existingVid?.source === "upload" ? (existingVid.poster ?? "") : "",
  );
  const [videoObjectPosition, setVideoObjectPosition] = useState(
    existingVid?.source === "upload" ? (existingVid.objectPosition ?? "") : "",
  );
  const [videoMuted, setVideoMuted]     = useState(
    existingVid?.source === "upload" ? (existingVid.muted ?? true) : true,
  );
  const [videoControls, setVideoControls] = useState(
    existingVid?.source === "upload" ? (existingVid.controls ?? true) : true,
  );
  // Video — YouTube / Vimeo id
  const [videoId, setVideoId] = useState(
    existingVid?.source === "youtube" || existingVid?.source === "vimeo"
      ? existingVid.videoId
      : "",
  );
  // Video — common
  const [videoAutoplay, setVideoAutoplay] = useState(existingVid?.autoplay ?? false);
  const [videoLoop, setVideoLoop]         = useState(existingVid?.loop ?? false);

  // ── CTAs ───────────────────────────────────────────────────────────────────

  const [ctas, setCtas] = useState<CTA[]>(
    (source.ctas ?? []).map((c) => ({
      label:   c.label   ?? "",
      href:    c.href    ?? "",
      variant: (c.variant as CTA["variant"]) ?? "primary",
      ...(c.style ? { style: c.style as CTA["style"] } : {}),
    })),
  );

  // Block-level media side for the cta_media_split variant (mirrors the spotlight
  // token approach). Empty inherits the tenant token.
  const [ctaMediaSide, setCtaMediaSide] = useState<"" | "left" | "right">(
    (source.mediaSide as "left" | "right" | undefined) ?? "",
  );

  // Registered tenant form for the cta_newsletter variant. Empty renders no form.
  const [ctaFormKey, setCtaFormKey] = useState<string>(
    (source.formKey as string | undefined) ?? "",
  );

  // ── Items (proof / feature) ────────────────────────────────────────────────

  const [items, setItems] = useState<AdaptiveVariantItem[]>(
    source.items ?? [],
  );

  // ── Slides (hero_carousel) ─────────────────────────────────────────────────
  // Each slide is an independent hero (heading/subheading/media/CTA). Only
  // surfaced + persisted when the hero layout is "hero_carousel".

  const [slides, setSlides] = useState<HeroSlideData[]>(
    source.slides ?? [],
  );
  // Carousel auto-advance toggle (default on). Visitor steps through manually
  // when off. Only persisted for the hero_carousel layout.
  const [carouselAutoplay, setCarouselAutoplay] = useState(
    source.carouselAutoplay ?? true,
  );

  // ── AI / Decision metadata ────────────────────────────────────────────────
  // Structured signals the AI uses to decide whether to show this variant.
  // Stored as a Partial — incomplete metadata is allowed (the variant is then
  // a manual/rule-based fallback; aiReady is derived from completeness).
  const [decisionMeta, setDecisionMeta] = useState<Partial<VariantDecisionMeta>>(
    source.decisionMeta ?? {},
  );
  function setDM(patch: Partial<VariantDecisionMeta>) {
    setDecisionMeta((m) => ({ ...m, ...patch }));
  }

  // ── Block-level design tokens ──────────────────────────────────────────────
  // A named token set (from design.blockTokenSets) applied when this block
  // renders, plus optional inline tweaks that layer on top.
  const [tokenSet, setTokenSet] = useState(source.tokenSet ?? "");
  const [tokens, setTokens]     = useState<CuratedBlockTokens>(
    source.tokens ?? {},
  );

  // ── Snippet render mode (D3) ───────────────────────────────────────────────
  // "content" (default): the snippet swaps text/innerHTML/href in the host's own
  // element, inheriting its styling — the safe, backward-compatible path.
  // "block": the snippet injects `blockHtml` as one styled block, adopting the
  // tenant's design tokens (the "Design → Token set" picker below) via the
  // scoped --mc-* custom properties the runtime already emits. Authoring only —
  // the decide-route + snippet runtime already carry these fields.
  const [renderMode, setRenderMode] = useState<"content" | "block">(
    source.renderMode ?? "content",
  );
  const [blockHtml, setBlockHtml]   = useState(source.blockHtml ?? "");

  // ── Block-level effect ref ─────────────────────────────────────────────────
  // A named set / inline effects / disabled kill-switch for THIS block. Resolved
  // as the instance tier (wins over the block-type and tenant defaults).
  const [effectRef, setEffectRef] = useState<BlockEffectRef | undefined>(
    source.effects,
  );
  // Bumped by "Replay motion" to re-trigger the entrance on the live preview.
  const [motionReplay, setMotionReplay] = useState(0);

  // ── Notification settings (notification slot only) ──
  const [notifPosition, setNotifPosition]     = useState<NotificationPosition>(source.notifPosition ?? "top");
  const [notifDismissible, setNotifDismissible] = useState<boolean>(source.notifDismissible ?? true);
  const [notifAutoDismissMs, setNotifAutoDismissMs] = useState<string>(
    source.notifAutoDismissMs !== undefined ? String(source.notifAutoDismissMs) : "",
  );
  const [notifFrequency, setNotifFrequency] = useState<NotificationFrequency>(source.notifFrequency ?? "always");
  const [notifTtl, setNotifTtl]             = useState<string>(source.notifTtl !== undefined ? String(source.notifTtl) : "");
  const [notifTtlUnit, setNotifTtlUnit]     = useState<NotificationTtlUnit>(source.notifTtlUnit ?? "days");
  const [notifCampaign, setNotifCampaign]   = useState<string>(source.notifCampaignId ?? "");
  // Opt-in per-block design override. Default ON only when the block already
  // carries a token set or inline tokens; otherwise the block inherits the site
  // theme and the override editor stays hidden.
  const [overrideDesign, setOverrideDesign] = useState<boolean>(
    !!(source.tokenSet ||
      (source.tokens && Object.keys(source.tokens).length > 0)),
  );
  function setToken(field: keyof CuratedBlockTokens, value: string) {
    setTokens((prev) => {
      const next = { ...prev };
      if (value.trim()) (next as Record<string, string>)[field] = value;
      else delete (next as Record<string, string>)[field];
      return next;
    });
  }
  // The named set currently referenced — used to PREVIEW its values in the
  // fields (as placeholders + tinted swatches) so the admin visibly reflects
  // the set. Inline `tokens` still override per field; empty fields inherit.
  const selectedSet = tokenSet ? blockTokenSets.find((s) => s.key === tokenSet) : undefined;
  // Only offer sets scoped to this block type (or unscoped = all). Keep the
  // currently-selected set in the list even if it was later re-scoped elsewhere.
  const availableSets = blockTokenSets.filter(
    (s) => !s.slots?.length || s.slots.includes(slotId) || s.key === tokenSet,
  );
  const isHex = (v: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
  function toggleArrayValue<T>(arr: readonly T[] | undefined, val: T): T[] {
    const set = new Set(arr ?? []);
    if (set.has(val)) set.delete(val); else set.add(val);
    return [...set];
  }
  function csvToArray(s: string): string[] {
    return s.split(",").map((x) => x.trim()).filter(Boolean);
  }

  // ── Async ──────────────────────────────────────────────────────────────────

  const [error, setError]       = useState<string | null>(null);
  const [isPending, startTrans] = useTransition();

  // ── Live preview ────────────────────────────────────────────────────────────
  // Debounced URL to the isolated preview route, which renders THIS block with
  // the real production components (layout variant, media, carousel) + tenant
  // theme. Encodes the current (unsaved) draft as base64url in the query.
  const [previewSrc, setPreviewSrc]       = useState("");
  const [isPreviewStale, setPreviewStale] = useState(false);

  // ── Device-frame preview scaling ───────────────────────────────────────────
  // The preview renders the real block in an iframe. Hero backgrounds size
  // themselves with viewport-relative height (clamp(420px, 70vh, 820px)), so a
  // short iframe crops object-cover differently than a full-height live viewport
  // — the classic preview/live mismatch. Fix: render the iframe at a real
  // desktop viewport (PREVIEW_VIEWPORT) and scale it down to fit the column, so
  // `70vh` and the clamp resolve exactly as on that desktop → identical crop.
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);

  useEffect(() => {
    const el = previewBoxRef.current;
    if (!el) return;
    const update = () => setPreviewScale(el.clientWidth / PREVIEW_VIEWPORT.width);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [previewSrc]);

  useEffect(() => {
    setPreviewStale(true);
    const id = setTimeout(() => {
      try {
        setPreviewSrc(buildBlockPreviewSrc(tenantId, block.key, buildVariant()));
      } catch { /* keep the previous preview on encode failure */ }
      setPreviewStale(false);
    }, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    title, subtitle, tag, layoutVariant, contentAlign,
    mediaType, imageUrl, imageAlt, imageObjectPosition, videoSource, videoUrl, videoPoster,
    videoObjectPosition, videoMuted, videoControls, videoId, videoAutoplay, videoLoop,
    ctas, items, slides, carouselAutoplay, tokenSet, tokens,
    renderMode, blockHtml,
  ]);

  // ── Handlers ───────────────────────────────────────────────────────────────

  function handleCtaChange(idx: number, field: keyof CTA, value: string) {
    setCtas((prev) => prev.map((c, i) => (i === idx ? { ...c, [field]: value } : c)));
  }
  function handleCtaRemove(idx: number) {
    setCtas((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleItemChange(idx: number, field: keyof AdaptiveVariantItem, value: string) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  }
  function handleItemRemove(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }
  function handleItemMediaChange(idx: number, media: HeroBannerMedia | undefined) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, media } : it)));
  }
  function handleItemMediaSideChange(idx: number, side: "left" | "right" | undefined) {
    // Default (undefined) writes no value, so the item keeps inheriting the tenant token.
    setItems((prev) => prev.map((it, i) => {
      if (i !== idx) return it;
      const next = { ...it };
      if (side) next.mediaSide = side;
      else delete next.mediaSide;
      return next;
    }));
  }

  function handleSlideChange(idx: number, field: keyof HeroSlideData, value: string) {
    setSlides((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s)));
  }
  function handleSlideRemove(idx: number) {
    setSlides((prev) => prev.filter((_, i) => i !== idx));
  }
  function handleSlideAdd() {
    setSlides((prev) => [...prev, {}]);
  }
  function handleSlideMediaChange(idx: number, slideMedia: HeroBannerMedia | undefined) {
    // Setting structured media supersedes the legacy flat mediaUrl/mediaAlt.
    setSlides((prev) =>
      prev.map((s, i) =>
        i === idx ? { ...s, media: slideMedia, mediaUrl: undefined, mediaAlt: undefined } : s,
      ),
    );
  }

  function buildMedia(): HeroBannerMedia | undefined {
    if (mediaType === "image" && imageUrl) {
      return {
        kind: "image",
        url: imageUrl,
        alt: imageAlt,
        // Omit the default ("center") so existing content stays byte-identical.
        ...(imageObjectPosition && imageObjectPosition !== "center"
          ? { objectPosition: imageObjectPosition }
          : {}),
      } satisfies HeroBannerImage;
    }
    if (mediaType === "video") {
      if (videoSource === "upload" && videoUrl) {
        const vid: HeroBannerVideoUpload = {
          source:   "upload",
          url:      videoUrl,
          ...(videoPoster  ? { poster:   videoPoster }  : {}),
          ...(videoObjectPosition ? { objectPosition: videoObjectPosition } : {}),
          // Always persist the booleans (including false) — a conditional spread
          // dropped `false`, so an OFF toggle reverted to its `?? true` default on
          // reload (e.g. Controls kept turning itself back on).
          autoplay: videoAutoplay,
          loop:     videoLoop,
          muted:    videoMuted,
          controls: videoControls,
        };
        return { kind: "video", video: vid } satisfies HeroBannerVideo;
      }
      if (videoSource === "youtube" && videoId) {
        const vid: HeroBannerVideoYouTube = {
          source:   "youtube",
          videoId,
          ...(videoAutoplay ? { autoplay: true } : {}),
          ...(videoLoop     ? { loop:     true } : {}),
        };
        return { kind: "video", video: vid } satisfies HeroBannerVideo;
      }
      if (videoSource === "vimeo" && videoId) {
        const vid: HeroBannerVideoVimeo = {
          source:   "vimeo",
          videoId,
          ...(videoAutoplay ? { autoplay: true } : {}),
          ...(videoLoop     ? { loop:     true } : {}),
        };
        return { kind: "video", video: vid } satisfies HeroBannerVideo;
      }
    }
    return undefined;
  }

  // Assemble the AdaptiveVariantContent from current form state. Shared by the
  // save path AND the live preview, so what you preview is exactly what saves.
  function buildVariant(): AdaptiveVariantContent {
    const media = buildMedia();
    // Save-time normalisation of the inline rich-copy fields (defense in depth;
    // rendering re-validates too): canonicalise and strip invalid-scheme links.
    const normalizedItems = items.map((it) => ({
      ...it,
      ...(it.text !== undefined ? { text: normalizeInlineMarkup(it.text) } : {}),
      ...(it.body !== undefined ? { body: normalizeInlineMarkup(it.body) } : {}),
    }));
    return {
      title,
      subtitle: normalizeInlineMarkup(subtitle),
      ...(tag           ? { tag }                               : {}),
      ...(layoutVariant ? { layoutVariant }                     : {}),
      ...(slotId === "hero" && contentAlign !== "left" ? { contentAlign } : {}),
      ...(ctas.length   ? { ctas: ctas.map((c) => ({ label: c.label, href: c.href, variant: c.variant, ...(c.style ? { style: c.style } : {}) })) } : {}),
      ...(media         ? { media }                             : {}),
      ...((slotId === "cta" || slotId === "notification") && ctaMediaSide ? { mediaSide: ctaMediaSide } : {}),
      ...(slotId === "cta" && layoutVariant === "cta_newsletter" && ctaFormKey ? { formKey: ctaFormKey } : {}),
      ...(items.length  ? { items: normalizedItems }            : {}),
      // Persist slides only for the carousel layout — keeps other layouts'
      // payloads clean and avoids stale slide data lingering after a layout
      // switch away from the carousel.
      ...(layoutVariant === "hero_carousel" && slides.length ? { slides } : {}),
      ...(layoutVariant === "hero_carousel" ? { carouselAutoplay } : {}),
      ...(Object.keys(decisionMeta).length ? { decisionMeta } : {}),
      ...(tokenSet ? { tokenSet } : {}),
      ...(Object.keys(tokens).length ? { tokens } : {}),
      ...(effectRef ? { effects: effectRef } : {}),
      // Snippet render mode (D3): only persist when "block" so content-mode
      // payloads stay byte-identical to before (backward-compatible default).
      // The tokenSet/tokens above become the block's styling source at runtime.
      ...(renderMode === "block" ? { renderMode, blockHtml } : {}),
      // Notification settings — persisted only for the notification slot.
      ...(slotId === "notification" ? {
        notifPosition,
        notifDismissible,
        ...(notifAutoDismissMs.trim() !== "" ? { notifAutoDismissMs: Number(notifAutoDismissMs) } : {}),
        notifFrequency,
        ...(notifFrequency === "once_per_period" && notifTtl.trim() !== "" ? { notifTtl: Number(notifTtl), notifTtlUnit } : {}),
        ...(notifCampaign.trim() !== "" ? { notifCampaignId: notifCampaign.trim() } : {}),
      } : {}),
    };
  }

  function handleSave() {
    setError(null);
    // Block render mode without markup would inject an empty block — block the
    // save with a clear message rather than persisting a dud.
    if (renderMode === "block" && blockHtml.trim() === "") {
      setError("Block render mode needs HTML. Add the block markup, or switch back to “Swap content”.");
      return;
    }
    const editingVariant = variant;
    startTrans(async () => {
      const built = buildVariant();

      const savePath =
        revalidatePath ??
        (block.tenantId
          ? `/admin/tenants/${block.tenantId}/personalization/blocks`
          : "/admin/platform/blocks");

      const res = await upsertAdaptiveBlockAction(
        editingVariant
          ? {
              // One audience variant: the default and the active switch stay as they are.
              id:               block.id,
              key:              block.key,
              tenantId:         block.tenantId ?? null,
              isActive:         block.isActive,
              defaultVariant:   block.defaultVariant,
              adaptiveVariants: withVariantContent(block.adaptiveVariants ?? [], editingVariant, built),
            }
          : {
              id:               block.id,
              key:              block.key,
              tenantId:         block.tenantId ?? null,
              isActive,
              defaultVariant:   built,
              adaptiveVariants: block.adaptiveVariants,
            },
        savePath,
      );

      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSaved();
    });
  }

  async function handleRemoveVariant() {
    if (!variant || !existingVariant) return;
    if (!(await confirmDialog(
      `Remove the variant for "${existingVariant.label ?? variant.label}" from ${block.key}? Visitors in this audience then read the default text.`,
      { confirmLabel: "Remove variant", danger: true }))) return;
    setError(null);
    startTrans(async () => {
      const res = await upsertAdaptiveBlockAction(
        {
          id:               block.id,
          key:              block.key,
          tenantId:         block.tenantId ?? null,
          isActive:         block.isActive,
          defaultVariant:   block.defaultVariant,
          adaptiveVariants: withoutVariant(block.adaptiveVariants ?? [], variant.key),
        },
        revalidatePath ?? (block.tenantId ? `/admin/tenants/${block.tenantId}/personalization/blocks` : "/admin/platform/blocks"),
      );
      if (!res.ok) { setError(res.error); return; }
      onSaved();
    });
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]"
        onClick={onClose}
      />

      {/* Drawer */}
      <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-5xl flex-col bg-white shadow-2xl border-l border-neutral-200">

        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4 shrink-0">
          <div>
            <p className="text-xs text-neutral-500 mb-0.5">
              {block.tenantId ? `Tenant block · ${block.tenantId}` : "Platform block"}
            </p>
            <code className="text-sm font-mono font-semibold text-neutral-900">{block.key}</code>
            {variant && (
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200">
                  Variant for {existingVariant?.label ?? variant.label}
                </span>
                {!existingVariant && (
                  <span className="text-neutral-500">New: starts as a copy of the default text.</span>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 transition-colors"
          >
            <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Body: editable form (left) + live preview (right) */}
        <div className="flex-1 flex min-h-0">

          {/* Left column: the form */}
          <div className="w-full md:w-[52%] md:max-w-xl overflow-y-auto px-5 py-5 space-y-6 border-r border-neutral-200">

          {/* ── Platform-content override warning ────────────────────────── */}
          {/* Snippet slots resolve platform-first, so a like-named Content entry
              shadows this adaptive variant live. Read-only detection only. */}
          {contentOverridden && (
            <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
              This variant is overridden by a platform Content entry — edits here won&apos;t show live.
              Edit it in Content, or remove the Content entry.
            </div>
          )}

          {/* ── Active toggle ────────────────────────────────────────────── */}
          {/* Belongs to the whole block, so not shown while editing one variant. */}
          {!variant && (
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div
              onClick={() => setIsActive((v) => !v)}
              className={[
                "relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 transition-colors",
                isActive ? "border-brand-500 bg-brand-500" : "border-neutral-300 bg-neutral-200",
              ].join(" ")}
            >
              <span className={[
                "absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-transform",
                isActive ? "translate-x-3.5" : "translate-x-0.5",
              ].join(" ")} />
            </div>
            <span className="text-sm font-medium text-neutral-800">
              {isActive ? "Active" : "Inactive"}
            </span>
            <span className="text-xs text-neutral-400">
              {isActive ? "Shown to visitors when matched" : "Never rendered"}
            </span>
          </label>
          )}

          {/* ── Content ─────────────────────────────────────────────────── */}
          <fieldset className="space-y-3">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Content</legend>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Headline</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Your primary headline here"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                {slotId === "cta" ? "Text" : "Subtitle"}
              </label>
              {slotId === "hero" || slotId === "cta" ? (
                <RichCopyEditor
                  value={subtitle}
                  onChange={setSubtitle}
                  ariaLabel={slotId === "cta" ? "CTA text" : "Hero subtitle"}
                  placeholder="Supporting copy. Select text to make it bold, italic, or a link."
                  variables={variableCatalogue}
                />
              ) : (
                <textarea
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  rows={3}
                  placeholder="Supporting paragraph beneath the headline."
                  className={`${INPUT_CLS} resize-none`}
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Eyebrow tag <span className="font-normal text-neutral-400">(optional)</span>
              </label>
              <input
                type="text"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="New feature · Trusted by 500+ teams"
                className={INPUT_CLS}
              />
            </div>
          </fieldset>

          {/* ── Layout ──────────────────────────────────────────────────── */}
          <fieldset className="space-y-3">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Layout</legend>

            {/* Layout variant is shown only for slots that have curated options.
                Slots without a layout axis (e.g. conversion) show no control. */}
            {layoutOptions.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">Layout variant</label>
                <LayoutVariantPicker
                  slotId={slotId}
                  options={layoutOptions}
                  value={layoutVariant}
                  onChange={setLayout}
                />
              </div>
            )}

            {/* Content alignment is read only by the Hero block (HeroBlock.tsx).
                On other slots it does nothing, so it is shown for hero only. */}
            {slotId === "hero" && (
              <div className="max-w-[12rem]">
                <label className="block text-xs font-medium text-neutral-700 mb-1">Content alignment</label>
                <select
                  value={contentAlign}
                  onChange={(e) => setAlign(e.target.value as "left" | "center" | "right")}
                  className={INPUT_CLS}
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>
            )}
          </fieldset>

          {/* ── Slides (carousel) ───────────────────────────────────────── */}
          {layoutVariant === "hero_carousel" && (
            <fieldset className="space-y-3 rounded-lg border border-brand-100 bg-brand-50/40 p-3">
              <div className="flex items-center justify-between">
                <legend className="text-[11px] font-semibold uppercase tracking-wider text-brand-500">
                  Carousel slides
                </legend>
                <button
                  type="button"
                  onClick={handleSlideAdd}
                  className="text-[11px] font-medium text-brand-600 hover:text-brand-800 transition-colors"
                >
                  + Add slide
                </button>
              </div>
              <p className="text-[11px] text-neutral-500">
                Each slide is shown in turn (arrows + dots). The main
                Title/Subtitle/Media fields above are used as a fallback when no
                slides are added.
              </p>
              <div className="rounded-lg border border-neutral-100 bg-white px-4 py-2.5">
                <Toggle
                  label="Autoplay slides"
                  hint="off = visitor steps through manually"
                  value={carouselAutoplay}
                  onChange={setCarouselAutoplay}
                />
              </div>
              {slides.length === 0 && (
                <p className="text-xs text-neutral-400 italic">No slides yet — add at least two.</p>
              )}
              {slides.map((slide, idx) => (
                <div key={idx} className="rounded-lg border border-neutral-200 bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-neutral-500">Slide {idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => handleSlideRemove(idx)}
                      className="text-[10px] text-neutral-400 hover:text-red-500 transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Heading</label>
                      <input
                        type="text"
                        value={slide.heading ?? ""}
                        onChange={(e) => handleSlideChange(idx, "heading", e.target.value)}
                        placeholder="Slide headline"
                        className={SMALL_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Subheading</label>
                      <input
                        type="text"
                        value={slide.subheading ?? ""}
                        onChange={(e) => handleSlideChange(idx, "subheading", e.target.value)}
                        placeholder="Supporting line"
                        className={SMALL_INPUT_CLS}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-neutral-500 mb-1">Media (image or video)</label>
                    <SlideMediaEditor
                      tenantId={tenantId}
                      media={slide.media}
                      onChange={(m) => handleSlideMediaChange(idx, m)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">CTA label</label>
                      <input
                        type="text"
                        value={slide.ctaLabel ?? ""}
                        onChange={(e) => handleSlideChange(idx, "ctaLabel", e.target.value)}
                        placeholder="Learn more"
                        className={SMALL_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">CTA URL</label>
                      <input
                        type="text"
                        value={slide.ctaUrl ?? ""}
                        onChange={(e) => handleSlideChange(idx, "ctaUrl", e.target.value)}
                        placeholder="/contact"
                        className={SMALL_INPUT_CLS}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </fieldset>
          )}

          {/* ── Media ───────────────────────────────────────────────────── */}
          <fieldset className="space-y-4">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Media</legend>

            {/* Type selector */}
            <div className="flex gap-2">
              {(["none", "image", "video"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMediaType(t)}
                  className={TOGGLE_BTN(mediaType === t)}
                >
                  {t === "none" ? "None" : t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>

            {/* Image fields */}
            {mediaType === "image" && (
              <ImagePicker
                tenantId={tenantId}
                url={imageUrl}
                alt={imageAlt}
                objectPosition={imageObjectPosition}
                onUrlChange={setImageUrl}
                onAltChange={setImageAlt}
                onObjectPositionChange={setImageObjectPosition}
              />
            )}

            {/* Video fields */}
            {mediaType === "video" && (
              <div className="space-y-4">
                {/* Source tabs */}
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">Video source</label>
                  <div className="flex gap-1.5">
                    {(["upload", "youtube", "vimeo"] as const).map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setVideoSource(src)}
                        className={[
                          "rounded-md border px-3 py-1 text-xs font-medium transition-colors",
                          videoSource === src
                            ? "border-neutral-800 bg-neutral-800 text-white"
                            : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400",
                        ].join(" ")}
                      >
                        {src === "upload" ? "Upload" : src.charAt(0).toUpperCase() + src.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <VideoOptions
                  source={videoSource}
                  tenantId={tenantId}
                  videoUrl={videoUrl}
                  videoPoster={videoPoster}
                  videoObjectPosition={videoObjectPosition}
                  videoId={videoId}
                  autoplay={videoAutoplay}
                  loop={videoLoop}
                  muted={videoMuted}
                  controls={videoControls}
                  onVideoUrl={setVideoUrl}
                  onVideoPoster={setVideoPoster}
                  onVideoObjectPosition={setVideoObjectPosition}
                  onVideoId={setVideoId}
                  onAutoplay={setVideoAutoplay}
                  onLoop={setVideoLoop}
                  onMuted={setVideoMuted}
                  onControls={setVideoControls}
                />
              </div>
            )}

            {/* Media side — only affects the cta_media_split variant. */}
            {slotId === "cta" && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Media side <span className="font-normal text-neutral-400">(cta_media_split)</span>
                </label>
                <select
                  value={ctaMediaSide}
                  onChange={(e) => setCtaMediaSide(e.target.value as "" | "left" | "right")}
                  className={INPUT_CLS}
                >
                  <option value="">Default (inherit)</option>
                  <option value="left">Left</option>
                  <option value="right">Right</option>
                </select>
              </div>
            )}

            {/* Form — only affects the cta_newsletter variant. The inline signup
                submits through the selected registered tenant form. */}
            {slotId === "cta" && layoutVariant === "cta_newsletter" && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Form <span className="font-normal text-neutral-400">(cta_newsletter)</span>
                </label>
                <select
                  value={ctaFormKey}
                  onChange={(e) => setCtaFormKey(e.target.value)}
                  className={INPUT_CLS}
                >
                  <option value="">No form (hidden)</option>
                  {getAllFormDefinitions().map((f) => (
                    <option key={f.key} value={f.key}>{f.title} ({f.key})</option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-neutral-400">
                  Submissions go to the standard forms pipeline (encrypted storage, optional Turnstile, confirmation email).
                </p>
              </div>
            )}
          </fieldset>

          {/* ── CTAs ────────────────────────────────────────────────────── */}
          <fieldset className="space-y-3">
            <div className="flex items-center justify-between">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">CTAs</legend>
              {ctas.length < 2 && (
                <button
                  type="button"
                  onClick={() => setCtas((prev) => [...prev, { label: "", href: "", variant: "primary" }])}
                  className="text-[11px] font-medium text-brand-600 hover:text-brand-800 transition-colors"
                >
                  + Add CTA
                </button>
              )}
            </div>
            {ctas.length === 0 && (
              <p className="text-xs text-neutral-400 italic">No CTAs — add up to 2.</p>
            )}
            {ctas.map((cta, idx) => (
              <CtaRow
                key={idx}
                cta={cta}
                idx={idx}
                onChange={handleCtaChange}
                onRemove={handleCtaRemove}
              />
            ))}
          </fieldset>

          {/* ── Items (proof / feature) ──────────────────────────────────── */}
          {hasItems(slotId) && (
            <fieldset className="space-y-3">
              <div className="flex items-center justify-between">
                <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                  Items ({slotId === "proof" ? "stats / quotes" : "feature cards"})
                </legend>
                <button
                  type="button"
                  onClick={() => setItems((prev) => [...prev, emptyItem()])}
                  className="text-[11px] font-medium text-brand-600 hover:text-brand-800 transition-colors"
                >
                  + Add item
                </button>
              </div>
              {items.length === 0 && (
                <p className="text-xs text-neutral-400 italic">No items yet.</p>
              )}
              {items.map((item, idx) => (
                <ItemRow
                  key={idx}
                  item={item}
                  idx={idx}
                  tenantId={tenantId}
                  slotId={slotId}
                  variables={variableCatalogue}
                  onChange={handleItemChange}
                  onMediaChange={handleItemMediaChange}
                  onMediaSideChange={handleItemMediaSideChange}
                  onRemove={handleItemRemove}
                />
              ))}
            </fieldset>
          )}

          {/* ── Notification settings (notification slot only) ──────────────── */}
          {slotId === "notification" && (
            <fieldset className="space-y-3 rounded-lg border border-neutral-200 p-4">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Notification
              </legend>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Position</label>
                  <select value={notifPosition} onChange={(e) => setNotifPosition(e.target.value as NotificationPosition)} className={SMALL_INPUT_CLS}>
                    <option value="top">Top banner</option>
                    <option value="bottom">Bottom banner</option>
                    <option value="left">Left toast</option>
                    <option value="right">Right toast</option>
                    <option value="center">Center modal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Frequency</label>
                  <select value={notifFrequency} onChange={(e) => setNotifFrequency(e.target.value as NotificationFrequency)} className={SMALL_INPUT_CLS}>
                    <option value="always">Always</option>
                    <option value="once_per_session">Once per session</option>
                    <option value="once_per_period">Once per period</option>
                  </select>
                </div>
              </div>

              {notifFrequency === "once_per_period" && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Period</label>
                    <input type="number" min="1" value={notifTtl} onChange={(e) => setNotifTtl(e.target.value)} placeholder="7" className={SMALL_INPUT_CLS} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Unit</label>
                    <select value={notifTtlUnit} onChange={(e) => setNotifTtlUnit(e.target.value as NotificationTtlUnit)} className={SMALL_INPUT_CLS}>
                      <option value="hours">hours</option>
                      <option value="days">days</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Auto-dismiss (ms)</label>
                  <input
                    type="number" min="0" value={notifAutoDismissMs}
                    onChange={(e) => setNotifAutoDismissMs(e.target.value)}
                    placeholder={notifPosition === "center" ? "n/a for modal" : "0 = never"}
                    disabled={notifPosition === "center"}
                    className={SMALL_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">Campaign id (optional)</label>
                  <input type="text" value={notifCampaign} onChange={(e) => setNotifCampaign(e.target.value)} placeholder="spring-2026" className={SMALL_INPUT_CLS} />
                </div>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-neutral-600">
                <input type="checkbox" checked={notifDismissible} onChange={(e) => setNotifDismissible(e.target.checked)} />
                Dismissible (the center modal is always closable)
              </label>
              <p className="text-[10px] text-neutral-400">
                Auto-dismiss applies to banners and toasts only. Bump the campaign id to reset the frequency cap after a message change.
              </p>

              <div>
                <label className="block text-[10px] font-medium text-neutral-500 mb-0.5">
                  Media side <span className="font-normal text-neutral-400">(when media is set)</span>
                </label>
                <select
                  value={ctaMediaSide}
                  onChange={(e) => setCtaMediaSide(e.target.value as "" | "left" | "right")}
                  className={SMALL_INPUT_CLS}
                >
                  <option value="">Default (left)</option>
                  <option value="left">Left</option>
                  <option value="right">Right</option>
                </select>
                <p className="mt-0.5 text-[10px] text-neutral-400">
                  Add an image or video in the Media section above; it renders beside the message across every position.
                </p>
              </div>
            </fieldset>
          )}

          {/* ── AI / Decision metadata ──────────────────────────────────────── */}
          <fieldset className="space-y-3 rounded-lg border border-neutral-200 p-4">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
              AI / Decision
            </legend>
            <p className="text-xs text-neutral-500">
              Structured signals the AI uses to decide whether to show this variant. Complete all
              fields to make it AI-selectable; an incomplete block still works as a manual/rule-based
              fallback.
            </p>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Decision label</label>
              <input
                type="text"
                value={decisionMeta.decisionLabel ?? ""}
                onChange={(e) => setDM({ decisionLabel: e.target.value })}
                placeholder="Google — Problem Aware"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Decision summary</label>
              <textarea
                value={decisionMeta.decisionSummary ?? ""}
                onChange={(e) => setDM({ decisionSummary: e.target.value })}
                rows={2}
                placeholder="One sentence: what this variant communicates and why a visitor should see it."
                className={`${INPUT_CLS} resize-none`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Intended audience</label>
              <input
                type="text"
                value={decisionMeta.intendedAudience ?? ""}
                onChange={(e) => setDM({ intendedAudience: e.target.value })}
                placeholder="First-time visitors from Google with no role context"
                className={INPUT_CLS}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Intent level</label>
                <select
                  value={decisionMeta.intentLevel ?? ""}
                  onChange={(e) => setDM({ intentLevel: (e.target.value || undefined) as IntentLevel | undefined })}
                  className={INPUT_CLS}
                >
                  <option value="">—</option>
                  {INTENT_LEVELS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Tone</label>
                <select
                  value={decisionMeta.tone ?? ""}
                  onChange={(e) => setDM({ tone: (e.target.value || undefined) as VariantTone | undefined })}
                  className={INPUT_CLS}
                >
                  <option value="">—</option>
                  {VARIANT_TONES.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Funnel stages</label>
              <div className="flex flex-wrap gap-2">
                {FUNNEL_STAGES.map((s) => {
                  const on = decisionMeta.funnelStages?.includes(s) ?? false;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setDM({ funnelStages: toggleArrayValue(decisionMeta.funnelStages, s) })}
                      className={`rounded-full border px-3 py-1 text-xs transition-colors ${on ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-neutral-200 text-neutral-600 hover:border-neutral-300"}`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Best for sources</label>
              <div className="flex flex-wrap gap-2">
                {VISITOR_SOURCES.map((s) => {
                  const on = decisionMeta.bestForSources?.includes(s) ?? false;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setDM({ bestForSources: toggleArrayValue(decisionMeta.bestForSources, s) })}
                      className={`rounded-full border px-3 py-1 text-xs transition-colors ${on ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-neutral-200 text-neutral-600 hover:border-neutral-300"}`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Primary goal</label>
              <input
                type="text"
                value={decisionMeta.primaryGoal ?? ""}
                onChange={(e) => setDM({ primaryGoal: e.target.value })}
                placeholder="Book a demo"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Supporting goals <span className="font-normal text-neutral-400">(comma-separated, optional)</span>
              </label>
              <input
                type="text"
                value={(decisionMeta.supportingGoals ?? []).join(", ")}
                onChange={(e) => setDM({ supportingGoals: csvToArray(e.target.value) })}
                placeholder="Newsletter signup, Watch demo video"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Exclusions <span className="font-normal text-neutral-400">(comma-separated, optional)</span>
              </label>
              <input
                type="text"
                value={(decisionMeta.exclusions ?? []).join(", ")}
                onChange={(e) => setDM({ exclusions: csvToArray(e.target.value) })}
                placeholder="Returning customers, Logged-in users"
                className={INPUT_CLS}
              />
            </div>
          </fieldset>

          {/* ── Snippet render mode (D3) ──────────────────────────────────── */}
          <fieldset className="space-y-3">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              Snippet render mode
            </legend>
            <div className="flex flex-col gap-1.5">
              <label className="flex items-start gap-2 text-xs cursor-pointer">
                <input
                  type="radio"
                  name="mc-render-mode"
                  checked={renderMode === "content"}
                  onChange={() => setRenderMode("content")}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium text-neutral-800">Swap content</span>
                  <span className="block text-[11px] text-neutral-500">
                    Default. Replaces text / innerHTML / href in the host&apos;s own element, inheriting its styling. Safe, no CSS conflicts.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs cursor-pointer">
                <input
                  type="radio"
                  name="mc-render-mode"
                  checked={renderMode === "block"}
                  onChange={() => setRenderMode("block")}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium text-neutral-800">Styled block</span>
                  <span className="block text-[11px] text-neutral-500">
                    Injects your own HTML as one block that adopts the tenant tokens (the Design → Token set below) via scoped <code className="font-mono">--mc-*</code> variables.
                  </span>
                </span>
              </label>
            </div>

            {renderMode === "block" && (
              <div className="space-y-1.5">
                <label htmlFor="mc-block-html" className="block text-xs font-medium text-neutral-700">
                  Block HTML
                </label>
                <textarea
                  id="mc-block-html"
                  value={blockHtml}
                  onChange={(e) => setBlockHtml(e.target.value)}
                  rows={8}
                  spellCheck={false}
                  placeholder={'<div class="mc-hero">\n  <h2 style="color:var(--mc-color-primary)">…</h2>\n</div>'}
                  className={`${INPUT_CLS} font-mono text-[11px] leading-relaxed`}
                />
                <p className="text-[11px] text-neutral-400">
                  Use <code className="font-mono">var(--mc-color-primary)</code> etc. for brand styling, and prefix classes with <code className="font-mono">mc-</code> (the snippet scopes a reset around them). Pick the styling below under <span className="font-medium">Design → Token set</span>; leave it empty to fall back to the tenant defaults.
                  {" "}
                  <span className="text-neutral-500">This HTML is operator-authored — same trust boundary as <code className="font-mono">data-mc-html</code>; it is injected as-is (no extra sanitisation).</span>
                </p>
              </div>
            )}
          </fieldset>

          {/* ── Block-level design tokens ─────────────────────────────────── */}
          <fieldset className="space-y-3">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              Design
            </legend>
            <Toggle
              label="Custom design for this block"
              hint={overrideDesign ? "Overriding the site theme" : "Off = inherit the site theme (recommended)"}
              value={overrideDesign}
              onChange={(v) => {
                setOverrideDesign(v);
                if (!v) { setTokenSet(""); setTokens({}); }
              }}
            />
            {!overrideDesign && (
              <p className="text-xs text-neutral-500">
                This block uses the site theme. Turn on to restyle just this block — pick a reusable
                token set (Design → Blocks) or set individual tokens; anything left empty still
                inherits the theme.
              </p>
            )}

            {overrideDesign && (
            <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Token set</label>
              <select
                value={tokenSet}
                onChange={(e) => setTokenSet(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">— none (site theme) —</option>
                {availableSets.map((s) => (
                  <option key={s.id} value={s.key}>{s.name} ({s.key})</option>
                ))}
              </select>
              {availableSets.length === 0 && (
                <p className="text-[11px] text-neutral-400 mt-1">
                  No token sets for this block type yet — create one in Design → Blocks (set its
                  scope to “{slotId}” or leave it unscoped), or use the inline overrides below.
                </p>
              )}
            </div>

            {visibleTokenGroups.map((group) => (
              <div key={group.title} className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{group.title}</p>
                <div className="grid grid-cols-2 gap-2">
                  {group.fields.map((f) => {
                    const raw = (tokens as Record<string, string>)[f.key] ?? "";
                    // Value inherited from the selected named set (preview only).
                    const setVal = (selectedSet?.tokens as Record<string, string> | undefined)?.[f.key] ?? "";
                    const inherited = !raw && Boolean(setVal);
                    return (
                      <label key={f.key} className="block">
                        <span className="block text-[11px] font-medium text-neutral-600 mb-0.5">
                          {f.label}
                          {inherited && <span className="ml-1 text-[10px] font-normal text-indigo-400">· from set</span>}
                        </span>
                        {f.kind === "surface" ? (
                          <select value={raw} onChange={(e) => setToken(f.key, e.target.value)} className={INPUT_CLS}>
                            {["", ...VALID_SURFACE_ROLES].map((o) => (
                              <option key={o} value={o}>
                                {o === "" ? (setVal ? `— set: ${setVal} —` : "— none —") : o}
                              </option>
                            ))}
                          </select>
                        ) : f.kind === "color" ? (
                          <span className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={isHex(raw) ? raw : isHex(setVal) ? setVal : "#ffffff"}
                              onChange={(e) => setToken(f.key, e.target.value)}
                              className="h-8 w-8 shrink-0 rounded border border-neutral-300 cursor-pointer p-0"
                              title={inherited ? `Inherited from set: ${setVal}` : undefined}
                            />
                            <input
                              value={raw}
                              onChange={(e) => setToken(f.key, e.target.value)}
                              placeholder={setVal || "#111827"}
                              className={INPUT_CLS + " font-mono" + (inherited ? " placeholder:text-indigo-400" : "")}
                            />
                          </span>
                        ) : (
                          <input
                            value={raw}
                            onChange={(e) => setToken(f.key, e.target.value)}
                            placeholder={setVal || f.placeholder || ""}
                            className={INPUT_CLS + (inherited ? " placeholder:text-indigo-400" : "")}
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
            </div>
            )}
          </fieldset>

          {/* ── Block-level motion effects ─────────────────────────────────── */}
          <fieldset className="space-y-3">
            <legend className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              Motion
            </legend>
            <p className="text-xs text-neutral-500">
              Declarative entrance and emphasis effects for this block. Pick a named set from the
              library, add effects inline, disable motion entirely, or leave it on None to inherit
              the block-type or tenant default.
            </p>
            <BlockEffectPicker value={effectRef} onChange={setEffectRef} effectSets={effectSets} />
          </fieldset>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          </div>

          {/* Right column: live preview (full-fidelity, real block components) */}
          <div className="hidden md:flex flex-1 flex-col bg-neutral-100 min-w-0">
            <div className="flex items-center justify-between px-4 py-2 border-b border-neutral-200 bg-white shrink-0">
              <span className="text-xs font-semibold text-neutral-700">Live preview</span>
              <div className="flex items-center gap-3">
                {/* Replay the current (unsaved) Motion effect on the preview. */}
                {hasEffects(effectRef, effectSets) && (
                  <button
                    type="button"
                    onClick={() => setMotionReplay((n) => n + 1)}
                    className="rounded border border-neutral-300 px-2 py-0.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
                  >
                    Replay motion
                  </button>
                )}
                <span className="text-[10px] text-neutral-400">
                  {isPreviewStale ? "updating…" : `${previewSubject} · tenant theme`}
                </span>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-neutral-200 p-4">
              {previewSrc ? (
                // Device frame: a 16:9 box scaled to the column width. The iframe
                // renders at the real desktop viewport, then scales down — so the
                // hero's crop matches what a visitor sees on that desktop.
                // Wrapped in MotionPreview so the block's current Motion effect
                // plays on the preview (via the shared runtime CSS) and can be
                // replayed. The iframe is sandboxed (no scripts), so the effect is
                // applied here in the admin, not inside the frame.
                <MotionPreview effectRef={effectRef} effectSets={effectSets} replaySignal={motionReplay}>
                <div
                  ref={previewBoxRef}
                  className="relative mx-auto w-full max-w-[1280px] overflow-hidden rounded-md border border-neutral-300 bg-white shadow-sm"
                  style={{ aspectRatio: `${PREVIEW_VIEWPORT.width} / ${PREVIEW_VIEWPORT.height}` }}
                >
                  <iframe
                    src={previewSrc}
                    title="Block preview"
                    className="absolute left-0 top-0 origin-top-left border-0 bg-white"
                    style={{
                      width:  PREVIEW_VIEWPORT.width,
                      height: PREVIEW_VIEWPORT.height,
                      transform: `scale(${previewScale})`,
                    }}
                    sandbox="allow-same-origin"
                  />
                </div>
                </MotionPreview>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-neutral-400">
                  Loading preview…
                </div>
              )}
            </div>
            <p className="px-4 py-2 text-[10px] leading-snug text-neutral-400 border-t border-neutral-200 bg-white shrink-0">
              Shows the {previewSubject} with this tenant&apos;s theme and any per-block design override.
              Interactive parts (carousel auto-advance, video playback) display their first frame.
            </p>
          </div>

        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-neutral-200 px-5 py-4 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
            >
              Cancel
            </button>
            {variant && existingVariant && (
              <button
                type="button"
                onClick={handleRemoveVariant}
                disabled={isPending}
                className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-500 transition-colors hover:border-red-300 hover:text-red-600 disabled:opacity-40"
              >
                Remove variant
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending}
            className={[
              "rounded-lg px-5 py-2 text-sm font-semibold text-white transition-colors",
              isPending
                ? "cursor-not-allowed bg-brand-300"
                : "bg-brand-500 hover:bg-brand-600 active:bg-brand-700",
            ].join(" ")}
          >
            {isPending ? "Saving…" : variant ? "Save variant" : "Save block"}
          </button>
        </div>

      </aside>
    </>
  );
}
