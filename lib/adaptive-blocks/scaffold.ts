/**
 * Hero blocks the sitemap puts down as placeholders (pure, for the tests).
 *
 * The sitemap creates a hero for every page that has none: the page title as
 * the heading, no audience variants. A sector starter brings the real heroes,
 * with their variants, but keeps every block that already exists. So when the
 * sitemap ran first, the starter kept the placeholders and the site showed
 * "Diensten" where Frissel says "Alles voor koeling en klimaat, onder één dak"
 * (second frissel-test rollout, 9 Dec 2026).
 *
 * The sitemap now records a fingerprint of each placeholder it creates. The
 * starter replaces a block whose content still matches that fingerprint: one
 * nobody edited. An edited hero no longer matches and is kept.
 */

import { createHash } from "node:crypto";

export interface FingerprintableBlock {
  readonly isActive:         boolean;
  readonly defaultVariant:   unknown;
  readonly adaptiveVariants: unknown;
}

/** JSON with the keys of every object sorted, so key order never changes the result. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** A fingerprint of what a block shows: active, the default variant and the audience variants. */
export function blockFingerprint(block: FingerprintableBlock): string {
  const content = stableJson({
    isActive:         block.isActive,
    defaultVariant:   block.defaultVariant ?? null,
    adaptiveVariants: block.adaptiveVariants ?? [],
  });
  return createHash("sha256").update(content).digest("hex").slice(0, 32);
}

/** True when the block is a sitemap placeholder nobody has edited since. */
export function isUntouchedScaffold(block: FingerprintableBlock, recorded: string | undefined): boolean {
  return Boolean(recorded) && blockFingerprint(block) === recorded;
}
