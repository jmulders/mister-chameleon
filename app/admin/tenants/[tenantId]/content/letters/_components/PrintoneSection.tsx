"use client";

/**
 * Sending › Print.one: the tenant's own Print.one account (print.one, Dutch
 * print-and-mail), in four steps: connect, pick the campaign, a free test
 * letter, send. The panel around it (title, status) is SendingMethods.
 * Server side: lib/abm/letters/printone-sending.ts.
 */

import { useState, useTransition } from "react";
import {
  getPrintoneInfoAction, connectPrintoneAction, disconnectPrintoneAction, choosePrintoneCampaignAction, sendPrintoneLettersAction,
} from "../actions";
import type { PrintoneInfo } from "@/lib/abm/letters/printone-sending";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

/** One numbered step: done (a check), the current one, or still to come. */
export function Step({ n, title, state, children }: { n: number; title: string; state: "done" | "now" | "later"; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
        state === "done" ? "bg-emerald-100 text-emerald-700" : state === "now" ? "bg-indigo-600 text-white" : "bg-neutral-100 text-neutral-400"}`}>
        {state === "done" ? "✓" : n}
      </span>
      <div className="min-w-0 flex-1 space-y-2 pb-1">
        <p className={`text-sm font-medium ${state === "later" ? "text-neutral-400" : "text-neutral-900"}`}>{title}</p>
        {state !== "later" && children}
      </div>
    </li>
  );
}

export function PrintoneSection({
  tenantId, campaignId, sendable, privacyMissing, info, onInfo, onSent,
}: {
  tenantId:       string;
  campaignId:     string;
  /** Letters of this campaign that may go out now. */
  sendable:       number;
  privacyMissing: boolean;
  info:           PrintoneInfo;
  onInfo:         (i: PrintoneInfo) => void;
  onSent:         () => void;
}) {
  const [key, setKey]   = useState("");
  const [confirm, setConfirm] = useState(false);
  const [testing, setTesting] = useState(false);
  const [tested, setTested]   = useState(false);
  const [msg, setMsg]   = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const testUrl = `/api/admin/tenants/${encodeURIComponent(tenantId)}/letters/${encodeURIComponent(campaignId)}/printone-test`;
  const refresh = async () => onInfo(await getPrintoneInfoAction(tenantId));
  const campaignOk = !!info.campaignId && !info.problem;

  function connect() {
    start(async () => {
      const res = await connectPrintoneAction(tenantId, key);
      setMsg(res.ok ? null : { ok: false, text: res.error ?? "Could not connect." });
      if (res.ok) setKey("");
      await refresh();
    });
  }

  function choose(id: string) {
    start(async () => {
      const res = await choosePrintoneCampaignAction(tenantId, id);
      setMsg(res.ok ? null : { ok: false, text: res.error ?? "Could not save." });
      setTested(false);
      await refresh();
    });
  }

  async function test() {
    setTesting(true); setMsg(null);
    try {
      const res = await fetch(testUrl);
      if (!res.ok) {
        const why = await res.json().then((j: { detail?: string }) => j.detail).catch(() => null);
        setMsg({ ok: false, text: why ?? "The test did not work." });
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = "printone-test.pdf"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setTested(true);
      const warn = decodeURIComponent(res.headers.get("x-printone-warnings") ?? "");
      setMsg({ ok: true, text: `Downloaded: Print.one's own preview of your first letter. Check that the address sits in the window and nothing overlaps. Nothing was printed.${warn ? ` Print.one warns: ${warn}` : ""}` });
    } finally {
      setTesting(false);
    }
  }

  function send() {
    start(async () => {
      const res = await sendPrintoneLettersAction(tenantId, campaignId);
      setConfirm(false);
      const parts = [`${res.sent} sent to Print.one`];
      if (res.failed) parts.push(`${res.failed} failed`);
      if (res.overCap) parts.push(`${res.overCap} over the monthly limit`);
      if (res.remaining) parts.push(`${res.remaining} still to send (click again)`);
      setMsg({ ok: res.failed === 0 && res.errors.length === 0, text: `${parts.join(", ")}.${res.errors.length ? ` ${res.errors.slice(0, 3).join(" · ")}` : ""}` });
      onSent();
    });
  }

  return (
    <div className="space-y-4" data-testid="letters-printone">
      <ol className="space-y-4">
        <Step n={1} title={info.connected ? "Your Print.one account is connected" : "Connect your Print.one account"} state={info.connected ? "done" : "now"}>
          {info.connected ? (
            <button type="button" onClick={() => start(async () => { await disconnectPrintoneAction(tenantId); setMsg(null); await refresh(); })} className="text-xs text-neutral-500 hover:text-red-600">
              Disconnect
            </button>
          ) : (
            <>
              <p className="text-sm text-neutral-600">
                Make an account at <a href="https://print.one/nl/" target="_blank" rel="noreferrer" className="text-brand-700 underline">print.one</a>,
                copy an API key from your Print.one settings and paste it here. It is checked with Print.one and stored encrypted.
              </p>
              <div className="flex max-w-lg items-center gap-3">
                <input type="password" className={INPUT} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Print.one API key" autoComplete="off" aria-label="Print.one API key" />
                <button type="button" onClick={connect} disabled={pending || !key.trim()} className={BTN}>Connect</button>
              </div>
            </>
          )}
          {info.error && <p className="text-sm text-red-600">{info.error}</p>}
        </Step>

        <Step n={2} title="Pick the Print.one campaign" state={!info.connected ? "later" : campaignOk ? "done" : "now"}>
          {info.campaigns.length === 0 && !info.error ? (
            <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Your Print.one account has no campaign yet. Create one in the Print.one app with the product <strong>Letter A4</strong> for the Netherlands, then reload.
              <button type="button" onClick={() => start(refresh)} disabled={pending} className="ml-2 font-medium underline">Reload</button>
            </div>
          ) : (
            <div className="flex max-w-lg items-center gap-3">
              <select className={INPUT} value={info.campaignId ?? ""} onChange={(e) => e.target.value && choose(e.target.value)} disabled={pending} aria-label="Print.one campaign">
                <option value="">Choose a campaign…</option>
                {info.campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.nlProduct ? ` · ${c.nlProduct === "LETTER_A4" ? "Letter A4" : c.nlProduct}` : ""}{c.status ? ` · ${c.status}` : ""}</option>
                ))}
              </select>
              <button type="button" onClick={() => start(refresh)} disabled={pending} className="shrink-0 text-xs text-neutral-500 hover:text-neutral-900">Reload</button>
            </div>
          )}
          {info.problem && <p className="text-sm text-amber-700">{info.problem}</p>}
          {!campaignOk && info.campaigns.length > 0 && <p className="text-xs text-neutral-500">Use a campaign with the product Letter A4 for the Netherlands. The letter design is added to it for you.</p>}
        </Step>

        <Step n={3} title="Make a free test letter" state={!campaignOk ? "later" : tested ? "done" : "now"}>
          <p className="text-sm text-neutral-600">Print.one&apos;s own preview of your first letter, as a PDF. Free, nothing is printed.</p>
          <button type="button" onClick={test} disabled={testing || pending || sendable === 0} className={BTN2}>
            {testing ? "Making the test letter…" : "Test letter (PDF)"}
          </button>
        </Step>

        <Step n={4} title="Send the letters" state={!campaignOk ? "later" : "now"}>
          {sendable === 0 ? (
            <p className="text-sm text-neutral-500">No letters to send in this campaign.</p>
          ) : confirm ? (
            <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p>Print.one prints and posts <strong>{sendable}</strong> letter{sendable === 1 ? "" : "s"}. The costs go on your Print.one account. A letter can be cancelled until Print.one starts on it.</p>
              <div className="flex gap-3">
                <button type="button" onClick={send} disabled={pending} className={BTN}>{pending ? "Sending…" : "Yes, send"}</button>
                <button type="button" onClick={() => setConfirm(false)} className="text-sm text-neutral-600 hover:text-neutral-900">Not now</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => { setConfirm(true); setMsg(null); }} disabled={pending || privacyMissing} className={BTN}>
              Send {sendable} letter{sendable === 1 ? "" : "s"}…
            </button>
          )}
          {privacyMissing && <p className="text-sm text-amber-700">Fill in the privacy line under Letter text first.</p>}
        </Step>
      </ol>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}
