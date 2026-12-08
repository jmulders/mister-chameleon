/**
 * The page slugs a tenant's Statamic actually serves, for the guided setup's
 * step 4 check. Reads the public REST API (no token). A unique query parameter
 * keeps Statamic's API cache from answering with an old list. Never throws:
 * null means the CMS could not be read.
 */

import "server-only";

export async function listStatamicPageSlugs(baseUrl: string, timeoutMs = 3000): Promise<string[] | null> {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${base}/api/collections/pages/entries?limit=500&fields=slug&_=${Date.now()}`;
    const resp = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!resp.ok) return null;
    const body = await resp.json() as { data?: Array<{ slug?: unknown }> };
    if (!Array.isArray(body.data)) return null;
    return body.data.map((e) => (typeof e.slug === "string" ? e.slug : "")).filter(Boolean);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Slug → path of every page the tenant's Statamic serves, for links from the
 * admin to a page of the site ("view as" in Pages × audiences). Same read as
 * listStatamicPageSlugs; never throws, null when the CMS could not be read.
 */
export async function listStatamicPagePaths(baseUrl: string, timeoutMs = 3000): Promise<Record<string, string> | null> {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${base}/api/collections/pages/entries?limit=500&fields=slug,url&_=${Date.now()}`;
    const resp = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!resp.ok) return null;
    const body = await resp.json() as { data?: Array<{ slug?: unknown; url?: unknown }> };
    if (!Array.isArray(body.data)) return null;
    const out: Record<string, string> = {};
    for (const e of body.data) {
      if (typeof e.slug !== "string" || typeof e.url !== "string") continue;
      let path = e.url;
      try { path = new URL(e.url, "https://x.invalid").pathname; } catch { continue; }
      if (path.startsWith("/")) out[e.slug] = path;
    }
    return out;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
