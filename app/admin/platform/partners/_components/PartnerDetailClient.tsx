"use client";

/**
 * One partner: earnings per month and per year, the linked tenants with what
 * each one brings in, payouts, and the partner's details.
 */

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  linkPartnerUserAction, linkTenantAction, recordPartnerPayoutAction, unlinkPartnerUserAction, unlinkTenantAction, updatePartnerAction,
  type PartnerDetail,
} from "../actions";
import { formatBp, parsePercentToBp } from "@/lib/partners/commission";
import { eurCents, fmtDay, inputCls, parseEuroCents, primaryBtn, quietBtn } from "./format";

type Msg = { ok: boolean; text: string } | null;

/**
 * mode "admin": the platform admin's page (link tenants, payouts, logins, details).
 * mode "agency": the agency's own read-only view at /admin/partner.
 */
export function PartnerDetailClient({ detail, mode = "admin" }: { detail: PartnerDetail; mode?: "admin" | "agency" }) {
  const admin = mode === "admin";
  if (detail.setupMissing || !detail.partner) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        The partner tables do not exist yet. Run migration 200 (partner commission) on this database first.
      </div>
    );
  }
  const { partner, clients, payouts, commission: c, runRateYearCents } = detail;

  return (
    <div className="space-y-8">
      {/* ── What the agency earns ── */}
      <section aria-labelledby="earn-h" className="space-y-3">
        <h2 id="earn-h" className="text-sm font-semibold text-neutral-900">{admin ? "What this agency earns" : "What you earn"}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Last 30 days" value={eurCents(c.earnedLast30Cents)} sub="paid invoices" />
          <Kpi label="This year" value={eurCents(c.earnedThisYearCents)} sub={`since 1 January ${new Date().getFullYear()}`} />
          <Kpi label="Last 12 months" value={eurCents(c.earnedLast12mCents)} sub="paid invoices" />
          <Kpi label="Per year at current plans" value={eurCents(runRateYearCents)} sub={`${eurCents(Math.round(runRateYearCents / 12))} per month`} accent />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label="Earned since the start" value={eurCents(c.earnedCents)} />
          <Kpi label="Paid out" value={eurCents(c.paidOutCents)} />
          <Kpi label="Outstanding" value={eurCents(c.outstandingCents)} strong />
          <Kpi label="Expected, invoices not paid yet" value={eurCents(c.expectedCents)} />
        </div>
        <p className="text-xs text-neutral-500">
          {formatBp(partner.commissionBp)} by default of each paid subscription invoice, excluding VAT. &ldquo;Per year at current
          plans&rdquo; takes each tenant&apos;s last paid subscription invoice, times 12 for a monthly plan.
        </p>
      </section>

      {/* ── Tenants ── */}
      <section aria-labelledby="clients-h" className="space-y-3">
        <h2 id="clients-h" className="text-sm font-semibold text-neutral-900">{admin ? "Tenants of this agency" : "Your clients"} ({clients.length})</h2>
        {clients.length === 0 ? (
          <p className="rounded-xl border border-dashed border-neutral-300 bg-white p-5 text-center text-sm text-neutral-500">
            {admin ? "No tenants linked yet. Link the first one below." : "No clients linked to your agency yet. Ask the platform team to link them."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            <table className="mc-stack w-full min-w-[60rem] text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-left text-xs font-semibold text-neutral-500">
                <tr>
                  <th className="px-4 py-2.5">Tenant</th>
                  <th className="px-4 py-2.5">Plan</th>
                  <th className="px-4 py-2.5 text-right">Rate</th>
                  <th className="px-4 py-2.5">Counts from</th>
                  <th className="px-4 py-2.5 text-right">Revenue received</th>
                  <th className="px-4 py-2.5 text-right">Earned</th>
                  <th className="px-4 py-2.5 text-right">This year</th>
                  <th className="px-4 py-2.5 text-right">Per year now</th>
                  {admin && <th className="px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 tabular-nums">
                {clients.map((cl) => (
                  <tr key={cl.tenantId}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-neutral-900">{cl.tenantName}</div>
                      <div className="font-mono text-[11px] text-neutral-400">{cl.tenantId}</div>
                    </td>
                    <td className="px-4 py-2.5 text-neutral-700">
                      {cl.plan ? <>{cl.plan}{cl.billingCycle === "annual" ? " (annual)" : ""}</> : <span className="text-neutral-400">no subscription</span>}
                      {cl.planStatus && cl.planStatus !== "active" && <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700">{cl.planStatus}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right">{formatBp(cl.commissionBp)}{cl.ownRate && <span className="ml-1 text-[11px] text-neutral-400">own</span>}</td>
                    <td className="px-4 py-2.5 text-neutral-600">{fmtDay(cl.since)}</td>
                    <td className="px-4 py-2.5 text-right">{eurCents(cl.paidNetCents)}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-neutral-900">{eurCents(cl.earnedCents)}</td>
                    <td className="px-4 py-2.5 text-right">{eurCents(cl.earnedThisYearCents)}</td>
                    <td className="px-4 py-2.5 text-right">{eurCents(cl.runRateYearCents)}</td>
                    {admin && <td className="px-4 py-2.5 text-right"><UnlinkButton partnerId={partner.id} tenantId={cl.tenantId} name={cl.tenantName} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {admin && <LinkTenantForm partnerId={partner.id} defaultBp={partner.commissionBp} tenants={detail.availableTenants} />}
      </section>

      {/* ── Payouts ── */}
      <section aria-labelledby="pay-h" className={admin ? "grid gap-4 lg:grid-cols-2" : "grid gap-4"}>
        <div className="space-y-3">
          <h2 id="pay-h" className="text-sm font-semibold text-neutral-900">Payouts</h2>
          {payouts.length === 0 ? (
            <p className="text-sm text-neutral-500">Nothing paid out yet.</p>
          ) : (
            <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white text-sm">
              {payouts.map((p) => (
                <li key={p.id} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                  <span className="min-w-0">
                    <span className="text-neutral-700">{fmtDay(p.paidAt)}</span>
                    {p.note && <span className="ml-2 text-neutral-500">{p.note}</span>}
                  </span>
                  <span className="font-medium tabular-nums text-neutral-900">{eurCents(p.amountCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {admin && <PayoutForm partnerId={partner.id} outstandingCents={c.outstandingCents} />}
      </section>

      {admin && <PartnerLogins detail={detail} />}

      {/* ── Details ── */}
      {admin && <PartnerForm detail={detail} />}
    </div>
  );
}

function Kpi({ label, value, sub, accent, strong }: { label: string; value: string; sub?: string; accent?: boolean; strong?: boolean }) {
  return (
    <div className={`rounded-xl border px-4 py-3 ${accent ? "border-indigo-200 bg-indigo-50" : "border-neutral-200 bg-white"}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</div>
      <div className={`mt-0.5 text-xl font-bold tabular-nums ${strong ? "text-indigo-700" : "text-neutral-900"}`}>{value}</div>
      {sub && <div className="text-[11px] text-neutral-500">{sub}</div>}
    </div>
  );
}

function Status({ msg }: { msg: Msg }) {
  return msg ? <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`} role="status">{msg.text}</p> : null;
}

function UnlinkButton({ partnerId, tenantId, name }: { partnerId: string; tenantId: string; name: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  if (!confirming) {
    return <button type="button" onClick={() => setConfirming(true)} className="text-xs text-red-600 hover:text-red-800">Remove</button>;
  }
  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <span className="text-neutral-600">Remove {name}?</span>
      <button type="button" disabled={pending} onClick={() => start(async () => { await unlinkTenantAction(partnerId, tenantId); router.refresh(); })} className="font-semibold text-red-600 hover:text-red-800">
        {pending ? "Removing…" : "Yes"}
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="text-neutral-500 hover:text-neutral-800">No</button>
    </span>
  );
}

function LinkTenantForm({ partnerId, defaultBp, tenants }: { partnerId: string; defaultBp: number; tenants: { tenantId: string; name: string }[] }) {
  const router = useRouter();
  const id = useId();
  const [tenantId, setTenantId] = useState("");
  const [rate, setRate] = useState("");
  const [since, setSince] = useState(() => new Date().toISOString().slice(0, 10));
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const ownBp = rate.trim() === "" ? null : parsePercentToBp(rate);

  const submit = () => {
    if (!tenantId) { setMsg({ ok: false, text: "Pick a tenant." }); return; }
    if (rate.trim() !== "" && ownBp === null) { setMsg({ ok: false, text: "Enter a rate from 0 to 100 percent, or leave it empty." }); return; }
    setMsg(null);
    start(async () => {
      const res = await linkTenantAction(partnerId, tenantId, ownBp, since);
      if (res.ok) { setTenantId(""); setRate(""); setMsg({ ok: true, text: "Tenant linked." }); router.refresh(); }
      else setMsg({ ok: false, text: res.error });
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="rounded-xl border border-neutral-200 bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label htmlFor={`${id}-t`} className="mb-1 block text-xs font-semibold text-neutral-700">Link a tenant</label>
          <select id={`${id}-t`} value={tenantId} onChange={(e) => setTenantId(e.target.value)} className={inputCls}>
            <option value="">{tenants.length ? "Choose a tenant…" : "Every tenant already has a partner"}</option>
            {tenants.map((t) => <option key={t.tenantId} value={t.tenantId}>{t.name} ({t.tenantId})</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-r`} className="mb-1 block text-xs font-semibold text-neutral-700">Own rate (%)</label>
          <input id={`${id}-r`} value={rate} onChange={(e) => setRate(e.target.value)} placeholder={`default ${formatBp(defaultBp)}`} inputMode="decimal" className={inputCls} />
        </div>
        <div>
          <label htmlFor={`${id}-s`} className="mb-1 block text-xs font-semibold text-neutral-700">Counts from</label>
          <input id={`${id}-s`} type="date" value={since} onChange={(e) => setSince(e.target.value)} className={inputCls} />
        </div>
        <button type="submit" disabled={pending || tenants.length === 0} className={primaryBtn}>{pending ? "Linking…" : "Link tenant"}</button>
      </div>
      <div className="mt-2"><Status msg={msg} /></div>
    </form>
  );
}

function PayoutForm({ partnerId, outstandingCents }: { partnerId: string; outstandingCents: number }) {
  const router = useRouter();
  const id = useId();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    const cents = parseEuroCents(amount);
    if (cents === null) { setMsg({ ok: false, text: "Enter an amount like 125.00." }); return; }
    setMsg(null);
    start(async () => {
      const res = await recordPartnerPayoutAction(partnerId, cents, note || null);
      if (res.ok) { setAmount(""); setNote(""); setMsg({ ok: true, text: "Payout recorded." }); router.refresh(); }
      else setMsg({ ok: false, text: res.error });
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-neutral-900">Record a payout</h3>
      <p className="text-xs text-neutral-500">
        Record it after you have paid the agency. This does not transfer money. Outstanding now: {eurCents(outstandingCents)}.
      </p>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div>
          <label htmlFor={`${id}-a`} className="mb-1 block text-xs font-semibold text-neutral-700">Amount (€)</label>
          <input id={`${id}-a`} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={inputCls} />
        </div>
        <div>
          <label htmlFor={`${id}-n`} className="mb-1 block text-xs font-semibold text-neutral-700">Note (optional)</label>
          <input id={`${id}-n`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. bank transfer, Q4 2026" className={inputCls} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={primaryBtn}>{pending ? "Saving…" : "Record payout"}</button>
        {outstandingCents > 0 && (
          <button type="button" onClick={() => setAmount((outstandingCents / 100).toFixed(2))} className={quietBtn}>Use outstanding amount</button>
        )}
      </div>
      <Status msg={msg} />
    </form>
  );
}

function PartnerForm({ detail }: { detail: PartnerDetail }) {
  const router = useRouter();
  const id = useId();
  const p = detail.partner!;
  const [name, setName] = useState(p.name);
  const [rate, setRate] = useState(String(p.commissionBp / 100));
  const [email, setEmail] = useState(p.contactEmail ?? "");
  const [coc, setCoc] = useState(p.cocNumber ?? "");
  const [vat, setVat] = useState(p.vatNumber ?? "");
  const [notes, setNotes] = useState(p.payoutNotes ?? "");
  const [active, setActive] = useState(p.active);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const bp = parsePercentToBp(rate);

  const submit = () => {
    if (bp === null) { setMsg({ ok: false, text: "Enter a rate from 0 to 100 percent." }); return; }
    setMsg(null);
    start(async () => {
      const res = await updatePartnerAction(p.id, { name, commissionBp: bp, contactEmail: email, cocNumber: coc, vatNumber: vat, payoutNotes: notes, active });
      setMsg(res.ok ? { ok: true, text: "Saved." } : { ok: false, text: res.error });
      if (res.ok) router.refresh();
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5">
      <div>
        <h2 className="text-sm font-semibold text-neutral-900">Partner details</h2>
        <p className="mt-0.5 text-xs text-neutral-500">Changing the default rate also changes what already counted for tenants without their own rate.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <TextField id={`${id}-name`} label="Agency name" value={name} onChange={setName} />
        <TextField id={`${id}-rate`} label="Default commission (%)" value={rate} onChange={setRate} inputMode="decimal" />
        <TextField id={`${id}-email`} label="Contact email" value={email} onChange={setEmail} type="email" />
        <TextField id={`${id}-coc`} label="Chamber of Commerce number" value={coc} onChange={setCoc} />
        <TextField id={`${id}-vat`} label="VAT number" value={vat} onChange={setVat} />
        <TextField id={`${id}-notes`} label="Payout details (e.g. IBAN holder)" value={notes} onChange={setNotes} />
      </div>
      <label className="flex items-center gap-2 text-sm text-neutral-700">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active partner
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={primaryBtn}>{pending ? "Saving…" : "Save details"}</button>
        <Status msg={msg} />
      </div>
    </form>
  );
}

function TextField({ id, label, value, onChange, type = "text", inputMode }: {
  id: string; label: string; value: string; onChange: (v: string) => void;
  type?: string; inputMode?: "decimal" | "text";
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-neutral-700">{label}</label>
      <input id={id} type={type} inputMode={inputMode} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />
    </div>
  );
}

function PartnerLogins({ detail }: { detail: PartnerDetail }) {
  const router = useRouter();
  const id = useId();
  const p = detail.partner!;
  const [userId, setUserId] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();

  if (!detail.loginsAvailable) {
    return (
      <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Agency logins need migration 201 (partner users). Run it on this database to give the agency its own view.
      </section>
    );
  }

  const add = () => {
    if (!userId) { setMsg({ ok: false, text: "Pick a user." }); return; }
    setMsg(null);
    start(async () => {
      const res = await linkPartnerUserAction(p.id, userId);
      if (res.ok) { setUserId(""); setMsg({ ok: true, text: "Access given. They see their earnings under Agency in the menu." }); router.refresh(); }
      else setMsg({ ok: false, text: res.error });
    });
  };
  const remove = (uid: string) => start(async () => {
    const res = await unlinkPartnerUserAction(p.id, uid);
    setMsg(res.ok ? { ok: true, text: "Access removed." } : { ok: false, text: res.error });
    if (res.ok) router.refresh();
  });

  return (
    <section aria-labelledby="logins-h" className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5">
      <div>
        <h2 id="logins-h" className="text-sm font-semibold text-neutral-900">Agency logins</h2>
        <p className="mt-0.5 text-xs text-neutral-500">
          People at this agency who can sign in and see their earnings, clients and payouts read-only. They only see
          their own agency. Create the account on the <Link href="/admin/users/new" className="text-indigo-600 hover:underline">Users page</Link> first,
          then give it access here.
        </p>
      </div>
      {detail.users.length === 0 ? (
        <p className="text-sm text-neutral-500">No logins yet.</p>
      ) : (
        <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 text-sm">
          {detail.users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0">
                <span className="font-medium text-neutral-900">{u.name || u.email}</span>
                <span className="ml-2 text-neutral-500">{u.email}</span>
                {!u.active && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-500">deactivated</span>}
                <span className="ml-2 text-xs text-neutral-400">last sign-in {fmtDay(u.lastLoginAt)}</span>
              </span>
              <button type="button" disabled={pending} onClick={() => remove(u.id)} className="text-xs text-red-600 hover:text-red-800 disabled:opacity-50">Remove access</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); add(); }} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label htmlFor={`${id}-u`} className="mb-1 block text-xs font-semibold text-neutral-700">Give a user access</label>
          <select id={`${id}-u`} value={userId} onChange={(e) => setUserId(e.target.value)} className={inputCls}>
            <option value="">{detail.availableUsers.length ? "Choose a user…" : "No other users. Create one on the Users page."}</option>
            {detail.availableUsers.map((u) => <option key={u.id} value={u.id}>{u.name ? `${u.name} (${u.email})` : u.email}</option>)}
          </select>
        </div>
        <button type="submit" disabled={pending || detail.availableUsers.length === 0} className={primaryBtn}>{pending ? "Saving…" : "Give access"}</button>
      </form>
      <Status msg={msg} />
    </section>
  );
}
