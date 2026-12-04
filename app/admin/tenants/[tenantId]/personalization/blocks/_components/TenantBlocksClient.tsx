"use client";

/**
 * TenantBlocksClient
 *
 * Interactive block list for a specific tenant.
 *
 * Per block key shows:
 *   - "Customized"         — tenant has its own row (edit button)
 *   - "Platform default"   — using platform block (customize button)
 *   - "Not configured"     — no block exists at all (create button)
 *   - "Own"                — a tenant block the platform has no key for, such
 *                            as a page's own hero_page_contact (edit button)
 *
 * Within a slot the blocks come in two groups, each folds away: the sections
 * that belong to one page (`hero_page_functies`), listed by page name, and the
 * blocks a rule picks. Each row says how often the last 30 days put it in front
 * of a visitor (lib/adaptive-blocks/block-overview.ts), and a filter shows the
 * ones nothing picked.
 *
 * A second view, "Pages × audiences", lays the page sections out as a grid of
 * pages against the audiences they have their own text for (PageAudienceMatrix),
 * and opens the editor on one audience variant from there.
 *
 * Customize / Create open the edit drawer seeded with the platform-default
 * variant as an unsaved draft. NO tenant row is written on open: the drawer's
 * Save upserts on (key, tenant) and creates the tenant row only then. So a
 * Customize you cancel leaves the block on the platform default.
 */

import { confirmDialog } from "@/components/admin/DialogHost";
import { useState, useCallback, useMemo, useTransition, useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter }                             from "next/navigation";
import { EditBlockDrawer }                       from "@/components/admin/EditBlockDrawer";
import { BlockPreviewModal }                     from "@/components/admin/BlockPreviewModal";
import type { BlockTokenSet }                     from "@/design-system/theme/block-token-set";
import type { EffectSet }                         from "@/design-system/effects/effect-ref";
import { deleteAdaptiveBlockAction } from "@/lib/adaptive-blocks/adaptive-blocks-actions";
import type { RuleUsageRef } from "@/lib/adaptive-blocks/rules-usage";
import Link from "next/link";
import { saveSlotModesAction, type SaveSlotModesInput, type SlotModeFormValue } from "../slot-modes-actions";
import type { AdaptiveBlockData }                from "@/cms/types";
import { resolveSlotBlocks, type BlockStatus, type ResolvedSlotBlock } from "@/lib/adaptive-blocks/resolve-slot-blocks";
import { blockGroup, blockDisplayName, blockReach, type BlockGroup, type BlockReach } from "@/lib/adaptive-blocks/block-overview";
import { PageAudienceMatrix } from "./PageAudienceMatrix";
import type { TenantAdaptiveSlotSettings, TenantSlotMode, CustomAttributeDeclaration, CopyVariable } from "@/tenant/types";

// ── Slot selection mode ─────────────────────────────────────────────────────────

/** The six slots that carry a selection mode (aligned with ADAPTIVE_SLOT_REGISTRY). */
type ModeSlotId = keyof SaveSlotModesInput;
const MODE_SLOT_IDS: readonly ModeSlotId[] = ["hero", "proof", "cta", "feature", "conversion", "notification"];

const MODE_OPTIONS: Array<{ value: TenantSlotMode; label: string; hint: string }> = [
  { value: "ai-assisted", label: "AI-assisted", hint: "AI may pick this slot when confidence gates pass, and falls back to rules." },
  { value: "rules-only",  label: "Rules only",  hint: "Always use the rules plan key. AI is never consulted for this slot." },
  { value: "static",      label: "Static",      hint: "Always serve the fixed key you choose, regardless of context." },
];

/** Build the editable slot-mode form from saved settings (defaults to ai-assisted). */
function buildSlotModes(saved: TenantAdaptiveSlotSettings | null): SaveSlotModesInput {
  const one = (id: ModeSlotId): SlotModeFormValue => ({
    mode:      saved?.[id]?.mode      ?? "ai-assisted",
    staticKey: saved?.[id]?.staticKey ?? "",
  });
  return {
    hero: one("hero"), proof: one("proof"), cta: one("cta"),
    feature: one("feature"), conversion: one("conversion"), notification: one("notification"),
  };
}

// ── SlotModeControl (inline, per slot section) ──────────────────────────────────

function SlotModeControl({
  value,
  knownKeys,
  onChange,
}: {
  value:     SlotModeFormValue;
  knownKeys: readonly string[];
  onChange:  (patch: Partial<SlotModeFormValue>) => void;
}) {
  const hint = MODE_OPTIONS.find((o) => o.value === value.mode)?.hint;
  return (
    <div className="flex flex-wrap items-center gap-2" title={hint}>
      <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Mode</span>
      <select
        value={value.mode}
        onChange={(e) => onChange({ mode: e.target.value as TenantSlotMode })}
        className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
      >
        {MODE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      {value.mode === "static" && (
        <select
          value={value.staticKey ?? ""}
          onChange={(e) => onChange({ staticKey: e.target.value })}
          className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
        >
          <option value="" disabled>Choose a fixed key</option>
          {knownKeys.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
      )}
    </div>
  );
}

// ── Types ──────────────────────────────────────────────────────────────────────

type ResolvedBlock = ResolvedSlotBlock<AdaptiveBlockData>;

// The block a read-only preview should render.
interface PreviewTarget {
  blockKey:    string;
  variant:     AdaptiveBlockData["defaultVariant"];
  statusLabel: string;
}

// ── BlockRow ──────────────────────────────────────────────────────────────────

const countFormat = new Intl.NumberFormat("en-US");

/** How often the window put this block in front of a visitor. Nothing when there are no counts. */
function ReachBadge({ reach, windowDays }: { reach: BlockReach; windowDays: number }) {
  const chip = "shrink-0 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ring-1";
  const quiet = `${chip} bg-amber-50 text-amber-700 ring-amber-200`;
  const calm  = `${chip} bg-neutral-100 text-neutral-500 ring-neutral-200`;
  const live  = `${chip} bg-emerald-50 text-emerald-700 ring-emerald-200`;

  if (reach.variantsTotal !== undefined) {
    if (reach.variantsTotal === 0) {
      return <span className={calm} title="This page section has no variants: every visitor reads the same">Same for everyone</span>;
    }
    return (
      <span
        className={reach.quiet ? quiet : live}
        title={`Variants whose audience a rule picked in the last ${windowDays} days. AI picks are not counted.`}
      >
        {reach.variantsInUse} of {reach.variantsTotal} variants in use
      </span>
    );
  }
  if (reach.picked > 0) {
    return (
      <span className={live} title={`Times a rule picked this block in the last ${windowDays} days. AI picks are not counted.`}>
        Picked {countFormat.format(reach.picked)}× · {windowDays}d
      </span>
    );
  }
  if (reach.inDefaultPlan) {
    return <span className={calm} title="Visitors no rule matched get this block">Default plan</span>;
  }
  return (
    <span className={quiet} title={`No rule picked this block in the last ${windowDays} days. AI picks are not counted.`}>
      Not picked · {windowDays}d
    </span>
  );
}

function BlockRow({
  resolved,
  tenantId,
  revalidatePath,
  rules,
  rulesHref,
  displayName,
  reach,
  windowDays,
  onEdit,
  onCustomized,
  onPreview,
}: {
  resolved:       ResolvedBlock;
  tenantId:       string;
  revalidatePath: string;
  rules:          RuleUsageRef[];
  rulesHref:      string;
  displayName:    string | null;
  reach:          BlockReach | null;
  windowDays:     number;
  onEdit:         (block: AdaptiveBlockData) => void;
  onCustomized:   (block: AdaptiveBlockData) => void;
  onPreview:      (payload: PreviewTarget) => void;
}) {
  const router = useRouter();
  const [resetting, startReset] = useTransition();
  const [showRules, setShowRules] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // The block a read-only preview would render: the tenant variant when
  // customized, else the platform-default variant. "missing" has no source.
  const block       = resolved.tenantBlock ?? resolved.platformBlock;
  const canPreview   = !!block;
  const statusLabel  = resolved.status === "customized" ? "tenant variant"
    : resolved.status === "own" ? "own block"
    : resolved.status === "platform" ? "platform default" : "not configured";

  function openPreview() {
    if (!block) return;
    onPreview({ blockKey: resolved.blockKey, variant: block.defaultVariant, statusLabel });
  }

  async function handleReset() {
    const id = resolved.tenantBlock?.id;
    if (!id) return;
    setDeleteError(null);
    // When rules reference this block, spell out that deleting reverts them to the
    // platform default (they keep resolving, just with the platform content).
    const ruleNote = rules.length > 0
      ? `\n\n${rules.length} rule(s) use this block:\n${rules.map((r) => `• ${r.label}`).join("\n")}\n\nDeleting reverts them to the platform default.`
      : "";
    if (!(await confirmDialog(
      `Reset "${resolved.blockKey}" to the platform default? This tenant's customization for this block will be discarded.${ruleNote}`,
      { confirmLabel: "Reset", danger: true }))) return;
    startReset(async () => {
      // confirmRevert acknowledges the note above; the server still refuses if the
      // delete would orphan a rule (no platform fallback).
      const res = await deleteAdaptiveBlockAction(id, revalidatePath, { confirmRevert: true });
      if (res.ok) router.refresh();
      else setDeleteError(res.error);
    });
  }

  function handleCustomize() {
    // Open the edit drawer seeded with the platform-default variant as an
    // UNSAVED draft. No tenant row is written here: the drawer's Save action
    // upserts on (key, tenant) and creates the tenant row only then, so a
    // Customize you cancel leaves the block on the platform default.
    if (resolved.platformBlock) {
      // Customize an inherited platform block: start from its content, but as a
      // new tenant row (id cleared so Save inserts instead of updating the
      // platform row).
      onCustomized({ ...resolved.platformBlock, id: "", tenantId });
    } else {
      // Create a not-configured block from scratch.
      onCustomized({
        id:               "",
        key:              resolved.blockKey,
        tenantId,
        isActive:         true,
        defaultVariant:   { title: "", subtitle: "" },
        adaptiveVariants: [],
      });
    }
  }

  // A switched-off rule still names the block but never picks it: it is listed
  // greyed out and left out of the count.
  const onRules  = rules.filter((r) => r.enabled !== false);
  const offCount = rules.length - onRules.length;

  const statusBadge = {
    customized: (
      <span className="inline-flex items-center rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-medium text-brand-700 ring-1 ring-brand-200">
        Customized
      </span>
    ),
    platform: (
      <span className="inline-flex items-center rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 ring-1 ring-neutral-200">
        Platform default
      </span>
    ),
    own: (
      <span
        title="This tenant's own block: there is no platform default for this key"
        className="inline-flex items-center rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-medium text-brand-700 ring-1 ring-brand-200"
      >
        Own
      </span>
    ),
    missing: (
      <span className="inline-flex items-center rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 ring-1 ring-amber-200">
        Not configured
      </span>
    ),
  }[resolved.status];

  return (
    <div className="space-y-1">
    <div
      className={[
        "group flex items-center gap-3 rounded-lg border px-4 py-2.5 transition-colors",
        canPreview ? "cursor-pointer" : "",
        resolved.status === "customized" || resolved.status === "own"
          ? "border-brand-200 bg-brand-50/30 hover:border-brand-300"
          : resolved.status === "platform"
            ? "border-neutral-200 bg-white hover:border-neutral-300"
            : "border-dashed border-neutral-200 bg-neutral-50/50",
      ].join(" ")}
      // The whole row opens a read-only preview (keyboard-accessible). Action
      // buttons stopPropagation so they never trigger this.
      {...(canPreview ? {
        role: "button" as const,
        tabIndex: 0,
        "aria-label": `Preview ${resolved.blockKey}`,
        onClick: openPreview,
        onKeyDown: (e: ReactKeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPreview(); }
        },
      } : {})}
    >

      {displayName ? (
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="truncate text-xs font-semibold text-neutral-800">{displayName}</span>
          <code className="hidden truncate text-[10px] font-mono text-neutral-400 sm:inline">{resolved.blockKey}</code>
        </span>
      ) : (
        <code className="min-w-0 flex-1 truncate text-xs font-mono font-semibold text-neutral-800">
          {resolved.blockKey}
        </code>
      )}

      {block?.defaultVariant.title && (
        <span className="hidden sm:block max-w-[200px] truncate text-[11px] text-neutral-400">
          {block.defaultVariant.title.length > 55
            ? `${block.defaultVariant.title.slice(0, 55)}…`
            : block.defaultVariant.title}
        </span>
      )}

      {statusBadge}

      {reach && <ReachBadge reach={reach} windowDays={windowDays} />}

      {/* Used-in-rules badge — toggles the rule list below the row. */}
      {rules.length > 0 && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setShowRules((v) => !v); }}
          aria-expanded={showRules}
          title={offCount > 0
            ? `Show the rules that use this block. ${offCount} of them ${offCount === 1 ? "is" : "are"} switched off and never pick${offCount === 1 ? "s" : ""} it.`
            : "Show the rules that use this block"}
          className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${
            onRules.length > 0
              ? "bg-indigo-50 text-indigo-700 ring-indigo-200 hover:bg-indigo-100"
              : "bg-neutral-100 text-neutral-500 ring-neutral-200 hover:bg-neutral-200"
          }`}
        >
          {onRules.length > 0
            ? <>Used in {onRules.length} rule{onRules.length === 1 ? "" : "s"}</>
            : <>Only in rules that are off</>}
          {onRules.length > 0 && offCount > 0 && (
            <span className="font-normal text-indigo-400">· {offCount} off</span>
          )}
          <span aria-hidden="true">{showRules ? "▴" : "▾"}</span>
        </button>
      )}

      {/* Preview (eye) — discoverable even without the row click. */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); openPreview(); }}
        disabled={!canPreview}
        title={canPreview ? "Preview this block" : "No preview: this block is not configured"}
        aria-label={`Preview ${resolved.blockKey}`}
        className="shrink-0 rounded-md border border-neutral-200 bg-white p-1.5 text-neutral-500 transition-colors hover:border-brand-300 hover:text-brand-600 disabled:cursor-not-allowed disabled:opacity-30"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </button>

      {/* Actions */}
      {(resolved.status === "customized" || resolved.status === "own") && resolved.tenantBlock && (
        <>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onEdit(resolved.tenantBlock!); }}
            className="shrink-0 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-600 opacity-0 transition-all hover:border-brand-300 hover:text-brand-600 group-hover:opacity-100"
          >
            Edit
          </button>
          {resolved.platformBlock && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); handleReset(); }}
              disabled={resetting}
              title="Discard this tenant's customization and fall back to the platform default"
              className="shrink-0 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-500 opacity-0 transition-all hover:border-red-300 hover:text-red-600 group-hover:opacity-100 disabled:opacity-40"
            >
              {resetting ? "…" : "Reset to default"}
            </button>
          )}
        </>
      )}

      {resolved.status === "platform" && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); handleCustomize(); }}
          className="shrink-0 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-600 opacity-0 transition-all hover:border-brand-300 hover:text-brand-700 group-hover:opacity-100"
        >
          Customize
        </button>
      )}

      {resolved.status === "missing" && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); handleCustomize(); }}
          className="shrink-0 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700 opacity-0 transition-all hover:bg-amber-100 group-hover:opacity-100"
        >
          Create
        </button>
      )}

    </div>

    {/* Rules that use this block (toggled by the "Used in N rules" badge). */}
    {showRules && rules.length > 0 && (
      <div className="rounded-md border border-indigo-100 bg-indigo-50/50 px-3 py-2 text-[11px] text-neutral-600">
        <p className="mb-1 font-medium text-neutral-700">
          Used by {onRules.length} rule{onRules.length === 1 ? "" : "s"}
          {offCount > 0 && <span className="font-normal text-neutral-400">, and {offCount} that {offCount === 1 ? "is" : "are"} off</span>}:
        </p>
        <ul className="space-y-0.5">
          {[...onRules, ...rules.filter((r) => r.enabled === false)].map((r) => {
            const off = r.enabled === false;
            return (
              <li key={`${r.ruleId}-${r.field}`} className={`flex items-center gap-1.5 ${off ? "text-neutral-400" : ""}`}>
                <span className={`inline-block h-1 w-1 rounded-full shrink-0 ${off ? "bg-neutral-300" : "bg-indigo-400"}`} />
                <span className={off ? "line-through decoration-neutral-300" : "font-medium"}>{r.label}</span>
                <span className="font-mono text-neutral-400">({r.field})</span>
                {off && (
                  <span className="rounded bg-neutral-100 px-1 text-[9px] font-semibold uppercase tracking-wide text-neutral-500 ring-1 ring-neutral-200">
                    off
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <Link href={rulesHref} className="mt-1.5 inline-block font-medium text-indigo-600 hover:text-indigo-700">
          Edit rules →
        </Link>
      </div>
    )}

    {/* Delete guard feedback (e.g. an orphaning delete was refused). */}
    {deleteError && (
      <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
        {deleteError}{" "}
        <Link href={rulesHref} className="font-medium underline">Edit rules →</Link>
      </div>
    )}
    </div>
  );
}

// ── SlotSection ───────────────────────────────────────────────────────────────

function SlotSection({
  id,
  label,
  description,
  keyPrefix,
  knownKeys,
  tenantId,
  revalidatePath,
  allBlocks,
  ruleUsage,
  ruleFires,
  fireWindowDays,
  modeValue,
  onModeChange,
  onEdit,
  onCustomized,
  onPreview,
}: {
  id:             string;
  label:          string;
  description:    string;
  keyPrefix:      string;
  knownKeys:      readonly string[];
  tenantId:       string;
  revalidatePath: string;
  allBlocks:      AdaptiveBlockData[];
  ruleUsage:      Record<string, RuleUsageRef[]>;
  ruleFires:      Record<string, number> | null;
  fireWindowDays: number;
  modeValue?:     SlotModeFormValue;
  onModeChange?:  (patch: Partial<SlotModeFormValue>) => void;
  onEdit:         (block: AdaptiveBlockData) => void;
  onCustomized:   (block: AdaptiveBlockData) => void;
  onPreview:      (payload: PreviewTarget) => void;
}) {
  const rulesHref = `/admin/tenants/${tenantId}/rules`;
  const resolved: ResolvedBlock[] = resolveSlotBlocks(knownKeys, keyPrefix, tenantId, allBlocks);

  const customizedCount = resolved.filter((r) => r.status === "customized" || r.status === "own").length;

  // Rules referencing each block: match the block key AND any adaptive sub-variant
  // keys, deduped by rule.
  const rulesFor = (r: ResolvedBlock): RuleUsageRef[] => {
    const keys = new Set<string>([r.blockKey]);
    for (const b of [r.tenantBlock, r.platformBlock]) {
      for (const v of b?.adaptiveVariants ?? []) if (v?.variantKey) keys.add(v.variantKey);
    }
    const seen = new Set<string>();
    const out: RuleUsageRef[] = [];
    for (const k of keys) {
      for (const ref of ruleUsage[k] ?? []) {
        if (!seen.has(ref.ruleId)) { seen.add(ref.ruleId); out.push(ref); }
      }
    }
    return out;
  };
  // Everything a row shows, worked out once per block.
  const rows = resolved.map((r) => {
    const block = r.tenantBlock ?? r.platformBlock;
    const group = blockGroup(id, r.blockKey);
    const rules = rulesFor(r);
    const variantKeys = (block?.adaptiveVariants ?? []).map((v) => v?.variantKey ?? "");
    const reach = ruleFires && r.status !== "missing"
      ? blockReach(group, rules, variantKeys, ruleUsage, ruleFires)
      : null;
    return { r, group, rules, reach, name: blockDisplayName(id, r.blockKey, block?.label) };
  });
  // Only rules that are on count as using a block (a switched-off rule never picks it).
  const usedInRulesCount = rows.filter((x) => x.rules.some((r) => r.enabled !== false)).length;
  const quietCount       = rows.filter((x) => x.reach?.quiet).length;

  // ── Within-tab search + status filter (no pagination) ───────────────────────
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | BlockStatus>("all");
  const [onlyUsedInRules, setOnlyUsedInRules] = useState(false);
  const [onlyQuiet, setOnlyQuiet] = useState(false);
  const [folded, setFolded] = useState<Record<BlockGroup, boolean>>({ page: false, rules: false });
  const query = search.trim().toLowerCase();
  const filtered = rows.filter((x) => {
    if (statusFilter !== "all" && x.r.status !== statusFilter) return false;
    if (query && !x.r.blockKey.toLowerCase().includes(query) && !(x.name ?? "").toLowerCase().includes(query)) return false;
    if (onlyUsedInRules && !x.rules.some((r) => r.enabled !== false)) return false;
    if (onlyQuiet && !x.reach?.quiet) return false;
    return true;
  });

  // Page sections by page name; the rule-picked blocks keep their order
  // (the platform's known keys first, then the tenant's own).
  const pageRows  = filtered.filter((x) => x.group === "page")
    .sort((a, b) => (a.name ?? a.r.blockKey).localeCompare(b.name ?? b.r.blockKey, "nl"));
  const ruleRows  = filtered.filter((x) => x.group === "rules");
  const hasPageGroup = rows.some((x) => x.group === "page");
  const groups: Array<{ group: BlockGroup; title: string; hint: string; items: typeof filtered }> = hasPageGroup
    ? [
        { group: "page",  title: "Page sections",   hint: "Belong to one page and stay on it. Their variants follow the audience a rule picks.", items: pageRows },
        { group: "rules", title: "Picked by rules", hint: "A rule picks one of these for the visitor.", items: ruleRows },
      ]
    : [{ group: "rules", title: "", hint: "", items: ruleRows }];

  const renderRow = (x: (typeof filtered)[number]) => (
    <BlockRow
      key={x.r.blockKey}
      resolved={x.r}
      tenantId={tenantId}
      revalidatePath={revalidatePath}
      rules={x.rules}
      rulesHref={rulesHref}
      displayName={x.name}
      reach={x.reach}
      windowDays={fireWindowDays}
      onEdit={onEdit}
      onCustomized={onCustomized}
      onPreview={onPreview}
    />
  );

  const slotColors: Record<string, string> = {
    hero:         "bg-brand-50 text-brand-700 ring-brand-200",
    proof:        "bg-teal-50 text-teal-700 ring-teal-200",
    cta:          "bg-amber-50 text-amber-700 ring-amber-200",
    feature:      "bg-purple-50 text-purple-700 ring-purple-200",
    conversion:   "bg-green-50 text-green-700 ring-green-200",
    notification: "bg-red-50 text-red-700 ring-red-200",
  };

  return (
    <section className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-neutral-900">{label}</h2>
            {customizedCount > 0 && (
              <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${slotColors[id] ?? "bg-neutral-100 text-neutral-600 ring-neutral-200"}`}>
                {customizedCount} customized
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-neutral-400 max-w-5xl">{description}</p>
        </div>
        {modeValue && onModeChange && (
          <SlotModeControl value={modeValue} knownKeys={knownKeys} onChange={onModeChange} />
        )}
      </div>

      {/* Search + status filter (scoped to this slot). */}
      <div data-tour="blocks-filter" className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name or key…"
          aria-label={`Search ${label} block keys`}
          className="min-w-0 flex-1 rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm text-neutral-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "all" | BlockStatus)}
          aria-label={`Filter ${label} by status`}
          className="rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-sm text-neutral-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
        >
          <option value="all">All</option>
          <option value="customized">Customized</option>
          {resolved.some((r) => r.status === "own") && <option value="own">Own</option>}
          <option value="platform">Platform default</option>
          <option value="missing">Not configured</option>
        </select>
        <label
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
            onlyUsedInRules ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-neutral-200 bg-white text-neutral-600"
          } ${usedInRulesCount === 0 ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
          title="Show only blocks referenced by a rule"
        >
          <input
            type="checkbox"
            checked={onlyUsedInRules}
            disabled={usedInRulesCount === 0}
            onChange={(e) => setOnlyUsedInRules(e.target.checked)}
            className="rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
          />
          Used in rules ({usedInRulesCount})
        </label>
        {ruleFires && (
          <label
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
              onlyQuiet ? "border-amber-300 bg-amber-50 text-amber-700" : "border-neutral-200 bg-white text-neutral-600"
            } ${quietCount === 0 && !onlyQuiet ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
            title={`Show only blocks nothing picked in the last ${fireWindowDays} days, and page sections none of whose variants was picked`}
          >
            <input
              type="checkbox"
              checked={onlyQuiet}
              disabled={quietCount === 0 && !onlyQuiet}
              onChange={(e) => setOnlyQuiet(e.target.checked)}
              className="rounded border-neutral-300 text-amber-600 focus:ring-amber-500"
            />
            Not picked in {fireWindowDays} days ({quietCount})
          </label>
        )}
      </div>

      <div data-tour="blocks-list" className="space-y-5">
        {groups.map((g) => g.title ? (
          <div key={g.group} className="space-y-2">
            <button
              type="button"
              onClick={() => setFolded((f) => ({ ...f, [g.group]: !f[g.group] }))}
              aria-expanded={!folded[g.group]}
              aria-controls={`blocks-group-${id}-${g.group}`}
              className="flex w-full items-baseline gap-2 text-left"
            >
              <span aria-hidden="true" className="w-3 text-[10px] text-neutral-400">{folded[g.group] ? "▸" : "▾"}</span>
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-600">{g.title}</span>
              <span className="text-xs text-neutral-400">{g.items.length}</span>
              <span className="hidden truncate text-[11px] text-neutral-400 md:inline">{g.hint}</span>
            </button>
            {!folded[g.group] && (
              <div id={`blocks-group-${id}-${g.group}`} className="space-y-2">
                {g.items.map(renderRow)}
                {g.items.length === 0 && filtered.length > 0 && (
                  <p className="px-3 py-2 text-[11px] text-neutral-400">None in this group match.</p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div key={g.group} className="space-y-2">{g.items.map(renderRow)}</div>
        ))}
        {filtered.length === 0 && (
          <p className="rounded-md border border-dashed border-neutral-200 px-3 py-6 text-center text-xs text-neutral-400">
            No blocks match the current search or filter.
          </p>
        )}
      </div>
    </section>
  );
}

// ── TenantBlocksClient ────────────────────────────────────────────────────────

interface SlotSpec {
  id:          string;
  label:       string;
  description: string;
  keyPrefix:   string;
  knownKeys:   readonly string[];
}

interface TenantBlocksClientProps {
  tenantId:   string;
  slots:      readonly SlotSpec[];
  allBlocks:  AdaptiveBlockData[];
  ruleUsage:  Record<string, RuleUsageRef[]>;
  /** Rule id → fires in the last `fireWindowDays` days; null when there are no counters. */
  ruleFires?: Record<string, number> | null;
  fireWindowDays?: number;
  /** Open on this view (from `?view=matrix`), over the remembered one. */
  initialView?: "matrix";
  /** In Pages × audiences, open this audience's rules (from `?audience=`). */
  initialAudience?: string;
  initialSlotModes: TenantAdaptiveSlotSettings | null;
  blockTokenSets?: readonly BlockTokenSet[];
  effectSets?: readonly EffectSet[];
  customAttributes?: readonly CustomAttributeDeclaration[];
  copyVariables?: readonly CopyVariable[];
}

export function TenantBlocksClient({ tenantId, slots, allBlocks, ruleUsage, ruleFires = null, fireWindowDays = 30, initialView, initialAudience, initialSlotModes, blockTokenSets = [], effectSets = [], customAttributes = [], copyVariables }: TenantBlocksClientProps) {
  const router          = useRouter();
  const revalidatePath  = `/admin/tenants/${tenantId}/personalization/blocks`;
  const [editing, setEditing] = useState<AdaptiveBlockData | null>(null);
  // Set when the editor is opened for one audience variant (from Pages × audiences).
  const [editingVariant, setEditingVariant] = useState<{ key: string; label: string } | undefined>(undefined);
  const openEditor = useCallback((block: AdaptiveBlockData, variant?: { key: string; label: string }) => {
    setEditingVariant(variant);
    setEditing(block);
  }, []);
  const [previewing, setPreviewing] = useState<PreviewTarget | null>(null);

  // Per-slot selection mode (AI-assisted / rules-only / static), edited inline
  // in each slot section and saved together via the bar below.
  const savedModes = useMemo(() => buildSlotModes(initialSlotModes), [initialSlotModes]);
  const [slotModes, setSlotModes] = useState<SaveSlotModesInput>(savedModes);
  const [modeStatus, setModeStatus] = useState<"idle" | "success" | "error">("idle");
  const [modeError,  setModeError]  = useState("");
  const [savingModes, startSaveModes] = useTransition();
  const modesDirty = useMemo(
    () => JSON.stringify(slotModes) !== JSON.stringify(savedModes),
    [slotModes, savedModes],
  );

  const patchMode = useCallback((slotId: ModeSlotId, patch: Partial<SlotModeFormValue>) => {
    setModeStatus("idle");
    setSlotModes((prev) => ({ ...prev, [slotId]: { ...prev[slotId], ...patch } }));
  }, []);

  const saveModes = useCallback(() => {
    setModeStatus("idle");
    startSaveModes(async () => {
      const res = await saveSlotModesAction(tenantId, slotModes);
      if (res.ok) { setModeStatus("success"); router.refresh(); }
      else { setModeStatus("error"); setModeError(res.error ?? "Unknown error"); }
    });
  }, [tenantId, slotModes, router]);

  const handleSaved = useCallback(() => {
    setEditing(null);
    router.refresh();
  }, [router]);

  // ── Tabs: one per slot, only the active slot's blocks render ────────────────
  const STORAGE_KEY = `mc-blocks-tab-${tenantId}`;
  const [activeSlot, setActiveSlot] = useState<string>(slots[0]?.id ?? "");
  // Restore the last-viewed tab on mount (kept out of the initial render to avoid
  // a hydration mismatch), so an edit + refresh does not jump back to the first tab.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && slots.some((s) => s.id === saved)) setActiveSlot(saved);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selectSlot = useCallback((id: string) => {
    setActiveSlot(id);
    try { window.localStorage.setItem(STORAGE_KEY, id); } catch { /* ignore */ }
  }, [STORAGE_KEY]);

  // ── View: the slot tabs, or the grid of pages against audiences ─────────────
  const VIEW_KEY = `mc-blocks-view-${tenantId}`;
  const [view, setView] = useState<"slots" | "matrix">(initialView ?? "slots");
  useEffect(() => {
    if (initialView) return; // the link says which view
    try {
      if (window.localStorage.getItem(VIEW_KEY) === "matrix") setView("matrix");
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selectView = useCallback((next: "slots" | "matrix") => {
    setView(next);
    try { window.localStorage.setItem(VIEW_KEY, next); } catch { /* ignore */ }
  }, [VIEW_KEY]);
  const slotOrder = useMemo(() => slots.map((s) => s.id), [slots]);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  function onTabKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>, idx: number) {
    let next = idx;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % slots.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + slots.length) % slots.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = slots.length - 1;
    else return;
    e.preventDefault();
    selectSlot(slots[next].id);
    tabRefs.current[next]?.focus();
  }

  // Per-slot totals + customized count for the tab badges.
  const slotCounts = useMemo(() => {
    const map: Record<string, { total: number; customized: number }> = {};
    for (const slot of slots) {
      const rows = resolveSlotBlocks(slot.knownKeys, slot.keyPrefix, tenantId, allBlocks);
      map[slot.id] = {
        total:      rows.length,
        customized: rows.filter((r) => r.status === "customized" || r.status === "own").length,
      };
    }
    return map;
  }, [slots, allBlocks, tenantId]);

  const activeSpec = slots.find((s) => s.id === activeSlot) ?? slots[0];

  return (
    <>
      {/* ── View switch ───────────────────────────────────────────────────── */}
      <div className="mb-4 flex">
        <div role="group" aria-label="View" className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 text-xs font-medium">
          {([["slots", "By slot"], ["matrix", "Pages × audiences"]] as const).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => selectView(value)}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                view === value ? "bg-white text-neutral-900 shadow-sm ring-1 ring-neutral-200" : "text-neutral-500 hover:text-neutral-800"
              }`}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      {view === "matrix" ? (
        <div className="mt-5">
          <PageAudienceMatrix
            tenantId={tenantId}
            slotOrder={slotOrder}
            allBlocks={allBlocks}
            ruleUsage={ruleUsage}
            ruleFires={ruleFires}
            windowDays={fireWindowDays}
            initialAudience={initialAudience}
            onEdit={(t) => openEditor(t.block, t.variant)}
          />
        </div>
      ) : (<>
      {/* ── Slot tabs ─────────────────────────────────────────────────────── */}
      <div role="tablist" aria-label="Block slots" data-tour="blocks-slots" className="flex flex-wrap gap-1 border-b border-neutral-200">
        {slots.map((slot, idx) => {
          const selected = slot.id === activeSpec?.id;
          const c = slotCounts[slot.id] ?? { total: 0, customized: 0 };
          return (
            <button
              key={slot.id}
              ref={(el) => { tabRefs.current[idx] = el; }}
              type="button"
              role="tab"
              id={`blocks-tab-${slot.id}`}
              aria-selected={selected}
              aria-controls={`blocks-panel-${slot.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectSlot(slot.id)}
              onKeyDown={(e) => onTabKeyDown(e, idx)}
              className={`-mb-px rounded-t-lg border-b-2 px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 ${
                selected
                  ? "border-brand-500 text-brand-700"
                  : "border-transparent text-neutral-500 hover:text-neutral-800"
              }`}
            >
              {slot.label} <span className="text-neutral-400">· {c.total}</span>
              {c.customized > 0 && (
                <span className="ml-1 text-[11px] font-normal text-neutral-400">({c.customized} customized)</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Active slot panel ─────────────────────────────────────────────── */}
      {activeSpec && (
        <div
          role="tabpanel"
          id={`blocks-panel-${activeSpec.id}`}
          aria-labelledby={`blocks-tab-${activeSpec.id}`}
          className="mt-5"
        >
          <SlotSection
            key={activeSpec.id}
            id={activeSpec.id}
            label={activeSpec.label}
            description={activeSpec.description}
            keyPrefix={activeSpec.keyPrefix}
            knownKeys={activeSpec.knownKeys}
            tenantId={tenantId}
            revalidatePath={revalidatePath}
            allBlocks={allBlocks}
            ruleUsage={ruleUsage}
            ruleFires={ruleFires}
            fireWindowDays={fireWindowDays}
            modeValue={(MODE_SLOT_IDS as readonly string[]).includes(activeSpec.id) ? slotModes[activeSpec.id as ModeSlotId] : undefined}
            onModeChange={(MODE_SLOT_IDS as readonly string[]).includes(activeSpec.id) ? (patch) => patchMode(activeSpec.id as ModeSlotId, patch) : undefined}
            onEdit={(block) => openEditor(block)}
            onCustomized={(block) => openEditor(block)}
            onPreview={setPreviewing}
          />
        </div>
      )}
      </>)}

      {/* Slot-mode save bar — appears once a mode changes */}
      {(modesDirty || modeStatus !== "idle") && (
        <div className="sticky bottom-4 z-20 mt-6 flex items-center justify-between gap-4 rounded-lg border border-neutral-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
          <div className="text-xs text-neutral-500">
            {modeStatus === "success" && !modesDirty
              ? <span className="font-medium text-green-600">Slot modes saved.</span>
              : modeStatus === "error"
                ? <span className="text-red-600">{modeError}</span>
                : "You changed how one or more slots select their variant."}
          </div>
          <button
            type="button"
            onClick={saveModes}
            disabled={savingModes || !modesDirty}
            className="shrink-0 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingModes ? "Saving…" : "Save slot modes"}
          </button>
        </div>
      )}

      {editing && (
        <EditBlockDrawer
          // A new block or variant starts a fresh form.
          key={`${editing.key}|${editingVariant?.key ?? ""}`}
          block={{ ...editing, tenantId }}
          tenantId={tenantId}
          revalidatePath={revalidatePath}
          blockTokenSets={blockTokenSets}
          effectSets={effectSets}
          customAttributes={customAttributes}
          copyVariables={copyVariables}
          variant={editingVariant}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}

      {previewing && (
        <BlockPreviewModal
          tenantId={tenantId}
          blockKey={previewing.blockKey}
          variant={previewing.variant}
          statusLabel={previewing.statusLabel}
          onClose={() => setPreviewing(null)}
        />
      )}
    </>
  );
}
