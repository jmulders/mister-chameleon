/**
 * lib/design-tokens/extract-from-url.ts
 *
 * Extract a grouped design-token set from a public website, through the
 * self-hosted headless Chrome when the demo importer's render settings allow
 * it (tokens then come from the JS-built page), else with a plain fetch.
 * Shared by the platform's token extractor and the tenant setup.
 */

export type ExtractFromUrlResult =
  | { ok: true; tokens: Record<string, unknown>; blockTokens: Record<string, string>; notes: string[]; pagesAnalyzed: number }
  | { ok: false; error: string };

export async function extractTokensFromUrl(url: string, maxPages = 5): Promise<ExtractFromUrlResult> {
  if (typeof url !== "string" || !url.trim()) return { ok: false, error: "Enter a URL." };
  const pages = Math.min(Math.max(Math.trunc(Number(maxPages)) || 1, 1), 8);

  let render;
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const { resolveRenderConfig } = await import("@/demo/site-render");
    const client = createClient(
      process.env["NEXT_PUBLIC_SUPABASE_URL"]!,
      process.env["SUPABASE_SERVICE_ROLE_KEY"]!,
      { auth: { persistSession: false } },
    );
    render = await resolveRenderConfig(client);
  } catch {
    render = undefined;
  }

  const { extractTokensFromSite } = await import("@/lib/design-tokens/url-token-extractor");
  const result = await extractTokensFromSite(url.trim(), pages, render);
  if (!result.ok) return { ok: false, error: result.error ?? "Could not extract tokens." };
  return {
    ok: true,
    tokens: result.tokens ?? {},
    blockTokens: result.blockTokens ?? {},
    notes: result.notes ?? [],
    pagesAnalyzed: result.pagesAnalyzed ?? 1,
  };
}
