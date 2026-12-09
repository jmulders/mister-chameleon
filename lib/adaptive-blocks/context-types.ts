/**
 * Which context block types (hero, feature, proof, …) a tenant needs switched
 * on for the adaptive blocks it gets.
 *
 * A tenant's `blocks.context` is a strict allow-list: a slot type that is not
 * in it never renders. The Frissel rebuild (frissel-test, 9 Dec 2026) placed
 * a features block from the starter and the sitemap, and nothing showed until
 * "feature" was switched on by hand in Settings. Whatever places a block now
 * switches its type on, within what the package allows.
 *
 * Pure, for the tests: `ensureContextTypes` (server) loads and saves.
 */

import { ADAPTIVE_SLOT_REGISTRY } from "@/decision/types";
import type { ContextBlockKey } from "@/tenant/types";

/** The context block type of an adaptive block key, by its prefix: feature_page_home → feature. */
export function contextTypeOfKey(key: string): ContextBlockKey | null {
  const slot = ADAPTIVE_SLOT_REGISTRY.find((s) => key.startsWith(s.keyPrefix));
  return slot ? (slot.id as ContextBlockKey) : null;
}

export interface ContextTypesPlan {
  /** The tenant's new allow-list (unchanged order, additions at the end). */
  readonly next: ContextBlockKey[];
  readonly added: ContextBlockKey[];
  /** Needed, but the package does not include it. */
  readonly notInPackage: ContextBlockKey[];
}

export function planContextTypes(
  needed: Iterable<ContextBlockKey | null | undefined>,
  have: readonly ContextBlockKey[],
  allowed: readonly ContextBlockKey[],
): ContextTypesPlan {
  const next = [...have];
  const added: ContextBlockKey[] = [];
  const notInPackage: ContextBlockKey[] = [];
  for (const type of new Set(needed)) {
    if (!type || next.includes(type)) continue;
    if (!allowed.includes(type)) { if (!notInPackage.includes(type)) notInPackage.push(type); continue; }
    next.push(type);
    added.push(type);
  }
  return { next, added, notInPackage };
}
