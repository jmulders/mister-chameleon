/**
 * Write or remove one audience variant in a block's adaptiveVariants.
 *
 * A variant is filed under its variant key (the hero key a rule picks for an
 * audience). Editing replaces the content of the entry with that key and keeps
 * its place and label; a key that is not there yet is added at the end with
 * the given label. The other variants are left untouched.
 *
 * Pure: no I/O.
 */

import type { AdaptiveVariantContent, AdaptiveVariantEntry } from "@/cms/types";

export function withVariantContent(
  variants: readonly AdaptiveVariantEntry[],
  target:   { key: string; label: string },
  content:  AdaptiveVariantContent,
): AdaptiveVariantEntry[] {
  let found = false;
  const next = variants.map((v) => {
    if (v.variantKey !== target.key) return v;
    found = true;
    return { ...v, content };
  });
  if (!found) {
    const label = target.label.trim();
    next.push({ variantKey: target.key, ...(label ? { label } : {}), content });
  }
  return next;
}

export function withoutVariant(
  variants: readonly AdaptiveVariantEntry[],
  key:      string,
): AdaptiveVariantEntry[] {
  return variants.filter((v) => v.variantKey !== key);
}
