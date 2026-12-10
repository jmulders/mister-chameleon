"use client";

/**
 * AdvertiserModeToggle
 *
 * Switches a tenant between a normal site and an ad account. When on, the
 * tenant's siteKey is what publishers embed, its adaptive slots serve ads, and
 * billing becomes metered impressions and clicks against the wallet. The nav
 * then shows the Ads workspace instead of personalization.
 *
 * Lives on Settings (super-admin only) because a non-advertiser tenant has no
 * Ads link in its nav, so the switch on the Ads page is only reachable by
 * typing the URL.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

interface AdvertiserModeToggleProps {
  tenantId: string;
  initialEnabled: boolean;
  /** Bound server action: `setAdvertiserRoleAction.bind(null, tenantId)` */
  setEnabledAction: (on: boolean) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export function AdvertiserModeToggle({ tenantId, initialEnabled, setEnabledAction }: AdvertiserModeToggleProps) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleToggle() {
    const next = !enabled;
    setError(null);
    startTransition(async () => {
      const result = await setEnabledAction(next);
      if (result.ok) {
        setEnabled(next);
        // The tenant nav changes with the role, so re-render the layout.
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-semibold text-neutral-900">Advertiser mode</p>
          <p className="text-xs text-neutral-500">
            {enabled
              ? "This tenant is an ad account: publishers embed its siteKey, its slots serve ads, and impressions and clicks are billed against the wallet."
              : "A normal site (default). Turn on to run this tenant as an ad account, with the Ads workspace instead of personalization."}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Enable advertiser mode"
          disabled={isPending}
          onClick={handleToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-2 disabled:cursor-wait disabled:opacity-60 ${
            enabled ? "bg-brand-600" : "bg-neutral-300"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
              enabled ? "translate-x-5" : "translate-x-0.5"
            }`}
          />
        </button>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
            enabled ? "bg-green-100 text-green-700" : "bg-neutral-100 text-neutral-600"
          }`}
        >
          {isPending ? "Saving…" : enabled ? "Ad account" : "Site"}
        </span>
        {enabled && !isPending && (
          <a href={`/admin/tenants/${tenantId}/ads`} className="text-xs font-medium text-brand-600 hover:underline">
            Open Ads
          </a>
        )}
      </div>

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
