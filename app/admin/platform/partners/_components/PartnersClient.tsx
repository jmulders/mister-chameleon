"use client";

/** List of partners with what they earned, plus a form to add one. */

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPartnerAction, type PartnersOverview } from "../actions";
import { formatBp, parsePercentToBp, DEFAULT_COMMISSION_BP } from "@/lib/partners/commission";
import { eurCents, inputCls, primaryBtn } from "./format";

export function PartnersClient({ overview }: { overview: PartnersOverview }) {
  if (overview.setupMissing) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        The partner tables do not exist yet. Run migration 200 (partner commission) on this database first.
      </div>
    );
  }
  const { partners } = overview;
  const totalYear = partners.reduce((s, p) => s + p.commission.earnedThisYearCents, 0);
  const totalOutstanding = partners.reduce((s, p) => s + p.commission.outstandingCents, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3">
        <Tile label="Partners" value={String(partners.length)} />
        <Tile label="Earned by partners this year" value={eurCents(totalYear)} />
        <Tile label="Outstanding to partners" value={eurCents(totalOutstanding)} />
      </div>

      {partners.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white p-6 text-center text-sm text-neutral-500">
          No partners yet. Add the first agency below.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="mc-stack w-full min-w-[56rem] text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-left text-xs font-semibold text-neutral-500">
              <tr>
                <th className="px-4 py-2.5">Partner</th>
                <th className="px-4 py-2.5 text-right">Tenants</th>
                <th className="px-4 py-2.5 text-right">Rate</th>
                <th className="px-4 py-2.5 text-right">This year</th>
                <th className="px-4 py-2.5 text-right">Last 12 months</th>
                <th className="px-4 py-2.5 text-right">Paid out</th>
                <th className="px-4 py-2.5 text-right">Outstanding</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 tabular-nums">
              {partners.map((p) => (
                <tr key={p.id} className={p.active ? "" : "text-neutral-400"}>
                  <td className="px-4 py-2.5 font-medium text-neutral-900">
                    {p.name}
                    {!p.active && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-500">inactive</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right">{p.clientCount}</td>
                  <td className="px-4 py-2.5 text-right">{formatBp(p.commissionBp)}</td>
                  <td className="px-4 py-2.5 text-right">{eurCents(p.commission.earnedThisYearCents)}</td>
                  <td className="px-4 py-2.5 text-right">{eurCents(p.commission.earnedLast12mCents)}</td>
                  <td className="px-4 py-2.5 text-right">{eurCents(p.commission.paidOutCents)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-neutral-900">{eurCents(p.commission.outstandingCents)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <Link href={`/admin/platform/partners/${p.id}`} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                      Open →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <NewPartnerForm />
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-[10rem] rounded-xl border border-neutral-200 bg-white px-4 py-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-0.5 text-xl font-bold tabular-nums text-neutral-900">{value}</div>
    </div>
  );
}

function NewPartnerForm() {
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState("");
  const [rate, setRate] = useState(String(DEFAULT_COMMISSION_BP / 100));
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const bp = parsePercentToBp(rate);

  const submit = () => {
    if (!name.trim()) { setMsg({ ok: false, text: "Give the partner a name." }); return; }
    if (bp === null) { setMsg({ ok: false, text: "Enter a rate from 0 to 100 percent." }); return; }
    setMsg(null);
    start(async () => {
      const res = await createPartnerAction({ name, commissionBp: bp, contactEmail: email || null });
      if (res.ok) { router.push(`/admin/platform/partners/${res.id}`); }
      else setMsg({ ok: false, text: res.error });
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="rounded-xl border border-neutral-200 bg-white p-5">
      <h2 className="text-sm font-semibold text-neutral-900">Add a partner</h2>
      <p className="mt-0.5 text-xs text-neutral-500">You link tenants and record payouts on the partner&apos;s own page.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end">
        <div>
          <label htmlFor={`${id}-name`} className="mb-1 block text-xs font-semibold text-neutral-700">Agency name</label>
          <input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor={`${id}-rate`} className="mb-1 block text-xs font-semibold text-neutral-700">Commission (%)</label>
          <input id={`${id}-rate`} value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" className={inputCls} aria-invalid={bp === null} />
        </div>
        <div>
          <label htmlFor={`${id}-email`} className="mb-1 block text-xs font-semibold text-neutral-700">Contact email (optional)</label>
          <input id={`${id}-email`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
        </div>
        <button type="submit" disabled={pending} className={primaryBtn}>{pending ? "Adding…" : "Add partner"}</button>
      </div>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`} role="status">{msg.text}</p>}
    </form>
  );
}
