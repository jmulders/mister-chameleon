/**
 * A page that was open during a deploy still runs the old build. Its next
 * Server Action call names an action id the new build does not have, and
 * Next.js throws UnrecognizedActionError ("Server Action … was not found on
 * the server", HTTP 409). A lazily loaded script of the old build can be gone
 * too (ChunkLoadError). Vercel's Skew Protection prevents both, but not on the
 * Hobby plan, so the admin's error screen reloads the page once instead: the
 * reload fetches the new build and the next click works.
 *
 * Pure, so the error screen and the tests share it.
 */

/** sessionStorage key holding the time of the last automatic reload. */
export const STALE_RELOAD_KEY = "mc-stale-deploy-reload";

/** No second automatic reload within this window: a real fault must not loop. */
export const STALE_RELOAD_WINDOW_MS = 60_000;

/** True when the error means the page runs an older build than the server. */
export function isStaleDeploymentError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  const n = typeof name === "string" ? name : "";
  const m = typeof message === "string" ? message : "";
  return n === "UnrecognizedActionError"
    || n === "ChunkLoadError"
    || /Server Action "[^"]*" was not found on the server/.test(m)
    || /Failed to find Server Action/i.test(m)
    || /Loading chunk [\w-]+ failed/i.test(m);
}

/**
 * Whether to reload now, given when the last automatic reload happened
 * (null = never, or unknown). Reloads at most once per window.
 */
export function shouldAutoReload(lastReloadAt: number | null, now: number): boolean {
  if (lastReloadAt === null || !Number.isFinite(lastReloadAt)) return true;
  return now - lastReloadAt > STALE_RELOAD_WINDOW_MS || lastReloadAt > now;
}
