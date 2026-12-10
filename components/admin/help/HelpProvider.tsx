"use client";

/**
 * The "?" help panel of the tenant admin.
 *
 * HelpProvider sits in the tenant layout. A HelpButton (in the tab bar) or a
 * HelpLink (next to a page's own tabs) calls open(sectionId); the panel slides
 * in from the right with that section of the manual, so the page stays where
 * it was. Links inside the section open the linked section in the same panel,
 * "Hele handleiding" opens the full manual at that section.
 *
 * Pages with a guided tour (lib/help/tours.ts) get a "Rondleiding starten"
 * button at the top of the panel, and the "?" in the tab bar shows a dot
 * until that tour has been seen in this browser.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { HelpMarkdown } from "./HelpMarkdown";
import { TourRunner } from "./TourRunner";
import {
  TOURS_SEEN_KEY, markTourSeen, parseSeen, tourById, tourForSection,
  type SeenMap, type Tour,
} from "@/lib/help/tours";
import { hasUnseenTour, helpLinkView } from "@/lib/help/help-link";

interface HelpContextValue {
  open:      (sectionId: string) => void;
  close:     () => void;
  startTour: (tourId: string) => void;
}

const NOOP: HelpContextValue = { open: () => {}, close: () => {}, startTour: () => {} };

// Seen tours live in localStorage, read through useSyncExternalStore so the
// server render and hydration see "nothing loaded" (no dot) and the browser
// value appears right after.
//
// Each component that shows a dot reads the store itself (useHasNewTour), and
// the context only carries stable callbacks. The "?" in the tab bar sits in
// TenantSubNav, inside its own <Suspense>, which hydrates after the provider.
// When the seen tours travelled through the context, the provider switched to
// the browser value first and the link then hydrated with a dot the server
// never rendered: "Hydration failed" for every viewer with an unseen tour.
const SEEN_EVENT = "mc-tours-seen";

function readSeenRaw(): string | null {
  try { return window.localStorage.getItem(TOURS_SEEN_KEY); } catch { return null; }
}

function writeSeen(seen: SeenMap): void {
  try { window.localStorage.setItem(TOURS_SEEN_KEY, JSON.stringify(seen)); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(SEEN_EVENT));
}

function subscribeSeen(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(SEEN_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SEEN_EVENT, onChange);
  };
}

/** undefined on the server and during hydration. */
const serverSeen = (): string | null | undefined => undefined;

/** Seen tours; null on the server and while the calling component hydrates. */
function useSeenTours(): SeenMap | null {
  const raw = useSyncExternalStore<string | null | undefined>(subscribeSeen, readSeenRaw, serverSeen);
  return useMemo(() => (raw === undefined ? null : parseSeen(raw)), [raw]);
}

const HelpContext = createContext<HelpContextValue | null>(null);

/** open/close for the help panel; a no-op outside a HelpProvider. */
export function useHelp(): HelpContextValue {
  return useContext(HelpContext) ?? NOOP;
}

/**
 * True when this section has a tour the viewer has not seen yet. False
 * outside a HelpProvider, on the server and while the caller hydrates, so the
 * first client render matches the server.
 */
export function useHasNewTour(sectionId: string): boolean {
  const inProvider = useContext(HelpContext) !== null;
  const seen = useSeenTours();
  return inProvider && hasUnseenTour(seen, sectionId);
}

type Loaded =
  | { state: "loading" }
  | { state: "ok"; title: string; markdown: string }
  | { state: "error" };

export function HelpProvider({ tenantId, children }: { tenantId: string; children: ReactNode }) {
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const cache = useRef(new Map<string, { title: string; markdown: string }>());
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const seen = useSeenTours();
  const [tour, setTour] = useState<Tour | null>(null);

  const startTour = useCallback((id: string) => {
    const t = tourById(id);
    if (!t) return;
    setSectionId(null);
    opener.current = null;
    setTour(t);
  }, []);

  const endTour = useCallback((t: Tour) => {
    setTour(null);
    writeSeen(markTourSeen(parseSeen(readSeenRaw()), t));
  }, []);

  const open = useCallback((id: string) => {
    if (document.activeElement instanceof HTMLElement && !opener.current) opener.current = document.activeElement;
    setSectionId(id);
  }, []);
  const close = useCallback(() => {
    setSectionId(null);
    opener.current?.focus();
    opener.current = null;
  }, []);

  useEffect(() => {
    if (!sectionId) return;
    const hit = cache.current.get(sectionId);
    if (hit) { setLoaded({ state: "ok", ...hit }); return; }
    setLoaded({ state: "loading" });
    let cancelled = false;
    fetch(`/api/admin/help?id=${encodeURIComponent(sectionId)}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { title: string; markdown: string }) => {
        if (cancelled) return;
        cache.current.set(sectionId, { title: data.title, markdown: data.markdown });
        setLoaded({ state: "ok", title: data.title, markdown: data.markdown });
      })
      .catch(() => { if (!cancelled) setLoaded({ state: "error" }); });
    return () => { cancelled = true; };
  }, [sectionId]);

  // Focus the panel when it opens or switches section; Escape closes it.
  useEffect(() => {
    if (!sectionId) return;
    closeRef.current?.focus();
    bodyRef.current?.scrollTo({ top: 0 });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sectionId, close]);

  // Stable, so a change in seen tours never reaches the consumers through the
  // context (see useHasNewTour).
  const value = useMemo<HelpContextValue>(() => ({ open, close, startTour }), [open, close, startTour]);

  return (
    <HelpContext.Provider value={value}>
      {children}
      {tour && (
        <TourRunner
          key={tour.id}
          tour={tour}
          onEnd={() => endTour(tour)}
          onMore={(section) => { endTour(tour); setSectionId(section); }}
        />
      )}
      {sectionId && (
        <aside
          role="dialog"
          aria-modal="false"
          aria-labelledby="help-panel-title"
          className="fixed inset-y-0 right-0 z-[60] flex w-full max-w-md flex-col border-l border-neutral-200 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-neutral-100 px-5 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <HelpIcon className="size-5 shrink-0 text-brand-600" />
              <p id="help-panel-title" className="truncate text-sm font-semibold text-neutral-900">
                {loaded.state === "ok" ? loaded.title : "Uitleg"}
              </p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              aria-label="Uitleg sluiten"
              className="rounded-md p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-4" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 py-4">
            {(() => {
              const t = tourForSection(sectionId);
              if (!t) return null;
              return (
                <button
                  type="button"
                  onClick={() => startTour(t.id)}
                  className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-100"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" className="size-3.5" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
                  Rondleiding starten
                  {hasUnseenTour(seen, sectionId) && <><span className="size-2 rounded-full bg-red-500" aria-hidden="true" /><span className="sr-only">nieuw</span></>}
                </button>
              );
            })()}
            {loaded.state === "loading" && <p className="text-sm text-neutral-400">Uitleg laden…</p>}
            {loaded.state === "error" && (
              <p className="text-sm text-neutral-500">
                Deze uitleg kon niet worden geladen. Probeer het zo nog eens, of open de hele handleiding hieronder.
              </p>
            )}
            {loaded.state === "ok" && <HelpMarkdown content={loaded.markdown} onSection={setSectionId} />}
          </div>

          <div className="border-t border-neutral-100 px-5 py-3">
            <Link
              href={`/admin/tenants/${encodeURIComponent(tenantId)}/help#${sectionId}`}
              onClick={() => setSectionId(null)}
              className="text-sm font-medium text-brand-700 hover:text-brand-900"
            >
              Hele handleiding →
            </Link>
          </div>
        </aside>
      )}
    </HelpContext.Provider>
  );
}

export function HelpIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </svg>
  );
}

/** The round "?" that opens a section: next to a page's own tabs, or anywhere else. */
export function HelpLink({ section, label = "Uitleg bij dit onderdeel", className = "", tourDot = false, tourTarget }: {
  section:    string;
  label?:     string;
  className?: string;
  /** Show a dot when this section has a tour the viewer has not seen. */
  tourDot?:   boolean;
  /** data-tour value, so a tour can point at this button. */
  tourTarget?: string;
}) {
  const { open } = useHelp();
  const hasNewTour = useHasNewTour(section);
  const { dot, label: fullLabel } = helpLinkView({ label, tourDot, hasNewTour });
  return (
    <button
      type="button"
      onClick={() => open(section)}
      aria-label={fullLabel}
      title={fullLabel}
      data-help-section={section}
      data-tour={tourTarget}
      className={`relative inline-flex size-7 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-brand-50 hover:text-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 ${className}`}
    >
      <HelpIcon className="size-[18px]" />
      {dot && <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-red-500 ring-2 ring-white" aria-hidden="true" />}
    </button>
  );
}
