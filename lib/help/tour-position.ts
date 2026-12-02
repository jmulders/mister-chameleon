/**
 * Where the tour popover goes relative to the highlighted element: below it
 * when it fits, else above, else overlapping the element near its top (for
 * elements taller than the screen). Always kept inside the viewport.
 */

export interface Box { top: number; left: number; width: number; height: number }

export interface Placement { top: number; left: number; side: "below" | "above" | "inside" }

export function placePopover(
  target: Box,
  popover: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 12,
  margin = 12,
): Placement {
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const left = clamp(target.left, margin, viewport.width - popover.width - margin);
  const below = target.top + target.height + gap;
  if (below + popover.height <= viewport.height - margin) return { top: below, left, side: "below" };
  const above = target.top - gap - popover.height;
  if (above >= margin) return { top: above, left, side: "above" };
  const inside = clamp(target.top + gap, margin, viewport.height - popover.height - margin);
  return { top: inside, left: clamp(target.left + gap, margin, viewport.width - popover.width - margin), side: "inside" };
}

/** Room kept free at the top of the screen (the admin's sticky top bar). */
export const TOP_SAFE = 72;

/**
 * True when the card would have to cover the element where it is now, but
 * both fit stacked once the element is scrolled to the top of the screen.
 * Tall blocks (a checklist, a table) are centred on screen first, which
 * leaves no room above or below for the card.
 */
export function shouldAlignTop(
  target: Box,
  popover: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 12,
  margin = 12,
): boolean {
  if (placePopover(target, popover, viewport, gap, margin).side !== "inside") return false;
  return TOP_SAFE + target.height + gap + popover.height + margin <= viewport.height;
}
