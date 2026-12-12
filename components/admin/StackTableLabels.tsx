"use client";

/**
 * Column names for tables shown as cards on a phone (globals.css, mc-stack).
 *
 * Copies each column's header text onto the body cells as data-label, so the
 * card can show "STATUS  paid" instead of a bare value. Works for every table
 * with class mc-stack, including rows React adds later (sorting, paging,
 * filters): a MutationObserver relabels, batched per animation frame. Header
 * text inside .sr-only (e.g. "Actions") does not count as a visible name.
 * Mounted once in the admin layout; renders nothing.
 */

import { useEffect } from "react";
import { labelTable } from "@/lib/admin/stack-table";

export function StackTableLabels() {
  useEffect(() => {
    let frame = 0;
    const run = () => {
      frame = 0;
      document.querySelectorAll<HTMLTableElement>("table.mc-stack").forEach(labelTable);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(run); };
    run();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, []);
  return null;
}
