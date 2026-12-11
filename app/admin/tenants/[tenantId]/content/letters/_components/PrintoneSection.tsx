"use client";

/**
 * Sending › Through Print.one: connect the tenant's own Print.one account
 * (print.one, Dutch print-and-mail), pick the Print.one campaign, make a free
 * test letter with its PDF preview, and send the letters.
 * Server side: lib/abm/letters/printone-sending.ts.
 */

import { useEffect, useState, useTransition } from "react";
import {
  getPrintoneInfoAction, connectPrintoneAction, disconnectPrintoneAction, choosePrintoneCampaignAction, sendPrintoneLettersAction,
} from "../actions";
import type { PrintoneInfo } from "@/lib/abm/letters/printone-sending";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

export function PrintoneSection({
  tenantId, campaignId, sendable, privacyMissing, onSent,
}: {
  tenantId:       string;
  campaignId:     string;
  /** Letters of this campaign that may go out now. */
  sendable:       number;
  privacyMissing: boolean;
  onSent:         () => void;
}) {
  const [info, setInfo] = useState<PrintoneInfo | null>(null);
  const [key, setKey]   = useState("");
  const [confirm, setConfirm] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg]   = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const testUrl = `/api/admin/tenants/${encodeURIComponent(tenantId)}/letters/${encodeURIComponent(campaignId)}/printone-test`;

  useEffect(() => {
    let live = true;
    getPrintoneInfoAction(tenantId).then((i) => { if (live) setInfo(i); }).catch(() => undefined);
    return () => { live = false; };
  }, [tenantId]);

  const refresh = async () => setInfo(await getPrintoneInfoAction(tenantId));

  function connect() {
    start(async () => {
      const res = await connectPrintoneAction(tenantId, key);
      setMsg(res.ok ? { ok: true, text: "Connected. Pick the Print.one campaign below." } : { ok: false, text: res.error ?? "Could not connect." });
      if (res.ok) setKey("");
      await refresh();
    });
  }

  function choose(id: string) {
    start(async () => {
      const res = await choosePrintoneCampaignAction(tenantId, id);
      setMsg(res.ok ? { ok: true, text: "Saved. Make a test letter to check how it looks." } : { ok: false, text: res.error ?? "Could not save." });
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
      setMsg({ ok: true, text: "Test letter downloaded: Print.one's own preview. Check that the address sits in the window and nothing overlaps. Nothing was printed." });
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

  if (!info) return null;

  return (
    <section className="space-y-3 rounded-lg border border-neutral-200 p-4" data-testid="letters-printone">
      <div>
        <p className="text-sm font-semibold text-neutral-900">Through Print.one</p>
        <p className="mt-1 text-xs text-neutral-500">
          Print.one (print.one) prints and posts in the Netherlands, with your own account. The costs go on your Print.one account.
        </p>
      </div>

      {!info.connected ? (
        <>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-neutral-600">
            <li>Make an account at print.one.</li>
            <li>Create a campaign there with the product <strong>Letter A4</strong> for the Netherlands.</li>
            <li>Copy an API key from your Print.one settings and paste it here. It is checked with Print.one and stored encrypted.</li>
          </ol>
          <div className="flex max-w-lg items-end gap-3">
            <input className={INPUT} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Print.one API key" autoComplete="off" aria-label="Print.one API key" />
            <button type="button" onClick={connect} disabled={pending || !key.trim()} className={BTN}>Connect</button>
          </div>
        </>
      ) : (
        <>
          {info.error && <p className="text-xs text-red-600">{info.error}</p>}
          <div className="flex flex-wrap items-end gap-3">
            <label className="block min-w-0 text-xs font-medium text-neutral-600 sm:w-80">
              Print.one campaign
              <select className={`${INPUT} mt-1`} value={info.campaignId ?? ""} onChange={(e) => e.target.value && choose(e.target.value)} disabled={pending}>
                <option value="">Choose a campaign…</option>
                {info.campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.nlProduct ? ` (${c.nlProduct})` : ""}{c.status ? ` · ${c.status}` : ""}</option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => start(async () => { await disconnectPrintoneAction(tenantId); setMsg(null); await refresh(); })} className="pb-2 text-xs text-neutral-500 hover:text-neutral-900">Disconnect</button>
          </div>
          {info.problem && <p className="text-xs text-amber-700">{info.problem}</p>}

          {info.campaignId && !info.problem && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={test} disabled={testing || pending || sendable === 0} className={BTN2}>
                  {testing ? "Making the test letter…" : "Test letter (free, PDF)"}
                </button>
                {sendable === 0 ? (
                  <span className="text-xs text-neutral-500">No letters to send in this campaign.</span>
                ) : confirm ? (
                  <span className="inline-flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-neutral-700">Send {sendable} letter{sendable === 1 ? "" : "s"} through Print.one? This costs money on your Print.one account.</span>
                    <button type="button" onClick={send} disabled={pending} className={BTN}>{pending ? "Sending…" : "Send"}</button>
                    <button type="button" onClick={() => setConfirm(false)} className="text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>
                  </span>
                ) : (
                  <button type="button" onClick={() => { setConfirm(true); setMsg(null); }} disabled={pending || privacyMissing} className={BTN}>
                    Send {sendable} letter{sendable === 1 ? "" : "s"}
                  </button>
                )}
              </div>
              {privacyMissing && <p className="text-xs text-amber-700">The letters have no privacy line yet. Fill it in under Letter text before you send.</p>}
              <p className="text-xs text-neutral-500">Make a test letter first: it is Print.one&apos;s own preview of your first letter, free, and nothing is printed.</p>
            </div>
          )}
        </>
      )}
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
    </section>
  );
}
