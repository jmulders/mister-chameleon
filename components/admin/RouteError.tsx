"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  STALE_RELOAD_KEY, isStaleDeploymentError, shouldAutoReload,
} from "@/lib/stale-deployment";

/**
 * Error state for an admin or dashboard route. The sidebar stays, so the
 * operator can move on. The technical message is logged, never shown: it can
 * hold internals, and the reference is what support needs.
 *
 * A page left open during a deploy fails on its next button or form with an
 * unknown Server Action (lib/stale-deployment.ts). That is not a fault: the
 * page reloads once by itself to get the new version. Should the same error
 * come back within a minute, it shows a reload button instead of looping.
 */
export function RouteError({
  error,
  reset,
  homeHref,
}: {
  error:    Error & { digest?: string };
  reset:    () => void;
  homeHref: string;
}) {
  const stale = isStaleDeploymentError(error);
  const [reloading, setReloading] = useState(stale);

  useEffect(() => {
    console.error(error);
    if (!stale) return;
    let last: number | null = null;
    try { last = Number(window.sessionStorage.getItem(STALE_RELOAD_KEY)) || null; } catch { /* storage blocked */ }
    const now = Date.now();
    if (!shouldAutoReload(last, now)) { setReloading(false); return; }
    try { window.sessionStorage.setItem(STALE_RELOAD_KEY, String(now)); } catch { /* reload anyway */ }
    window.location.reload();
  }, [error, stale]);

  if (stale) {
    return (
      <div className="p-4 sm:p-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-8 shadow-sm" data-testid="stale-deployment">
          <h1 className="text-lg font-semibold text-neutral-900">
            {reloading ? "Loading the new version…" : "A new version is out"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-neutral-500">
            This page was opened before an update. Nothing was saved from your last click.
            {reloading ? " The page reloads by itself." : " Reload the page and try again."}
          </p>
          {!reloading && (
            <div className="mt-6">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
              >
                Reload the page
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8">
      <div className="rounded-xl border border-neutral-200 bg-white p-8 shadow-sm">
        <h1 className="text-lg font-semibold text-neutral-900">This page could not load</h1>
        <p className="mt-2 text-sm leading-relaxed text-neutral-500">
          Something went wrong on our side. Nothing was changed. Try again, and if it keeps
          happening, pass the reference below to support.
        </p>
        {error.digest && (
          <p className="mt-3 text-xs text-neutral-400">
            Reference <code className="font-mono text-neutral-600">{error.digest}</code>
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
          >
            Try again
          </button>
          <Link href={homeHref} className="text-sm font-medium text-neutral-600 transition-colors hover:text-neutral-900">
            Back to overview
          </Link>
        </div>
      </div>
    </div>
  );
}
