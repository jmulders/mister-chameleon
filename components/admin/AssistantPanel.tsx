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

const STATUS_LABEL: Record<ProposalView["status"], string> = {
  proposed:  "Voorstel",
  executed:  "Uitgevoerd",
  cancelled: "Geannuleerd",
  undone:    "Teruggedraaid",
  rejected:  "Niet uitgevoerd",
};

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
  const endRef = useRef<HTMLDivElement>(null);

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

  const send = useCallback(async () => {
    const message = input.trim();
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
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed right-0 top-1/2 z-40 -translate-y-1/2 rounded-l-lg bg-brand-600 px-2 py-3 text-xs font-semibold text-white shadow-lg [writing-mode:vertical-rl] hover:bg-brand-700"
          aria-label="Open de AI-assistent"
        >
          Assistent
        </button>
      )}

      {open && (
        <aside
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-neutral-200 bg-white shadow-2xl"
          aria-label="AI-assistent"
        >
          <header className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">Assistent</h2>
              <p className="text-xs text-neutral-500">Leest mee en zet voorstellen klaar. Jij beslist.</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={newConversation} className="rounded-md px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100">
                Nieuw gesprek
              </button>
              <button type="button" onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-sm text-neutral-600 hover:bg-neutral-100" aria-label="Sluiten">
                ✕
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {items.length === 0 && !busy && (
              <div className="rounded-lg bg-neutral-50 p-3 text-sm text-neutral-600">
                <p className="font-medium text-neutral-800">Waar kan ik mee helpen?</p>
                <ul className="mt-2 list-inside list-disc space-y-1 text-xs">
                  <li>Leg mijn regels uit</li>
                  <li>Wat ziet iemand die via LinkedIn komt?</li>
                  <li>Klopt mijn inrichting?</li>
                  <li>Maak een regel voor bezoekers uit Google Ads</li>
                </ul>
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
