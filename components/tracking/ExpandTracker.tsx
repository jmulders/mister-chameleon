"use client";

/**
 * ExpandTracker
 *
 * Counts what a reader opens. Wraps a list of collapsible items (<details>)
 * and sends a content_expand event the first time an item with keywords
 * (data-mc-keywords) is opened on this page view. The keywords then count
 * towards the visitor's interest profiles like a page's own keywords: opening
 * "Ouderschapsverlof" on a page about terms of employment says something that
 * merely visiting the page does not.
 *
 * The <details> elements stay server-rendered and work without JavaScript.
 * "toggle" does not bubble, so the listener is on the capture phase.
 * trackEvent() itself checks consent: nothing is sent without it.
 */

import { useEffect, useRef } from "react";
import { trackEvent } from "@/tracking/track-event";

/** The keywords of an opened item, or null when it should not be tracked. */
export function expandedKeywords(el: EventTarget | null): string[] | null {
  if (!(el instanceof HTMLDetailsElement) || !el.open) return null;
  const raw = el.dataset.mcKeywords;
  if (!raw) return null;
  const keywords = raw.split(",").map((k) => k.trim()).filter(Boolean);
  return keywords.length ? keywords : null;
}

export function ExpandTracker({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const seen = new WeakSet<Element>();
    const onToggle = (event: Event) => {
      const keywords = expandedKeywords(event.target);
      const el = event.target as HTMLDetailsElement;
      if (!keywords || seen.has(el)) return;
      seen.add(el);
      trackEvent("content_expand", {
        page_path:     window.location.pathname,
        element_id:    el.querySelector("summary")?.textContent?.trim().slice(0, 120) ?? "",
        page_keywords: keywords,
      });
    };
    root.addEventListener("toggle", onToggle, true);
    return () => root.removeEventListener("toggle", onToggle, true);
  }, []);

  return <div ref={ref}>{children}</div>;
}
