"use client";

/**
 * Runs one guided tour: dims the page, cuts out the current element and shows
 * a small card next to it with "2 / 5", Overslaan, Terug and Volgende.
 *
 * Steps whose element is missing or invisible are dropped when the tour
 * starts. Escape ends the tour, arrow keys move between steps, and focus stays
 * inside the card while it is open.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Tour, TourStep } from "@/lib/help/tours";
import { placePopover, shouldAlignTop, TOP_SAFE, type Box, type Placement } from "@/lib/help/tour-position";

const PAD = 6;

function findTarget(target: string): HTMLElement | null {
  // The first visible match: a page can render the same target in hidden panels.
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(target)}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function boxOf(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  return { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
}

export function TourRunner({ tour, onEnd, onMore }: {
  tour:   Tour;
  /** completed is true when the last step was reached with Klaar. */
  onEnd:  (completed: boolean) => void;
  onMore: (section: string) => void;
}) {
  // Fix the step list once, at start: the page should not change under the tour.
  const [steps] = useState<TourStep[]>(() => tour.steps.filter((s) => findTarget(s.target)));
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [place, setPlace] = useState<Placement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const step = steps[index];
  const last = index === steps.length - 1;

  useEffect(() => { if (steps.length === 0) onEnd(false); }, [steps.length, onEnd]);

  // Bring the element into view, then follow it on scroll and resize.
  useEffect(() => {
    if (!step) return;
    const el = findTarget(step.target);
    if (!el) return;
    el.scrollIntoView({ block: "center", inline: "nearest" });
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // rAF for smooth tracking; the timer also lands when the tab is in the
    // background, where rAF does not run.
    const measure = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      frame = requestAnimationFrame(() => setBox(boxOf(el)));
      timer = setTimeout(() => setBox(boxOf(el)), 60);
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step]);

  // Which step was already moved to the top, so we scroll at most once per step.
  const alignedStep = useRef(-1);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!box || !card) return;
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    if (alignedStep.current !== index && step && shouldAlignTop(box, size, viewport)) {
      alignedStep.current = index;
      const el = findTarget(step.target);
      if (el) {
        // The scroll listener re-measures, which places the card below.
        el.style.scrollMarginTop = `${TOP_SAFE + PAD}px`;
        el.scrollIntoView({ block: "start", inline: "nearest" });
      }
    }
    setPlace(placePopover(box, size, viewport));
  }, [box, index, step]);

  const placed = place !== null;
  useEffect(() => { primaryRef.current?.focus({ preventScroll: true }); }, [index, placed]);

  const next = useCallback(() => {
    if (last) onEnd(true); else setIndex((i) => i + 1);
  }, [last, onEnd]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onEnd(false); }
      else if (e.key === "ArrowRight") { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); back(); }
      else if (e.key === "Tab" && cardRef.current) {
        const items = [...cardRef.current.querySelectorAll<HTMLElement>("button")];
        if (items.length === 0) return;
        const first = items[0], end = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); end.focus(); }
        else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back, onEnd]);

  const titleId = useMemo(() => `tour-${tour.id}-title`, [tour.id]);

  if (!step || typeof document === "undefined") return null;

  return createPortal(
    <>
      {/* Click shield: the page waits while the tour is open. */}
      <div className="fixed inset-0 z-[70]" aria-hidden="true" onClick={(e) => e.stopPropagation()} />
      {box && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[70] rounded-lg ring-2 ring-brand-500 transition-all duration-200 motion-reduce:transition-none"
          style={{ top: box.top, left: box.left, width: box.width, height: box.height, boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.55)" }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fixed z-[71] w-[min(22rem,calc(100vw-24px))] rounded-xl bg-white p-5 shadow-2xl"
        style={place ? { top: place.top, left: place.left } : { top: 12, left: 12, visibility: "hidden" }}
      >
        <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-600">{tour.title}</p>
        <h2 id={titleId} className="mt-1 text-base font-semibold text-neutral-900">{step.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">{step.body}</p>
        <button
          type="button"
          onClick={() => onMore(step.section ?? tour.section)}
          className="mt-2 text-xs font-medium text-brand-700 hover:text-brand-900"
        >
          Meer uitleg →
        </button>
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto text-xs tabular-nums text-neutral-400" aria-live="polite">
            {index + 1} / {steps.length}
          </span>
          {!last && (
            <button type="button" onClick={() => onEnd(false)} className="rounded-md px-2 py-1.5 text-sm text-neutral-500 hover:text-neutral-800">
              Overslaan
            </button>
          )}
          {index > 0 && (
            <button type="button" onClick={back} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
              Terug
            </button>
          )}
          <button
            ref={primaryRef}
            type="button"
            onClick={next}
            className="rounded-md bg-brand-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            {last ? "Klaar" : "Volgende"}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
