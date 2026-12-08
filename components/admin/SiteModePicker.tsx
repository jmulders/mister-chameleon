"use client";

/**
 * SiteModePicker
 *
 * The tenant's way of working, at the top of Setup: the platform hosts the
 * site, the customer keeps their own site and only adds adaptive blocks, or
 * the platform's own CMS. The navigation and the Setup steps follow it, so a
 * customer with their own site no longer sees Pages, Layout or rollout steps.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { SITE_MODES, SITE_MODE_TEXT, type SiteMode } from "@/lib/site-mode";
import { saveSiteModeAction } from "@/app/admin/tenants/[tenantId]/setup/site-mode-actions";

interface Props {
  tenantId: string;
  mode:     SiteMode;
  /** False when the mode was derived, not chosen: the cards then say so. */
  chosen:   boolean;
}

export function SiteModePicker({ tenantId, mode, chosen }: Props) {
  const router = useRouter();
  const [current, setCurrent] = useState<SiteMode>(mode);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(next: SiteMode) {
    if (pending || (next === current && chosen)) return;
    const previous = current;
    setCurrent(next);
    setError(null);
    startTransition(async () => {
      const res = await saveSiteModeAction(tenantId, next);
      if (!res.ok) {
        setCurrent(previous);
        setError(res.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <section data-testid="site-mode-picker" className="mb-6 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-neutral-900">How does this customer use the platform?</h2>
      <p className="mt-0.5 text-xs text-neutral-500">
        The steps below and the menu follow this choice. You can change it later.
        {!chosen && " Nothing chosen yet: this is what the current setup implies."}
      </p>
      <div role="radiogroup" aria-label="Way of working" className="mt-3 grid gap-2 sm:grid-cols-3">
        {SITE_MODES.map((m) => {
          const active = m === current;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={pending}
              onClick={() => choose(m)}
              className={cn(
                "rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-wait",
                active
                  ? "border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500"
                  : "border-neutral-200 hover:border-indigo-300 hover:bg-neutral-50",
              )}
            >
              <span className={cn("block text-sm font-medium", active ? "text-indigo-800" : "text-neutral-800")}>
                {SITE_MODE_TEXT[m].title}
              </span>
              <span className="mt-0.5 block text-xs text-neutral-500">{SITE_MODE_TEXT[m].body}</span>
            </button>
          );
        })}
      </div>
      {pending && <p className="mt-2 text-xs text-neutral-500">Saving…</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    </section>
  );
}
