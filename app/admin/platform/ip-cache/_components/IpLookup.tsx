"use client";

/**
 * "Look up an IP address": the server hashes the typed address the same way a
 * visitor's is and shows the stored company, if any. The address stays in
 * this form field only; it is not stored, logged or put in the URL.
 */

import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import { useId, useState, useTransition } from "react";
import { lookupIpCacheAction, type IpCacheEntry, type IpLookupResult } from "../actions";

const FRESH_CLS: Record<string, string> = {
  fresh:   "bg-green-100 text-green-700",
  stale:   "bg-amber-100 text-amber-700",
  expired: "bg-red-100 text-red-700",
};

function fmt(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function IpLookup() {
  const id = useId();
  const [ip, setIp] = useState("");
  const [result, setResult] = useState<IpLookupResult | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [pending, start] = useTransition();

  const lookup = () => {
    setShowRaw(false);
    start(async () => setResult(await lookupIpCacheAction(ip)));
  };

  return (
    <section className="mb-5 rounded-xl border border-neutral-200 bg-white p-4">
      <form onSubmit={(e) => { e.preventDefault(); lookup(); }} className="flex flex-wrap items-end gap-3">
        <div className="min-w-[16rem] flex-1 sm:max-w-sm">
          <label htmlFor={id} className="mb-1 block text-xs font-semibold text-neutral-700">Look up an IP address</label>
          <input
            id={id}
            value={ip}
            onChange={(e) => { setIp(e.target.value); setResult(null); }}
            placeholder="e.g. 203.0.113.7"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <button
          type="submit"
          disabled={pending || !ip.trim()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Looking up…" : "Look up"}
        </button>
        <p className="basis-full text-xs text-neutral-500">
          The address is hashed on the server the same way a visitor&apos;s is. It is not stored or logged.
        </p>
      </form>

      <div aria-live="polite">
        {result && !result.ok && <p className="mt-3 text-sm text-red-600">{result.error}</p>}
        {result?.ok && !result.found && (
          <p className="mt-3 text-sm text-neutral-600">
            No entry for this address. It has not been looked up yet, it expired, or the store was cleared.
          </p>
        )}
        {result?.ok && result.found && (
          <LookupResult entry={result.entry} showRaw={showRaw} onToggleRaw={() => setShowRaw((v) => !v)} />
        )}
      </div>
    </section>
  );
}

function LookupResult({ entry, showRaw, onToggleRaw }: { entry: IpCacheEntry; showRaw: boolean; onToggleRaw: () => void }) {
  const facts: [string, string][] = [
    ["Domain", entry.companyDomain ?? "-"],
    ["Industry", entry.companyIndustry ?? "-"],
    ["Size", entry.companySize ?? "-"],
    ["Location", [entry.city, entry.region, entry.countryCode].filter(Boolean).join(", ") || "-"],
    ["Confidence", entry.confidence === null ? "-" : String(entry.confidence)],
    ["Source", entry.source ?? "-"],
    ["Refreshed", fmt(entry.refreshedAt)],
    ["Verified", entry.lastVerifiedAt ? `${fmt(entry.lastVerifiedAt)}${entry.verifyCount > 1 ? ` (×${entry.verifyCount})` : ""}` : "-"],
  ];
  return (
    <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-neutral-900">
          {entry.matched ? (entry.companyName ?? "Matched company") : "No company for this address"}
        </h3>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${FRESH_CLS[entry.freshness] ?? ""}`}>{entry.freshness}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${entry.matched ? "bg-green-100 text-green-700" : "bg-neutral-200 text-neutral-600"}`}>
          {entry.matched ? "Matched" : "Unmatched"}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-neutral-500">{k}</dt>
            <dd className="text-neutral-800">{v}</dd>
          </div>
        ))}
      </dl>
      {entry.raw !== null && entry.raw !== undefined && (
        <>
          <button type="button" onClick={onToggleRaw} aria-expanded={showRaw} className="mt-3 text-xs font-medium text-indigo-700 hover:text-indigo-900">
            {showRaw ? "Hide raw payload" : "Show raw payload"}
          </button>
          {showRaw && (
            <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-white p-3 text-xs text-neutral-700 ring-1 ring-neutral-200">
              {JSON.stringify(entry.raw, null, 2)}
            </pre>
          )}
        </>
      )}
    </div>
  );
}
