"use client";

/**
 * BlockTypeEffectsEditor
 *
 * Per-block-type default motion effects (design.blockTypeEffects), keyed by
 * context block type. This is the tier between a block's own instance ref and the
 * tenant-wide default: e.g. "every Hero reveals" without touching each block.
 *
 * Each type has its own declarative effect list (reusing the shared
 * EffectListEditor) and its own focused save (setBlockTypeEffectsAction), so this
 * saves independently of the big settings form. English admin UI.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BlockEffectConfig } from "@/design-system/effects/effect-ref";
import { EffectListEditor } from "@/components/admin/effects/EffectListEditor";
import { withPendingEffect } from "@/components/admin/effects/effect-list-ops";
import { effectDefinition } from "@/design-system/effects/effect-defs";
import { setBlockTypeEffectsAction } from "@/app/admin/tenants/[tenantId]/design/effect-set-actions";
import { getAllBlockDefinitions } from "@/page-config/registry";

const btnPrimary = "rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60";

interface TypeEntry { key: string; label: string }

// Adaptive-slot block types (context blocks populated by the rules/AI engine).
const ADAPTIVE_TYPES: readonly TypeEntry[] = [
  { key: "hero",         label: "Hero" },
  { key: "proof",        label: "Proof" },
  { key: "cta",          label: "CTA" },
  { key: "feature",      label: "Feature" },
  { key: "conversion",   label: "Conversion" },
  { key: "notification", label: "Notification" },
];

// Content block types, grouped by their registry category (keys match the
// block.blockType used at render, so a default here applies to every instance).
const CATEGORY_LABELS: Record<string, string> = {
  text: "Text", media: "Media", "social-proof": "Social proof",
  features: "Features", content: "Content", conversion: "Conversion",
};
const CATEGORY_ORDER = ["text", "media", "social-proof", "features", "content", "conversion"];

const CONTENT_GROUPS: readonly { category: string; label: string; types: TypeEntry[] }[] = (() => {
  const byCat = new Map<string, TypeEntry[]>();
  for (const d of getAllBlockDefinitions()) {
    const list = byCat.get(d.category) ?? [];
    list.push({ key: d.key, label: d.displayName });
    byCat.set(d.category, list);
  }
  return CATEGORY_ORDER
    .filter((c) => byCat.has(c))
    .map((c) => ({ category: c, label: CATEGORY_LABELS[c] ?? c, types: byCat.get(c)! }));
})();

type EffectMap = Partial<Record<string, readonly BlockEffectConfig[]>>;

function TypeRow({
  tenantId, blockType, label, initial, onSaved,
}: {
  tenantId:  string;
  blockType: string;
  label:     string;
  initial:   readonly BlockEffectConfig[];
  onSaved:   (msg: { kind: "ok" | "error"; text: string }) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [effects, setEffects] = useState<BlockEffectConfig[]>([...initial]);
  // An effect chosen in the dropdown but not added yet: Save adds it, so
  // "choose, then Save" stores what was chosen instead of reporting success.
  const [pendingId, setPendingId] = useState<string | null>(null);

  function save() {
    const { list, added } = withPendingEffect(effects, pendingId);
    if (added) setEffects(list);
    start(async () => {
      const r = await setBlockTypeEffectsAction(tenantId, blockType, list);
      if (r.ok) {
        onSaved({ kind: "ok", text: added ? `Added ${added} and saved default effects for ${label}.` : `Saved default effects for ${label}.` });
        router.refresh();
      } else onSaved({ kind: "error", text: r.error });
    });
  }

  return (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>{label}</span>
        <button type="button" className={btnPrimary} disabled={pending} onClick={save}>
          {pending ? "Saving..." : "Save"}
        </button>
      </div>
      <EffectListEditor value={effects} onChange={setEffects} onPendingChange={setPendingId} />
      {pendingId && (
        <div style={{ fontSize: 12, color: "#b45309", marginTop: 4 }}>
          {effectDefinition(pendingId)?.label ?? pendingId} is selected but not added yet. Save adds it.
        </div>
      )}
    </div>
  );
}

export function BlockTypeEffectsEditor({
  tenantId,
  initial,
}: {
  tenantId: string;
  initial:  EffectMap;
}) {
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // One type at a time (owner, 12 Dec 2026: the Motion tab was one long list of
  // ~40 types). Every row stays mounted, hidden when not chosen, so a draft in
  // one type survives picking another.
  const [selected, setSelected] = useState<string>(ADAPTIVE_TYPES[0]!.key);

  const groups: readonly { label: string; types: readonly TypeEntry[] }[] = [
    { label: "Adaptive blocks", types: ADAPTIVE_TYPES },
    ...CONTENT_GROUPS.map((g) => ({ label: g.label, types: g.types })),
  ];
  const all = groups.flatMap((g) => g.types);
  const count = (key: string) => (initial[key] ?? []).length;
  const withEffects = all.filter((t) => count(t.key) > 0);

  return (
    <div className="flex flex-col gap-3">
      {/* The explanation sits above this editor on the Motion tab (it was said twice). */}
      {status && (
        <div className={`text-xs ${status.kind === "ok" ? "text-green-700" : "text-red-700"}`}>{status.text}</div>
      )}

      <p className="text-xs text-neutral-500">
        {withEffects.length === 0
          ? "No block type has an effect of its own yet."
          : <>With an effect of their own: {withEffects.map((t, i) => (
              <span key={t.key}>{i > 0 && ", "}
                <button type="button" className="font-medium text-indigo-600 hover:underline" onClick={() => setSelected(t.key)}>{t.label}</button>
              </span>
            ))}.</>}
      </p>

      {/* Phone: pick the type from a list. */}
      <label className="md:hidden">
        <span className="mb-1 block text-xs font-medium text-neutral-600">Block type</span>
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-sm"
        >
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.types.map((t) => <option key={t.key} value={t.key}>{t.label}{count(t.key) ? ` (${count(t.key)})` : ""}</option>)}
            </optgroup>
          ))}
        </select>
      </label>

      <div className="md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:gap-4">
        {/* From a tablet up: the types as a list beside the editor. */}
        <nav aria-label="Block types" className="hidden max-h-[32rem] overflow-y-auto rounded-lg border border-neutral-200 p-1.5 md:block">
          {groups.map((g) => (
            <div key={g.label} className="mb-1.5 last:mb-0">
              <div className="px-2 pb-0.5 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">{g.label}</div>
              {g.types.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSelected(t.key)}
                  aria-current={selected === t.key ? "true" : undefined}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[13px] ${
                    selected === t.key ? "bg-indigo-50 font-semibold text-indigo-700" : "text-neutral-700 hover:bg-neutral-50"
                  }`}
                >
                  <span className="truncate">{t.label}</span>
                  {count(t.key) > 0 && (
                    <span className="ml-2 shrink-0 rounded-full bg-indigo-100 px-1.5 text-[10px] font-semibold text-indigo-700">{count(t.key)}</span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="mt-3 md:mt-0">
          {all.map((t) => (
            <div key={t.key} hidden={t.key !== selected}>
              <TypeRow
                tenantId={tenantId}
                blockType={t.key}
                label={t.label}
                initial={initial[t.key] ?? []}
                onSaved={setStatus}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
