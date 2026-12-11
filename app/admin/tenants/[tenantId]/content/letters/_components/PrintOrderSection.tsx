"use client";

/**
 * Sending › Printed and posted by Mister Chameleon: order printing and posting
 * of this campaign's letters, paid per letter from the wallet. Shown only
 * when the platform offers it (lib/abm/letters/print-service.ts).
 */

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { PRINT_ORDER_LABEL, canCancelOrder, euros, orderTotalCents } from "@/lib/abm/letters/print-orders";
import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import {
  getPrintServiceInfoAction, placePrintOrderAction, cancelPrintOrderAction, type PrintServiceInfo,
} from "../actions";

const BTN  = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";

function day(iso: string | null): string {
  if (!iso) return "·";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "·" : d.toLocaleDateString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
}

export function PrintOrderSection({
  tenantId, campaignId, privacyMissing, onOrdered,
}: {
  tenantId:       string;
  campaignId:     string;
  privacyMissing: boolean;
  /** The letters changed: reload the campaign. */
  onOrdered:      () => void;
}) {
  const [info, setInfo] = useState<PrintServiceInfo | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    getPrintServiceInfoAction(tenantId, campaignId).then((i) => { if (live) setInfo(i); }).catch(() => undefined);
    return () => { live = false; };
  }, [tenantId, campaignId]);

  if (!info || (!info.enabled && info.orders.length === 0)) return null;

  const total = orderTotalCents(info.toPrint, info.priceCents);
  const short = info.balanceCents !== null && info.balanceCents < total;
  const base  = `/admin/tenants/${encodeURIComponent(tenantId)}`;

  async function refresh() {
    setInfo(await getPrintServiceInfoAction(tenantId, campaignId));
    onOrdered();
  }

  function order() {
    start(async () => {
      const res = await placePrintOrderAction(tenantId, campaignId);
      setConfirm(false);
      setMsg(res.ok
        ? { ok: true, text: `Ordered: ${res.order.letters} letter${res.order.letters === 1 ? "" : "s"}, ${euros(res.order.totalCents)} from your credit.` }
        : { ok: false, text: res.error });
      await refresh();
    });
  }

  function cancel(id: string) {
    start(async () => {
      const res = await cancelPrintOrderAction(tenantId, id);
      setCancelId(null);
      setMsg(res.ok ? { ok: true, text: "Order cancelled. The amount is back on your credit and the letters are to print again." } : { ok: false, text: res.error ?? "Could not cancel." });
      await refresh();
    });
  }

  return (
    <section className="space-y-3 rounded-lg border border-neutral-200 p-4" data-testid="letters-mc-print">
      <div>
        <p className="text-sm font-semibold text-neutral-900">Printed and posted by Mister Chameleon</p>
        <p className="mt-1 text-xs text-neutral-500">
          We have the letters printed, put in an envelope and posted for you. You pay per letter from your credit
          {info.enabled ? ` (${euros(info.priceCents)} per letter, printing, envelope and postage)` : ""}.
          {info.note ? ` ${info.note}` : ""} You can cancel an order until printing starts; the amount then goes back on your credit.
        </p>
      </div>

      {info.enabled && (
        info.toPrint === 0 ? (
          <p className="text-xs text-neutral-500">No letters to print in this campaign.</p>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-neutral-800">
              {info.toPrint} letter{info.toPrint === 1 ? "" : "s"} to print: <strong>{euros(total)}</strong>
              {info.balanceCents !== null && <span className="text-neutral-500"> · your credit: {euros(info.balanceCents)}</span>}
            </p>
            {privacyMissing && <p className="text-xs text-amber-700">The letters have no privacy line yet. Fill it in under Letter text before you order.</p>}
            {short ? (
              <p className="text-xs text-amber-700">
                Not enough credit for this order. <Link href={`${base}/billing`} className="font-medium underline">Top up under Billing</Link>.
              </p>
            ) : confirm ? (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="text-neutral-700">Order printing and posting of {info.toPrint} letter{info.toPrint === 1 ? "" : "s"} for {euros(total)}?</span>
                <button type="button" onClick={order} disabled={pending} className={BTN}>{pending ? "Ordering…" : "Order"}</button>
                <button type="button" onClick={() => setConfirm(false)} className="text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>
              </div>
            ) : (
              <button type="button" onClick={() => { setConfirm(true); setMsg(null); }} disabled={pending || privacyMissing} className={BTN}>
                Order printing ({euros(total)})
              </button>
            )}
          </div>
        )
      )}

      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}

      {info.orders.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-neutral-200">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
              <tr>{["Ordered", "Letters", "Amount", "Status", ""].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {info.orders.map((o) => (
                <tr key={o.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-neutral-600">{day(o.orderedAt)}</td>
                  <td className="px-3 py-2 tabular-nums">{o.letters}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{euros(o.totalCents)}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {PRINT_ORDER_LABEL[o.status]}
                    {o.status === "posted" && <span className="text-xs text-neutral-500"> {day(o.postedAt)}</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-xs">
                    {canCancelOrder(o.status) && (cancelId === o.id ? (
                      <span className="inline-flex items-center gap-2">
                        <button type="button" onClick={() => cancel(o.id)} disabled={pending} className="font-medium text-red-600 hover:text-red-800">Cancel order</button>
                        <button type="button" onClick={() => setCancelId(null)} className="text-neutral-500 hover:text-neutral-900">Keep</button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setCancelId(o.id)} className="text-red-500 hover:text-red-700">Cancel</button>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
