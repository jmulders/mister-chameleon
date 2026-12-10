"use client";

import { useState, useTransition } from "react";
import type { SendResult } from "@/lib/abm/letters/letter-sending";
import {
  getSendingInfoAction, saveStannpKeyAction, clearStannpKeyAction, generateStannpWebhookSecretAction,
  saveSendingSettingsAction, sendLettersAction, type SendingInfo,
} from "../actions";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const LABEL = "block text-xs font-medium text-neutral-600 mb-1";
const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

function euro(cents: number | null): string {
  return cents === null ? "?" : (cents / 100).toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function SendingTab({
  tenantId, campaignId, campaignName, initialInfo, sendable, onSent,
}: {
  tenantId:     string;
  campaignId:   string;
  campaignName: string;
  initialInfo:  SendingInfo;
  /** Letters in this campaign that may go out and were not sent yet. */
  sendable:     number;
  onSent:       () => void;
}) {
  const [info, setInfo]     = useState(initialInfo);
  const [key, setKey]       = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [cap, setCap]       = useState(initialInfo.monthlyCap);
  const [auto, setAuto]     = useState(initialInfo.autoEnabled && initialInfo.autoCampaignId === campaignId);
  const [minScore, setMinScore] = useState(initialInfo.autoMinScore);
  const [msg, setMsg]       = useState<string | null>(null);
  const [test, setTest]     = useState<SendResult | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, start]    = useTransition();

  const room = Math.max(0, info.monthlyCap - info.sentThisMonth);
  const willSend = Math.min(sendable, room);
  const autoElsewhere = info.autoEnabled && info.autoCampaignId && info.autoCampaignId !== campaignId;

  async function refresh() { setInfo(await getSendingInfoAction(tenantId)); }

  function saveKey() {
    start(async () => {
      const res = await saveStannpKeyAction(tenantId, key);
      setMsg(res.ok ? "Stannp connected." : res.error ?? "Failed.");
      if (res.ok) { setKey(""); await refresh(); }
    });
  }

  function disconnect() {
    start(async () => { await clearStannpKeyAction(tenantId); setMsg("Stannp disconnected."); await refresh(); });
  }

  function newSecret() {
    start(async () => { const r = await generateStannpWebhookSecretAction(tenantId); setSecret(r.secret); await refresh(); });
  }

  function saveSettings() {
    start(async () => {
      const res = await saveSendingSettingsAction(tenantId, {
        monthlyCap: cap, autoEnabled: auto, autoCampaignId: auto ? campaignId : (autoElsewhere ? info.autoCampaignId : null), autoMinScore: minScore,
      });
      setMsg(res.ok ? "Saved." : "Save failed.");
      await refresh();
    });
  }

  function sendTest() {
    start(async () => {
      setTest(null);
      setTest(await sendLettersAction(tenantId, campaignId, { test: true }));
    });
  }

  function sendReal() {
    setConfirming(false);
    start(async () => {
      let sent = 0, failed = 0;
      const errors: string[] = [];
      for (let round = 0; round < 40; round++) {
        setProgress(`Sending… ${sent} sent${failed ? `, ${failed} failed` : ""}`);
        const r = await sendLettersAction(tenantId, campaignId, { test: false });
        sent += r.sent; failed += r.failed; errors.push(...r.errors);
        if (r.remaining === 0 || r.sent + r.failed === 0) {
          setProgress(`${sent} letter${sent === 1 ? "" : "s"} sent${failed ? `, ${failed} failed` : ""}${r.overCap ? `, ${r.overCap} over the monthly cap` : ""}.${errors.length ? " " + errors.slice(0, 3).join(" · ") : ""}`);
          break;
        }
      }
      await refresh();
      onSent();
    });
  }

  if (!info.stannpConfigured) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-neutral-700">
          Send the letters from here through <strong>Stannp</strong>: they print, envelope and post them (EU).
          The costs go on your own Stannp balance. Without Stannp, download the print file on the Letters tab and use any print shop.
        </p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-600">
          <li>Make an account at stannp.com and top up the balance.</li>
          <li>Copy the API key from Settings › API (app-eu1.stannp.com/settings/api).</li>
          <li>Paste it here. It is checked with Stannp and stored encrypted.</li>
        </ol>
        <div className="flex max-w-lg items-end gap-3">
          <div className="flex-1"><label className={LABEL}>Stannp API key</label><input type="password" autoComplete="off" className={INPUT} value={key} onChange={(e) => setKey(e.target.value)} /></div>
          <button type="button" onClick={saveKey} disabled={pending || !key.trim()} className={BTN}>Connect</button>
        </div>
        {msg && <p className="text-xs text-neutral-600">{msg}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
          <span>Stannp: <strong className="text-emerald-700">connected</strong></span>
          <span>Balance: <strong>{info.balance ?? "?"}</strong></span>
          <span>This month: <strong>{info.sentThisMonth}</strong> of {info.monthlyCap} letters</span>
          <button type="button" onClick={disconnect} disabled={pending} className="text-xs text-red-500 hover:text-red-700">Disconnect</button>
        </div>
      </section>

      {/* ── Test first ───────────────────────────────────────────── */}
      <section className="space-y-3">
        <p className="text-sm font-semibold text-neutral-800">1. Send a test letter</p>
        <p className="text-xs text-neutral-500">Stannp's test mode: nothing is printed or posted and nothing is charged. You get Stannp's own rendering of the first letter, to check that the address sits in the envelope window, and the price per letter.</p>
        <button type="button" onClick={sendTest} disabled={pending || sendable === 0} className={BTN2}>Send test letter</button>
        {test && (
          test.tests.length > 0 ? (
            <p className="text-sm text-neutral-700">
              Test OK. Price per letter: <strong>{euro(test.tests[0].costCents)}</strong>.{" "}
              {test.tests[0].pdfUrl ? <a href={test.tests[0].pdfUrl} target="_blank" rel="noreferrer" className="text-brand-700 underline">Open Stannp&apos;s PDF</a> : "Stannp gave no PDF."}
            </p>
          ) : <p className="text-sm text-red-600">{test.errors.join(" · ") || "Nothing to test."}</p>
        )}
      </section>

      {/* ── Send for real ────────────────────────────────────────── */}
      <section className="space-y-3">
        <p className="text-sm font-semibold text-neutral-800">2. Send the letters</p>
        <p className="text-xs text-neutral-500">
          {sendable} letter{sendable === 1 ? "" : "s"} in &quot;{campaignName}&quot; can go out. The monthly cap leaves room for {room}.
          A letter already sent is never sent again.
        </p>
        {!confirming ? (
          <button type="button" onClick={() => setConfirming(true)} disabled={pending || willSend === 0} className={BTN}>Send {willSend} letter{willSend === 1 ? "" : "s"}…</button>
        ) : (
          <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p>
              Stannp will print and post <strong>{willSend}</strong> letter{willSend === 1 ? "" : "s"}
              {test?.tests[0]?.costCents != null && <> for about <strong>{euro(test.tests[0].costCents * willSend)}</strong> from your Stannp balance</>}.
              A letter can be cancelled only before Stannp starts printing.
            </p>
            <div className="flex gap-3">
              <button type="button" onClick={sendReal} className={BTN}>Yes, send</button>
              <button type="button" onClick={() => setConfirming(false)} className="text-sm text-neutral-600 hover:text-neutral-900">Not now</button>
            </div>
          </div>
        )}
        {progress && <p className="text-sm text-neutral-700">{progress}</p>}
      </section>

      {/* ── Settings ─────────────────────────────────────────────── */}
      <section className="space-y-3">
        <p className="text-sm font-semibold text-neutral-800">Settings</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label className={LABEL}>Monthly cap (real letters, all campaigns)</label><input type="number" min={0} className={INPUT} value={cap} onChange={(e) => setCap(Number(e.target.value) || 0)} /></div>
          <div><label className={LABEL}>Lead score needed for an automatic letter</label><input type="number" min={0} max={100} className={INPUT} value={minScore} onChange={(e) => setMinScore(Number(e.target.value) || 0)} /></div>
        </div>
        <label className="flex items-start gap-2 text-sm text-neutral-700">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-neutral-300" />
          <span>
            Send a letter from this campaign by itself when a named lead qualifies and reaches the score above.
            The lead is added during the day; the letter goes out with the nightly job, within the monthly cap.
            {autoElsewhere && <span className="block text-xs text-amber-700">Another campaign is the automatic one now. Ticking this moves it here.</span>}
          </span>
        </label>
        <button type="button" onClick={saveSettings} disabled={pending} className={BTN2}>Save settings</button>
        {msg && <p className="text-xs text-neutral-600">{msg}</p>}
      </section>

      {/* ── Webhook ──────────────────────────────────────────────── */}
      <section className="space-y-2">
        <p className="text-sm font-semibold text-neutral-800">Status updates (optional)</p>
        <p className="text-xs text-neutral-500">
          The nightly job asks Stannp how each letter is doing. For updates within minutes, add a webhook in Stannp (Settings › Webhooks, event mailpiece_status) with this URL and a secret from here.
        </p>
        <p className="break-all font-mono text-xs text-neutral-700">{info.webhookUrl}</p>
        <div className="flex items-center gap-3">
          <button type="button" onClick={newSecret} disabled={pending} className={BTN2}>{info.webhookConfigured ? "New secret" : "Make a secret"}</button>
          {info.webhookConfigured && !secret && <span className="text-xs text-neutral-500">A secret is set.</span>}
        </div>
        {secret && <p className="text-xs text-neutral-700">Copy it now, it is shown once: <span className="select-all break-all font-mono">{secret}</span></p>}
      </section>
    </div>
  );
}
