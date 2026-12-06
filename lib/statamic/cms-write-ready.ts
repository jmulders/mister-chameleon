/**
 * Can a tenant's Statamic take pages right now?
 *
 * Asks the template's write route (POST /api/collections/{col}/entries) WITHOUT
 * a token. That route checks the token before it does anything, so nothing is
 * written, and the answer says what we need to know:
 *
 *   401 {"error":"Unauthorized"}             up, write token configured → "ready"
 *   503 {"error":"Write route not configured"} up, no write token        → "no-token"
 *   anything else (HTML 503, 5xx, timeout)    down or still deploying    → "down"
 *
 * The guided setup used to show step 2 Done right after a redeploy, and an
 * Initialize site started then hit Ploi's "503 Service unavailable" page for
 * every page (owner, 6 Dec 2026, frissel).
 *
 * Never throws.
 */

import "server-only";

export type CmsWriteState = "ready" | "no-token" | "down";

/** Reads a probe answer. Pure, for the tests. */
export function classifyWriteProbe(status: number, body: string): CmsWriteState {
  let error: unknown;
  try { error = (JSON.parse(body) as { error?: unknown }).error; } catch { error = undefined; }
  if (status === 401 && error === "Unauthorized") return "ready";
  if (status === 503 && typeof error === "string" && /not configured/i.test(error)) return "no-token";
  return "down";
}

export async function probeCmsWrite(baseUrl: string, timeoutMs = 4000): Promise<CmsWriteState> {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) return "down";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${base}/api/collections/pages/entries`, {
      method:  "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body:    "{}",
      cache:   "no-store",
      signal:  controller.signal,
    });
    return classifyWriteProbe(resp.status, await resp.text().catch(() => ""));
  } catch {
    return "down";
  } finally {
    clearTimeout(timer);
  }
}
