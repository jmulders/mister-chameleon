"use client";

/**
 * Content › Letters › one campaign › Sending: how the letters get printed and
 * posted. A card per way, each with its status; only the chosen way's panel
 * shows below it, all in one style:
 *   - Mister Chameleon print (only when the platform offers it, or there are orders)
 *   - your own print shop (the print-ready PDF on the Letters tab)
 *   - Print.one with your own account
 *   - Stannp with your own account
 * It opens on the way that is already set up.
 */

import { useEffect, useState } from "react";
import { getPrintServiceInfoAction, getPrintoneInfoAction, type PrintServiceInfo, type SendingInfo } from "../actions";
import type { PrintoneInfo } from "@/lib/abm/letters/printone-sending";
import { euros } from "@/lib/abm/letters/print-orders";
import { PrintOrderSection } from "./PrintOrderSection";
import { PrintoneSection } from "./PrintoneSection";
import { SendingTab } from "./SendingTab";

type Way = "mc" | "shop" | "printone" | "stannp";
type Status = { label: string; tone: "ok" | "warn" | "muted" };

const TONE: Record<Status["tone"], string> = {
  ok:    "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warn:  "bg-amber-50 text-amber-800 ring-amber-200",
  muted: "bg-neutral-100 text-neutral-500 ring-neutral-200",
};

function Badge({ s }: { s: Status }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TONE[s.tone]}`}>{s.label}</span>;
}

export function SendingMethods({
  tenantId, campaignId, campaignName, sendingInfo, sendable, privacyMissing, onChanged, goToLetters,
}: {
  tenantId:       string;
  campaignId:     string;
  campaignName:   string;
  sendingInfo:    SendingInfo;
  /** Letters of this campaign that may go out now. */
  sendable:       number;
  privacyMissing: boolean;
  /** Letters changed: reload the campaign. */
  onChanged:      () => void;
  goToLetters:    () => void;
}) {
  const [mc, setMc]     = useState<PrintServiceInfo | null>(null);
  const [p1, setP1]     = useState<PrintoneInfo | null>(null);
  const [way, setWay]   = useState<Way | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([
      getPrintServiceInfoAction(tenantId, campaignId).catch(() => null),
      getPrintoneInfoAction(tenantId).catch(() => null),
    ]).then(([a, b]) => { if (live) { setMc(a); setP1(b); } });
    return () => { live = false; };
  }, [tenantId, campaignId]);

  const mcShown = !!mc && (mc.enabled || mc.orders.length > 0);
  const p1Ready = !!p1?.connected && !!p1.campaignId && !p1.problem;

  // Open on what is already set up: Print.one, Stannp, Mister Chameleon, else your own print shop.
  useEffect(() => {
    if (way || !mc || !p1) return;
    setWay(p1Ready ? "printone" : sendingInfo.stannpConfigured ? "stannp" : mcShown ? "mc" : "shop");
  }, [way, mc, p1, p1Ready, mcShown, sendingInfo.stannpConfigured]);

  if (!mc || !p1 || !way) return <p className="text-sm text-neutral-400">Loading…</p>;

  const cards: { id: Way; title: string; text: string; status: Status }[] = [
    ...(mcShown ? [{
      id: "mc" as Way, title: "Mister Chameleon",
      text: mc.enabled ? `We print and post them for you, ${euros(mc.priceCents)} per letter from your credit.` : "We print and post them for you.",
      status: (mc.orders.some((o) => o.status === "ordered" || o.status === "printing")
        ? { label: "Order open", tone: "warn" } : { label: "Available", tone: "ok" }) as Status,
    }] : []),
    {
      id: "shop", title: "Your own print shop",
      text: "Download the print-ready PDF and mark the letters posted afterwards.",
      status: { label: "Always available", tone: "muted" },
    },
    {
      id: "printone", title: "Print.one",
      text: "Prints and posts in the Netherlands, with your own Print.one account.",
      status: p1Ready ? { label: "Connected", tone: "ok" } : p1.connected ? { label: "Pick a campaign", tone: "warn" } : { label: "Not connected", tone: "muted" },
    },
    {
      id: "stannp", title: "Stannp",
      text: "Prints and posts in the EU, with your own Stannp account.",
      status: sendingInfo.stannpConfigured ? { label: "Connected", tone: "ok" } : { label: "Not connected", tone: "muted" },
    },
  ];
  const current = cards.find((c) => c.id === way) ?? cards[0];

  return (
    <div className="space-y-4" data-testid="letters-sending-ways">
      <div>
        <p className="text-base font-semibold text-neutral-900">How should the letters be printed and posted?</p>
        <p className="mt-0.5 text-sm text-neutral-500">{sendable} letter{sendable === 1 ? "" : "s"} in &quot;{campaignName}&quot; can go out now. Pick a way: you can use a different one per campaign.</p>
      </div>

      <div role="radiogroup" aria-label="How to print and post" className={`grid gap-3 sm:grid-cols-2 ${cards.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        {cards.map((c) => {
          const on = c.id === way;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setWay(c.id)}
              className={`flex h-full flex-col gap-2 rounded-lg border p-3 text-left transition-colors ${on ? "border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500" : "border-neutral-200 bg-white hover:border-neutral-300"}`}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="text-sm font-semibold text-neutral-900">{c.title}</span>
                <Badge s={c.status} />
              </span>
              <span className="text-xs leading-relaxed text-neutral-600">{c.text}</span>
            </button>
          );
        })}
      </div>

      <section className="rounded-lg border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-3">
          <p className="text-base font-semibold text-neutral-900">{current.title}</p>
          <Badge s={current.status} />
        </div>

        {way === "mc" && (
          <PrintOrderSection tenantId={tenantId} campaignId={campaignId} privacyMissing={privacyMissing} info={mc} onInfo={setMc} onOrdered={onChanged} />
        )}

        {way === "shop" && (
          <div className="space-y-3 text-sm text-neutral-600">
            <p>Any print shop can print the letters. On the Letters tab you download:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>the <strong>print-ready PDF</strong>: one A4 page per letter, the address in the window of a C5 or DL window envelope (window on the left);</li>
              <li>or the <strong>print file</strong> (zip): the addresses, a QR code per letter and a readme.</li>
            </ul>
            <p>When the print shop has posted them, mark them as posted there, so the follow-ups count from that day.</p>
            <button type="button" onClick={goToLetters} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">Go to the Letters tab</button>
          </div>
        )}

        {way === "printone" && (
          <PrintoneSection tenantId={tenantId} campaignId={campaignId} sendable={sendable} privacyMissing={privacyMissing} info={p1} onInfo={setP1} onSent={onChanged} />
        )}

        {way === "stannp" && (
          <SendingTab tenantId={tenantId} campaignId={campaignId} campaignName={campaignName} initialInfo={sendingInfo} sendable={sendable} onSent={onChanged} />
        )}
      </section>
    </div>
  );
}
