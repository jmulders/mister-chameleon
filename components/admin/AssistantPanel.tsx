"use client";

/**
 * The AI assistant panel in the tenant admin (docs/design/ai-assistent.md).
 *
 * A tab on the right edge opens a side panel with the conversation. Proposals
 * come back as cards with Uitvoeren / Annuleren, and after executing a
 * Terugdraaien button. The panel never changes anything itself: every card
 * button calls a server action that checks access and the live rules again.
 */

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { nextLauncherHidden } from "@/lib/admin/launcher-scroll";
import { useRouter } from "next/navigation";
import {
  cancelProposalAction,
  executeProposalAction,
  loadAssistantAction,
  undoProposalAction,
  type ProposalActionResult,
} from "@/app/admin/tenants/[tenantId]/assistant-actions";
import type { ChatBubble, ProposalView } from "@/ai/assistant/views";

type Item =
  | { type: "bubble"; bubble: ChatBubble }
  | { type: "proposal"; id: string };

/** Three sparkles: the common mark for an AI helper. Inline, so no icon library. */
function SparklesIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M10 3.5c.4 0 .7.3.8.7l.6 2.6a5 5 0 0 0 3.8 3.8l2.6.6a.8.8 0 0 1 0 1.6l-2.6.6a5 5 0 0 0-3.8 3.8l-.6 2.6a.8.8 0 0 1-1.6 0l-.6-2.6a5 5 0 0 0-3.8-3.8l-2.6-.6a.8.8 0 0 1 0-1.6l2.6-.6a5 5 0 0 0 3.8-3.8l.6-2.6c.1-.4.4-.7.8-.7Z" />
      <path d="M18.5 2c.2 0 .4.1.4.3l.3 1.2a2 2 0 0 0 1.4 1.4l1.2.3a.4.4 0 0 1 0 .8l-1.2.3a2 2 0 0 0-1.4 1.4l-.3 1.2a.4.4 0 0 1-.8 0l-.3-1.2a2 2 0 0 0-1.4-1.4l-1.2-.3a.4.4 0 0 1 0-.8l1.2-.3a2 2 0 0 0 1.4-1.4l.3-1.2c0-.2.2-.3.4-.3Z" />
      <path d="M18 15.5c.2 0 .3.1.4.3l.2.9a1.6 1.6 0 0 0 1.2 1.2l.9.2a.4.4 0 0 1 0 .8l-.9.2a1.6 1.6 0 0 0-1.2 1.2l-.2.9a.4.4 0 0 1-.8 0l-.2-.9a1.6 1.6 0 0 0-1.2-1.2l-.9-.2a.4.4 0 0 1 0-.8l.9-.2a1.6 1.6 0 0 0 1.2-1.2l.2-.9c.1-.2.2-.3.4-.3Z" />
    </svg>
  );
}

/** Remembered per browser: once opened, the launcher stops drawing attention. */
const SEEN_KEY = "mc-assistant-seen";
function readSeen(): boolean {
  try { return window.localStorage.getItem(SEEN_KEY) === "1"; } catch { return true; }
}
function writeSeen(): void {
  try { window.localStorage.setItem(SEEN_KEY, "1"); } catch { /* storage unavailable: fine */ }
}

const SUGGESTIONS = [
  "Leg mijn regels uit",
  "Wat ziet iemand die via LinkedIn komt?",
  "Klopt mijn inrichting?",
  "Welke regels gingen de afgelopen maand nooit af?",
];

const STATUS_LABEL: Record<ProposalView["status"], string> = {
  proposed:  "Voorstel",
  executed:  "Uitgevoerd",
  cancelled: "Geannuleerd",
  undone:    "Teruggedraaid",
  rejected:  "Niet uitgevoerd",
};

/**
 * On a phone the round launcher covers the end of rows and buttons, so it
 * steps aside while you scroll down and comes back when you scroll up
 * (owner, 12 Dec 2026: "telefoonweergave afmaken"). Larger screens keep it.
 */
function useHideOnScrollDown(): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const phone = window.matchMedia("(max-width: 639px)");
    let lastY = window.scrollY;
    let current = false;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        const next = nextLauncherHidden(lastY, y, current, phone.matches);
        if (Math.abs(y - lastY) > 8) lastY = y;
        if (next !== current) { current = next; setHidden(next); }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
  }, []);
  return hidden;
}

export function AssistantPanel({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const [open, setOpen]               = useState(false);
  const [loaded, setLoaded]           = useState(false);
  const [conversationId, setConvId]   = useState<string | null>(null);
  const [items, setItems]             = useState<Item[]>([]);
  const [proposals, setProposals]     = useState<Record<string, ProposalView>>({});
  const [input, setInput]             = useState("");
  const [busy, setBusy]               = useState(false);
  const [error, setError]             = useState<string | null>(null);
  const [pending, startTransition]    = useTransition();
  const [seen, setSeen]               = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const launcherHidden = useHideOnScrollDown();

  // Load the latest conversation the first time the panel opens.
  useEffect(() => {
    if (!open || loaded) return;
    let cancelled = false;
    loadAssistantAction(tenantId).then((state) => {
      if (cancelled) return;
      setLoaded(true);
      setConvId(state.conversationId);
      setItems(state.bubbles.map((b) => ({ type: "bubble", bubble: b }) as Item)
        .concat(state.proposals.map((p) => ({ type: "proposal", id: p.id }) as Item)));
      setProposals(Object.fromEntries(state.proposals.map((p) => [p.id, p])));
      if (!state.enabled) setError("De assistent staat niet aan voor deze tenant.");
    }).catch(() => { if (!cancelled) setError("Het gesprek kon niet worden geladen."); });
    return () => { cancelled = true; };
  }, [open, loaded, tenantId]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [items, busy]);

  // Read after mount: localStorage does not exist during the server render.
  useEffect(() => { setSeen(readSeen()); }, []);

  const openPanel = () => {
    setOpen(true);
    if (!seen) { writeSeen(); setSeen(true); }
  };

  const send = useCallback(async (preset?: string) => {
    const message = (preset ?? input).trim();
    if (!message || busy) return;
    setInput("");
    setError(null);
    setBusy(true);
    setItems((prev) => [...prev, { type: "bubble", bubble: { role: "user", text: message } }]);
    try {
      const res = await fetch("/api/admin/assistant", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ tenantId, conversationId, message }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: "Onverwacht antwoord van de server." }));
      if (data.conversationId) setConvId(data.conversationId);
      const newProposals: ProposalView[] = Array.isArray(data.proposals) ? data.proposals : [];
      setProposals((prev) => ({ ...prev, ...Object.fromEntries(newProposals.map((p) => [p.id, p])) }));
      setItems((prev) => [
        ...prev,
        ...(data.ok && data.reply ? [{ type: "bubble", bubble: { role: "assistant", text: data.reply } } as Item] : []),
        ...newProposals.map((p) => ({ type: "proposal", id: p.id }) as Item),
      ]);
      if (!data.ok) setError([data.error ?? "Er ging iets mis.", data.detail].filter(Boolean).join(" · "));
    } catch {
      setError("De assistent is even niet bereikbaar.");
    } finally {
      setBusy(false);
    }
  }, [input, busy, tenantId, conversationId]);

  const act = useCallback((fn: (t: string, id: string) => Promise<ProposalActionResult>, id: string) => {
    setError(null);
    startTransition(async () => {
      const res = await fn(tenantId, id);
      if (res.proposal) setProposals((prev) => ({ ...prev, [id]: res.proposal! }));
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }, [tenantId, router]);

  const newConversation = () => {
    setConvId(null);
    setItems([]);
    setProposals({});
    setError(null);
  };

  return (
    <>
      {!open && (
        // Above the rules editor's floating save bar (bottom-6 right-6). Smaller
        // on a phone, and out of the way while scrolling down.
        <button
          type="button"
          onClick={openPanel}
          data-hidden={launcherHidden ? "" : undefined}
          className={"group fixed bottom-20 right-4 z-40 flex h-12 items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 pl-3 pr-3 text-white shadow-lg shadow-brand-600/30 ring-1 ring-white/20 transition-all duration-200 hover:pr-5 hover:shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 sm:bottom-24 sm:right-6 sm:h-14 sm:pl-4 sm:pr-4"
            + (launcherHidden ? " pointer-events-none translate-y-28 opacity-0" : "")}
          aria-label="Open de AI-assistent"
          data-testid="assistant-launcher"
        >
          {!seen && (
            <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-amber-400 ring-2 ring-white" />
            </span>
          )}
          <SparklesIcon className="h-6 w-6 shrink-0" />
          <span className="ml-0 max-w-0 overflow-hidden whitespace-nowrap text-sm font-semibold opacity-0 transition-all duration-200 group-hover:ml-2 group-hover:max-w-[12rem] group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:max-w-[12rem] group-focus-visible:opacity-100">
            Vraag de assistent
          </span>
        </button>
      )}

      {open && (
        <aside
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-neutral-200 bg-white shadow-2xl"
          aria-label="AI-assistent"
        >
          <header className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white" aria-hidden="true">
                <SparklesIcon className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Assistent</h2>
                <p className="text-xs text-neutral-500">Leest mee en zet voorstellen klaar. Jij beslist.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={newConversation} className="whitespace-nowrap rounded-md px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100">
                Nieuw gesprek
              </button>
              <button type="button" onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-sm text-neutral-600 hover:bg-neutral-100" aria-label="Sluiten">
                ✕
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {items.length === 0 && !busy && (
              <div className="flex flex-col items-center px-2 pt-6 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600" aria-hidden="true">
                  <SparklesIcon className="h-6 w-6" />
                </span>
                <p className="mt-3 text-sm font-semibold text-neutral-900">Waar kan ik mee helpen?</p>
                <p className="mt-1 text-xs text-neutral-500">Ik lees je regels en zet wijzigingen klaar. Jij klikt op Uitvoeren.</p>
                <div className="mt-4 flex w-full flex-col gap-2">
                  {SUGGESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void send(q)}
                      className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-left text-sm text-neutral-700 transition-colors hover:border-brand-300 hover:bg-brand-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {items.map((item, i) =>
              item.type === "bubble" ? (
                <div key={i} className={item.bubble.role === "user" ? "flex justify-end" : "flex justify-start"}>
                  <div
                    className={
                      "max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm " +
                      (item.bubble.role === "user" ? "bg-brand-600 text-white" : "bg-neutral-100 text-neutral-900")
                    }
                  >
                    {item.bubble.text}
                  </div>
                </div>
              ) : proposals[item.id] ? (
                <ProposalCard
                  key={item.id}
                  proposal={proposals[item.id]!}
                  disabled={pending}
                  onExecute={() => act(executeProposalAction, item.id)}
                  onCancel={() => act(cancelProposalAction, item.id)}
                  onUndo={() => act(undoProposalAction, item.id)}
                />
              ) : null,
            )}

            {busy && <p className="text-xs text-neutral-500">De assistent denkt na…</p>}
            {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
            <div ref={endRef} />
          </div>

          <form
            className="border-t border-neutral-200 p-3"
            onSubmit={(e) => { e.preventDefault(); void send(); }}
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
              rows={3}
              maxLength={4000}
              placeholder="Stel een vraag over je regels…"
              aria-label="Vraag aan de assistent"
              className="w-full resize-none rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="submit"
                disabled={busy || input.trim() === ""}
                className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Versturen
              </button>
            </div>
          </form>
        </aside>
      )}
    </>
  );
}

function ProposalCard({
  proposal, disabled, onExecute, onCancel, onUndo,
}: {
  proposal:  ProposalView;
  disabled:  boolean;
  onExecute: () => void;
  onCancel:  () => void;
  onUndo:    () => void;
}) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm" data-testid="assistant-proposal">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-neutral-900">{proposal.summary}</p>
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-600">
          {STATUS_LABEL[proposal.status]}
        </span>
      </div>

      {proposal.savesSeed && proposal.status === "proposed" && (
        <p className="mt-2 text-xs text-amber-900">
          Deze tenant heeft nog geen opgeslagen regels. Uitvoeren slaat ook de standaardregels op die nu in de editor staan.
        </p>
      )}

      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-neutral-600">Voor en na</summary>
        <div className="mt-2 grid gap-2">
          {proposal.before !== null && (
            <div>
              <p className="font-medium text-neutral-700">Nu</p>
              <pre className="mt-1 max-h-48 overflow-auto rounded bg-white p-2 text-[11px]">{JSON.stringify(proposal.before, null, 2)}</pre>
            </div>
          )}
          <div>
            <p className="font-medium text-neutral-700">{proposal.before !== null ? "Na uitvoeren" : "Nieuwe regel"}</p>
            <pre className="mt-1 max-h-48 overflow-auto rounded bg-white p-2 text-[11px]">{JSON.stringify(proposal.after, null, 2)}</pre>
          </div>
        </div>
      </details>

      {proposal.error && <p className="mt-2 text-xs text-red-700">{proposal.error}</p>}

      {proposal.status === "proposed" && (
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={disabled} onClick={onExecute} className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50">
            Uitvoeren
          </button>
          <button type="button" disabled={disabled} onClick={onCancel} className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
            Annuleren
          </button>
        </div>
      )}
      {proposal.status === "executed" && (
        <div className="mt-3">
          <button type="button" disabled={disabled} onClick={onUndo} className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
            Terugdraaien
          </button>
        </div>
      )}
    </div>
  );
}
