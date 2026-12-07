"use client";

/**
 * Design › Layout: the operator's choice of decoration. "Soft shapes" puts soft
 * rounded tiles in the site's own colours on the heroes, step numbers and feature
 * icons (app/brand/soft-shapes.css).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveDecorationAction, type DecorationChoice } from "../brand-layer-actions";

const OPTIONS: { value: DecorationChoice; label: string; hint: string }[] = [
  { value: "none",        label: "None",        hint: "Clean blocks, no shapes." },
  { value: "soft-shapes", label: "Soft shapes", hint: "Soft rounded tiles in the site's own colours on heroes, step numbers and feature icons." },
];

export function DecorationPicker({ tenantId, brandLayer }: { tenantId: string; brandLayer?: string }) {
  const router = useRouter();
  const fromPreset = Boolean(brandLayer && brandLayer !== "soft-shapes");
  const [choice, setChoice] = useState<DecorationChoice>(brandLayer === "soft-shapes" ? "soft-shapes" : "none");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const saved: DecorationChoice = brandLayer === "soft-shapes" ? "soft-shapes" : "none";

  if (fromPreset) {
    return (
      <p className="text-sm text-neutral-600">
        This look brings its own shapes. Apply another look to choose a decoration here.
      </p>
    );
  }

  function save() {
    setMessage(null);
    startSaving(async () => {
      const r = await saveDecorationAction(tenantId, choice);
      setMessage(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        {OPTIONS.map((o) => (
          <label
            key={o.value}
            className={`flex flex-1 cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${
              choice === o.value ? "border-indigo-400 bg-indigo-50" : "border-neutral-200 bg-white"
            }`}
          >
            <input
              type="radio"
              name="decoration"
              value={o.value}
              checked={choice === o.value}
              onChange={() => setChoice(o.value)}
              className="mt-0.5"
            />
            <span>
              <span className="block font-medium text-neutral-900">{o.label}</span>
              <span className="block text-xs text-neutral-500">{o.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving || choice === saved}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save decoration"}
        </button>
        {message && <span className={`text-xs ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</span>}
      </div>
    </div>
  );
}
