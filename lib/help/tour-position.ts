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
