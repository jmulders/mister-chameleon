"use client";

/**
 * Button: refresh the platform's copy of this tenant's CMS content.
 *
 * For after a CMS deploy, which the platform is not told about. See
 * cache-actions.ts for what it clears and why some servers lag behind.
 */

import { useState, useTransition } from "react";
import { refreshTenantCmsCacheAction } from "../cache-actions";

export function RefreshCmsCacheButton({ tenantId }: { tenantId: string }) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function handleClick() {
    setMessage(null);
    startTransition(async () => {
      const res = await refreshTenantCmsCacheAction(tenantId);
      setMessage(res.ok
        ? { ok: true,  text: "Refreshed. Every server shows the new content within 5 minutes." }
        : { ok: false, text: `Refresh failed: ${res.error}` });
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        data-testid="refresh-cms-cache"
        title="Use after a CMS deploy: the platform keeps showing the previous content until its caches run out."
        className="inline-flex h-8 items-center rounded-md border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors disabled:cursor-wait disabled:opacity-60"
      >
        {isPending ? "Refreshing…" : "Refresh CMS cache"}
      </button>
      {message && (
        <p role="status" className={`text-xs ${message.ok ? "text-emerald-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
