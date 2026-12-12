"use client";

/**
 * Content › Email › Sent: every email the platform sent to this tenant's
 * contacts, newest first: when, to whom, which email, why (source), and
 * whether it went out. Reads email_sends page by page (listEmailLogAction).
 */

import { useState, useTransition } from "react";
import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import { listEmailLogAction } from "../actions";
import type { EmailLogPage, LoggedEmail } from "@/lib/email/email-log";
import { EMAIL_SOURCE_LABELS, EMAIL_STATUS_LABELS, emailSourceOf } from "@/lib/email/email-sources";

const input = "rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const btn   = "rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40";

const STATUS_STYLE: Record<string, string> = {
  sent:    "bg-green-50 text-green-700 ring-green-200",
  failed:  "bg-red-50 text-red-700 ring-red-200",
  skipped: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
};

function when(iso: string): string {
  return new Date(iso).toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function EmailLogClient({ tenantId, initial, templateLabels }: {
  tenantId:       string;
  initial:        EmailLogPage | null;
  /** Template key → name, including the "<form>_confirmation" keys. */
  templateLabels: Record<string, string>;
}) {
  const [data, setData]       = useState<EmailLogPage | null>(initial);
  const [templateKey, setTpl] = useState("");
  const [status, setStatus]   = useState("");
  const [q, setQ]             = useState("");
  const [err, setErr]         = useState<string | null>(initial ? null : "Could not read the email log.");
  const [pending, start]      = useTransition();

  const load = (page: number, f = { templateKey, status, q }) => {
    setErr(null);
    start(async () => {
      const r = await listEmailLogAction(tenantId, { ...f, page, pageSize: 25 });
      if (r.ok) setData(r.data); else setErr(r.error);
    });
  };

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const label = (row: LoggedEmail) => templateLabels[row.templateKey] ?? row.templateKey;

  return (
    <div data-tour="content-email-sent" className="rounded-xl border border-neutral-200 bg-white shadow-sm">
      <div className="border-b border-neutral-100 p-5">
        <h3 className="text-base font-semibold text-neutral-900">Sent</h3>
        <p className="mt-1 text-sm text-neutral-600">
          Every email the site sent to a visitor or lead: form confirmations, follow-ups, campaigns and tests.
          &quot;Not sent&quot; means the address is on the suppression list.
        </p>
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => { e.preventDefault(); load(0); }}
        >
          <input className={input + " min-w-0 flex-1 sm:max-w-xs"} type="search" placeholder="Search by address" value={q}
            onChange={(e) => setQ(e.target.value)} aria-label="Search by address" />
          <select className={input} value={templateKey} aria-label="Email"
            onChange={(e) => { setTpl(e.target.value); load(0, { templateKey: e.target.value, status, q }); }}>
            <option value="">All emails</option>
            {Object.entries(templateLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className={input} value={status} aria-label="Status"
            onChange={(e) => { setStatus(e.target.value); load(0, { templateKey, status: e.target.value, q }); }}>
            <option value="">Any status</option>
            {["sent", "failed", "skipped"].map((s) => <option key={s} value={s}>{EMAIL_STATUS_LABELS[s]}</option>)}
          </select>
          <button type="submit" className={btn + " py-1.5"} disabled={pending}>{pending ? "Loading…" : "Search"}</button>
        </form>
      </div>

      {err && <p className="px-5 py-4 text-sm text-red-600">{err}</p>}

      {data && data.rows.length === 0 && !err && (
        <p className="px-5 py-10 text-center text-sm text-neutral-400">
          {templateKey || status || q.trim() ? "No emails match these filters." : "No emails sent yet."}
        </p>
      )}

      {data && data.rows.length > 0 && (
        <>
          {/* Phone: one card per email. */}
          <ul className="divide-y divide-neutral-100 md:hidden">
            {data.rows.map((r) => {
              const src = emailSourceOf({ template_key: r.templateKey, dedupe_key: r.dedupeKey, source: r.source });
              return (
                <li key={r.id} className="px-4 py-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 break-all font-medium text-neutral-900">{r.recipient}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${STATUS_STYLE[r.status] ?? STATUS_STYLE.skipped}`}>
                      {EMAIL_STATUS_LABELS[r.status] ?? r.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-500">{label(r)}{src ? ` · ${EMAIL_SOURCE_LABELS[src]}` : ""} · {when(r.createdAt)}</p>
                  {r.subject && <p className="mt-1 text-xs text-neutral-700">{r.subject}</p>}
                  {r.error && r.status !== "sent" && <p className="mt-1 text-xs text-red-600">{r.error}</p>}
                </li>
              );
            })}
          </ul>

          {/* From a tablet up: the table. */}
          <div className="hidden overflow-x-auto md:block">
            <table className="mc-stack w-full text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
                  <th className="px-4 py-2 font-medium">When</th>
                  <th className="px-4 py-2 font-medium">To</th>
                  <th className="px-4 py-2 font-medium">Email</th>
                  <th className="px-4 py-2 font-medium">Subject</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => {
                  const src = emailSourceOf({ template_key: r.templateKey, dedupe_key: r.dedupeKey, source: r.source });
                  return (
                    <tr key={r.id} className="border-b border-neutral-100 align-top last:border-0">
                      <td className="whitespace-nowrap px-4 py-2.5 text-neutral-500">{when(r.createdAt)}</td>
                      <td className="px-4 py-2.5 text-neutral-900">{r.recipient}</td>
                      <td className="px-4 py-2.5">
                        <span className="text-neutral-800">{label(r)}</span>
                        {src && <span className="block text-xs text-neutral-400">{EMAIL_SOURCE_LABELS[src]}</span>}
                      </td>
                      <td className="px-4 py-2.5 text-neutral-600">{r.subject ?? "–"}</td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${STATUS_STYLE[r.status] ?? STATUS_STYLE.skipped}`}>
                          {EMAIL_STATUS_LABELS[r.status] ?? r.status}
                        </span>
                        {r.error && r.status !== "sent" && <span className="mt-1 block max-w-xs text-xs text-red-600">{r.error}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-2 border-t border-neutral-100 px-4 py-3 text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between">
            <span>{data.page * data.pageSize + 1}–{data.page * data.pageSize + data.rows.length} of {data.total} emails</span>
            {pageCount > 1 && (
              <div className="flex items-center gap-1.5">
                <button type="button" className={btn} disabled={pending || data.page <= 0} onClick={() => load(data.page - 1)}>Previous</button>
                <span className="tabular-nums">{data.page + 1} / {pageCount}</span>
                <button type="button" className={btn} disabled={pending || data.page >= pageCount - 1} onClick={() => load(data.page + 1)}>Next</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
